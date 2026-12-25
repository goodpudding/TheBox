import {
  addDays,
  isCalendarDay,
  noticeDayLabel,
  noticeOccurrences,
  noticeTimeLabel,
  shopDay,
  type CalendarNotice,
} from "@/lib/calendar-notices";
import {
  classDayLabel,
  classTimeLabel,
  registerUrl,
  sessionSeatsLabel,
  shopDayParts,
} from "@/lib/class-signup";
import { NAME_MAX, optionalText, requiredText } from "@/lib/data/input-limits";
import { isStillAhead, type Now } from "@/lib/time-window";
import type { ClassSessionView } from "@/lib/data";

/**
 * The featured cards at the top of the home page. Staff keep them under
 * Admin → Promotions. Each is one SiteRecord row (collection
 * `homePromotions`), so there is no table of its own.
 *
 * A promotion that points at a class holds only which class it is. The dates,
 * price, places and sign-up link are read from the class each time, so they
 * cannot go stale, and the card comes down by itself once no date is left to
 * sign up for.
 */
export type PromotionTarget = "class" | "event" | "page";

export interface HomePromotion {
  id: string;
  title: string;
  /** One short line under the title. */
  line: string;
  /** Empty for none: the card then shows the date large in its place. */
  imageSrc: string;
  imageAlt: string;
  target: PromotionTarget;
  /** target "class": which classes, by `promotionClassKey`. Covers every date of each. */
  classKeys: string[];
  /** target "event": a row under Admin → Calendar events. */
  noticeId: string | null;
  /** target "page" and "event": where the button goes. */
  href: string;
  /** Empty for the usual wording. */
  buttonLabel: string;
  /** First and last day it shows, both included, as "2027-01-13". Null for no limit. */
  startsOn: string | null;
  endsOn: string | null;
  sortOrder: number;
  published: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface HomePromotionInput {
  id?: string;
  title: string;
  line?: string;
  imageSrc?: string;
  imageAlt?: string;
  target: PromotionTarget;
  classKeys?: string[];
  noticeId?: string | null;
  href?: string;
  buttonLabel?: string;
  startsOn?: string | null;
  endsOn?: string | null;
  published?: boolean;
}

/** More than this and the upcoming classes under them are pushed out of reach. */
export const HOME_PROMOTIONS_SHOWN = 4;
/** Classes one promotion can hold, such as two kinds of Valentine's class. */
export const PROMOTION_CLASSES_MAX = 4;
const LINE_MAX = 160;
const BUTTON_MAX = 30;

/**
 * One name for every date of a class. Zeffy gives all dates of an event the
 * same address and keeps it when the event is renamed. A class that is not
 * from Zeffy has only its own row.
 */
export function promotionClassKey(
  session: Pick<ClassSessionView, "id" | "zeffyUrl">,
): string {
  return session.zeffyUrl || session.id;
}

/** One thing to sign up for or open, with its own button. */
export interface PromotionLink {
  key: string;
  /** The class's own title. Only shown when the promotion holds several. */
  title: string;
  when: string | null;
  price: string | null;
  seats: string | null;
  href: string;
}

export interface PromotionState {
  showing: boolean;
  /** Why it is not showing, for staff. Null while it shows. */
  reason: string | null;
  links: PromotionLink[];
  /** "Feb" and "12–20", drawn large when there is no picture. */
  dateTile: { month: string; days: string } | null;
}

const notShowing = (reason: string): PromotionState => ({
  showing: false,
  reason,
  links: [],
  dateTile: null,
});

/** "Fri Jan 22 and Sat Jan 23"; "Wed Feb 3 to Wed Mar 3" for more than three days. */
function daysLabel(isos: string[]): string {
  const days = [...new Set(isos.map((iso) => classDayLabel(iso).replace(",", "")))];
  // Several sessions on one day read like any other single day.
  if (days.length === 1) return classDayLabel(isos[0]!);
  if (days.length > 3) return `${days[0]} to ${days.at(-1)}`;
  if (days.length < 3) return days.join(" and ");
  return `${days[0]}, ${days[1]} and ${days[2]}`;
}

function tileFor(isos: string[]): PromotionState["dateTile"] {
  const sorted = [...isos].sort();
  const first = shopDayParts(sorted[0]!);
  const last = shopDayParts(sorted.at(-1)!);
  const range = first.month === last.month && first.day !== last.day;
  return { month: first.month, days: range ? `${first.day}–${last.day}` : first.day };
}

/** Whether a promotion is up right now, and what its card says. */
export function promotionState(
  promotion: HomePromotion,
  classes: readonly ClassSessionView[],
  notices: readonly CalendarNotice[],
  now: Now,
): PromotionState {
  if (now === null) return notShowing("Loading");
  const today = shopDay(now);
  if (!promotion.published) return notShowing("Hidden");
  if (promotion.startsOn && today < promotion.startsOn) {
    return notShowing(`Goes up ${noticeDayLabel(promotion.startsOn)}`);
  }
  if (promotion.endsOn && today > promotion.endsOn) {
    return notShowing(`Came down after ${noticeDayLabel(promotion.endsOn)}`);
  }

  if (promotion.target === "class") {
    const starts: string[] = [];
    const links = promotion.classKeys.flatMap((key): PromotionLink[] => {
      const open = classes
        .filter(
          (c) =>
            promotionClassKey(c) === key &&
            isStillAhead(c.startsAt, now) &&
            !c.cancelledAt &&
            !c.salesClosed &&
            c.spotsRemaining !== 0,
        )
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
      const first = open[0];
      if (!first) return [];
      starts.push(...open.map((c) => c.startsAt));
      return [
        {
          key,
          title: first.title,
          when:
            open.length === 1
              ? classTimeLabel(first.startsAt, first.endsAt)
              : daysLabel(open.map((c) => c.startsAt)),
          price: first.priceText || null,
          seats: open.length === 1 ? sessionSeatsLabel(first) : null,
          href: registerUrl(first) ?? "/events",
        },
      ];
    });
    if (links.length === 0) {
      return notShowing("No date left to sign up for: over, full, closed or cancelled");
    }
    return { showing: true, reason: null, links, dateTile: tileFor(starts) };
  }

  if (promotion.target === "event") {
    const notice = notices.find((n) => n.id === promotion.noticeId && n.published);
    if (!notice) return notShowing("Its calendar event was hidden or deleted");
    const next = noticeOccurrences([notice], today, addDays(today, 200)).find((row) =>
      isStillAhead(row.endsAt, now),
    );
    if (!next) return notShowing("Its calendar event is over");
    return {
      showing: true,
      reason: null,
      links: [
        {
          key: notice.id,
          title: notice.title,
          when: `${classDayLabel(next.startsAt)} · ${noticeTimeLabel(notice)}`,
          price: null,
          seats: null,
          href: promotion.href || "/events",
        },
      ],
      dateTile: tileFor([next.startsAt]),
    };
  }

  return {
    showing: true,
    reason: null,
    links: [
      { key: "page", title: promotion.title, when: null, price: null, seats: null, href: promotion.href },
    ],
    dateTile: null,
  };
}

/** The cards on the home page, in order, no more than fit. */
export function showingPromotions(
  promotions: readonly HomePromotion[],
  classes: readonly ClassSessionView[],
  notices: readonly CalendarNotice[],
  now: Now,
): { promotion: HomePromotion; state: PromotionState }[] {
  return [...promotions]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((promotion) => ({
      promotion,
      state: promotionState(promotion, classes, notices, now),
    }))
    .filter((row) => row.state.showing)
    .slice(0, HOME_PROMOTIONS_SHOWN);
}

/** What a visitor may be sent: nothing hidden, not up yet, or already down. */
export function isPublicPromotion(promotion: HomePromotion, today: string): boolean {
  return (
    promotion.published &&
    (!promotion.startsOn || promotion.startsOn <= today) &&
    (!promotion.endsOn || promotion.endsOn >= today)
  );
}

/** A page on this site ("/sale") or a full https address. */
function pageAddress(value: unknown): string {
  const text = typeof value === "string" ? value.trim() : "";
  const local = /^\/(?![/\\])[^\s<>"\\]*$/.test(text);
  const remote = /^https:\/\/[^\s<>"\\]+$/i.test(text);
  if (text.length > 500 || !(local || remote)) {
    throw new Error("The link must be a page here like /sale, or an address that starts with https://");
  }
  return text;
}

function optionalDay(value: unknown, label: string): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (!isCalendarDay(value)) throw new Error(`Choose the ${label} again, or leave it blank.`);
  return value;
}

/** What staff sent, checked. Throws a sentence staff can act on. The picture is checked by the caller. */
export function checkedHomePromotion(
  input: HomePromotionInput,
): Omit<HomePromotion, "id" | "imageSrc" | "sortOrder" | "published" | "createdAt" | "updatedAt"> {
  const title = requiredText(input.title, "Title", NAME_MAX);
  const startsOn = optionalDay(input.startsOn, "first day");
  const endsOn = optionalDay(input.endsOn, "last day");
  if (startsOn && endsOn && endsOn < startsOn) {
    throw new Error("Set the last day after the first one.");
  }
  const target = input.target;
  if (target !== "class" && target !== "event" && target !== "page") {
    throw new Error("Choose what it promotes.");
  }
  const classKeys =
    target === "class"
      ? [...new Set((input.classKeys ?? []).filter((k) => typeof k === "string" && k.length <= 500 && k))]
      : [];
  if (target === "class" && classKeys.length === 0) throw new Error("Choose a class.");
  if (classKeys.length > PROMOTION_CLASSES_MAX) {
    throw new Error(`Choose ${PROMOTION_CLASSES_MAX} classes at most.`);
  }
  const noticeId = target === "event" ? optionalText(input.noticeId, "Event", 200) : null;
  if (target === "event" && !noticeId) throw new Error("Choose a calendar event.");
  const href =
    target === "class" ? "" : target === "event" && !input.href?.trim() ? "" : pageAddress(input.href);
  return {
    title,
    line: optionalText(input.line, "Short line", LINE_MAX) ?? "",
    imageAlt: optionalText(input.imageAlt, "Picture description", 300) ?? "",
    target,
    classKeys,
    noticeId,
    href,
    buttonLabel: optionalText(input.buttonLabel, "Button", BUTTON_MAX) ?? "",
    startsOn,
    endsOn,
  };
}

const zeffy = (slug: string) => `https://www.zeffy.com/ticketing/${slug}`;
const base = {
  imageSrc: "",
  imageAlt: "",
  target: "class",
  noticeId: null,
  href: "",
  buttonLabel: "",
  startsOn: null,
  endsOn: null,
  published: true,
  createdAt: "2026-12-24T12:00:00-08:00",
  updatedAt: "2026-12-24T12:00:00-08:00",
} as const;

/**
 * What the home page starts with. Migration 0028 puts the same rows in the
 * live database, once; a unit test keeps the two in step. After that, staff
 * change them under Admin → Promotions.
 */
export const FIRST_HOME_PROMOTIONS: readonly HomePromotion[] = [
  {
    ...base,
    id: "promo-tea-lights",
    title: "Tea light holders with Wendy",
    line: "Make one in the woodshop this Sunday and take it home. Bring someone: two seats for $40.",
    classKeys: [zeffy("tea-light-holders-with-wendy")],
    sortOrder: 10,
  },
  {
    ...base,
    id: "promo-dog-cat-neon",
    title: "Make a neon dog or cat",
    line: "Pick your colors, build an LED neon sign and take it home working. Ages 14 and up.",
    imageSrc: "/images/promotions/dog-and-cat-neon-sign.jpg",
    imageAlt: "Two purple neon signs shaped like a smiling dog and a smiling cat.",
    classKeys: [zeffy("dog-and-cat-neon-sign")],
    sortOrder: 20,
  },
  {
    ...base,
    id: "promo-valentines",
    title: "Valentine's classes for couples",
    line: "Make a heart together in stained glass or neon, and take it home the same day.",
    classKeys: [
      zeffy("valentines-stained-glass-hearts-for-couples"),
      zeffy("valentines-neon-heart-signs-for-couples"),
    ],
    sortOrder: 30,
  },
];
