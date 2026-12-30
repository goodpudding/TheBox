"use client";

import "temporal-polyfill/global";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  createViewDay,
  createViewList,
  createViewMonthAgenda,
  createViewMonthGrid,
  createViewWeek,
  type CalendarEvent,
} from "@schedule-x/calendar";
import { createEventModalPlugin } from "@schedule-x/event-modal";
import { ScheduleXCalendar, useNextCalendarApp } from "@schedule-x/react";
import "@schedule-x/theme-default/dist/index.css";

import {
  CALENDAR_COMPONENTS,
  CalendarPopupProvider,
  type CalendarPopupDetails,
} from "@/components/calendar-popup";
import { useData } from "@/components/providers";
import { EventCover, EventPhotoGrid } from "@/components/event-photos";
import { StatusPill } from "@/components/status-pill";
import { useEventPhotos } from "@/components/use-event-photos";
import { Button } from "@/components/ui/button";
import {
  addDays,
  noticeDayLabel,
  noticeOccurrences,
  noticeTimeLabel,
  shopDay,
  type CalendarNotice,
  type NoticeOccurrence,
} from "@/lib/calendar-notices";
import { classTimeLabel, registerUrl, sessionSeatsLabel } from "@/lib/class-signup";
import { classPhotoKey, noticePhotoKey } from "@/lib/event-photos";
import { isStillAhead, upcomingByStart } from "@/lib/time-window";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";
import type { ClassCategory, ClassSessionView } from "@/lib/data";

type LayoutMode = "calendar" | "list";
type Filter = ClassCategory | "notice" | "all";

/** How far ahead a repeating notice is drawn. */
const NOTICE_DAYS_AHEAD = 366;

/** Rows in the list before "Show more". */
const LIST_PAGE = 15;

/** Photo cards above the month view. */
const PHOTO_CARDS = 4;

/**
 * On a phone the month view is a grid of dots that says nothing about the
 * classes, so the list comes first there.
 */
const PHONE = "(max-width: 639px)";
const watchPhone = (onChange: () => void) => {
  const query = window.matchMedia(PHONE);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};
const isPhone = () => window.matchMedia(PHONE).matches;
const isPhoneOnServer = () => false;

const CATEGORIES: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "orientation", label: "Orientation" },
  { id: "workshop", label: "Workshops" },
  { id: "certification_checkoff", label: "Certification" },
  { id: "open_studio", label: "Open studio" },
  { id: "notice", label: "Notices" },
];

const CATEGORY_LABEL: Record<ClassCategory, string> = {
  orientation: "Orientation",
  certification_checkoff: "Certification",
  workshop: "Workshop",
  open_studio: "Open studio",
};

const CALENDARS = {
  orientation: {
    colorName: "orientation",
    label: "Orientation",
    lightColors: {
      main: "#cf9426",
      container: "#f5e6c8",
      onContainer: "#3a2408",
    },
  },
  workshop: {
    colorName: "workshop",
    label: "Workshop",
    lightColors: {
      main: "#cd7d3c",
      container: "#f3dfcf",
      onContainer: "#3a2408",
    },
  },
  certification_checkoff: {
    colorName: "certification_checkoff",
    label: "Certification",
    lightColors: {
      main: "#e37263",
      container: "#f8ddd9",
      onContainer: "#3a2408",
    },
  },
  open_studio: {
    colorName: "open_studio",
    label: "Open studio",
    lightColors: {
      main: "#3a2408",
      container: "#e8e0d8",
      onContainer: "#3a2408",
    },
  },
  // Not classes: grey, so they do not read as something to book.
  notice: {
    colorName: "notice",
    label: "Notice",
    lightColors: {
      main: "#645e5e",
      container: "#eeedeb",
      onContainer: "#3f3a3a",
    },
  },
  closed: {
    colorName: "closed",
    label: "Space closed",
    lightColors: {
      main: "#222222",
      container: "#4a4444",
      onContainer: "#ffffff",
    },
  },
} as const;

const TIMEZONE = "America/Los_Angeles";

function toZoned(iso: string) {
  return Temporal.Instant.from(new Date(iso).toISOString()).toZonedDateTimeISO(
    TIMEZONE,
  );
}

/**
 * Whether signing in is a way to a place. Beside a Zeffy button it only
 * leaves a visitor wondering which of the two to press.
 */
function booksHere(session: ClassSessionView): boolean {
  if (session.salesClosed) return false;
  return !session.zeffyUrl || session.spotsRemaining === 0;
}

function toCalendarEvent(session: ClassSessionView): CalendarEvent {
  const register = registerUrl(session);

  return {
    id: session.id,
    title: session.title,
    start: toZoned(session.startsAt),
    end: toZoned(session.endsAt),
    location: session.location,
    calendarId: session.category,
    description: [
      CATEGORY_LABEL[session.category],
      session.priceText,
      sessionSeatsLabel(session),
      session.instructor.displayName
        ? `Instructor: ${session.instructor.displayName}`
        : null,
      register
        ? `Register: ${register}`
        : session.salesClosed
          ? null
          : "Sign in on the portal to book",
    ]
      .filter(Boolean)
      .join("\n"),
    zeffyUrl: register,
    category: session.category,
  };
}

function noticeTitle(notice: CalendarNotice) {
  return notice.closed ? `Closed: ${notice.title}` : notice.title;
}

function noticeKind(notice: CalendarNotice) {
  return notice.closed ? "Space closed" : "Notice";
}

function toNoticeEvent(row: NoticeOccurrence): CalendarEvent {
  const day = Temporal.PlainDate.from(row.date);
  return {
    id: row.id,
    title: noticeTitle(row.notice),
    start: row.allDay ? day : toZoned(row.startsAt),
    end: row.allDay ? day : toZoned(row.endsAt),
    calendarId: row.notice.closed ? "closed" : "notice",
    // One sentence: the pop-up runs separate lines together.
    description: row.notice.note || "No sign-up needed.",
    _options: { additionalClasses: ["calendar-notice"] },
  };
}

export function EventsCalendar() {
  const { provider, currentUser, revision } = useData();
  const [classes, setClasses] = useState<ClassSessionView[] | null>(null);
  const [notices, setNotices] = useState<CalendarNotice[]>([]);
  const [category, setCategory] = useState<Filter>("all");
  const [chosenLayout, setLayout] = useState<LayoutMode | null>(null);
  const phone = useSyncExternalStore(watchPhone, isPhone, isPhoneOnServer);
  const layout = chosenLayout ?? (phone ? "list" : "calendar");
  const [listLength, setListLength] = useState(LIST_PAGE);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const now = useNow();
  const photos = useEventPhotos();
  const isStaff = currentUser?.role === "staff" || currentUser?.role === "admin";

  const eventModal = useMemo(() => createEventModalPlugin(), []);
  const monthGrid = useMemo(() => createViewMonthGrid(), []);

  const calendar = useNextCalendarApp(
    {
      views: [
        monthGrid,
        createViewMonthAgenda(),
        createViewWeek(),
        createViewDay(),
        createViewList(),
      ],
      defaultView: monthGrid.name,
      locale: "en-US",
      timezone: TIMEZONE,
      firstDayOfWeek: 7,
      dayBoundaries: { start: "09:00", end: "21:00" },
      weekOptions: { gridHeight: 720, gridStep: 60 },
      calendars: { ...CALENDARS },
      events: [],
      callbacks: {
        onEventClick(event) {
          setSelectedId(String(event.id));
        },
      },
    },
    [eventModal],
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      // Full published catalog so month navigation isn't empty
      const rows = await provider.listClasses();
      if (!cancelled) setClasses(rows);
    })();
    return () => {
      cancelled = true;
    };
  }, [provider, revision]);

  // On its own, so the classes still show if the notices cannot be read.
  useEffect(() => {
    let cancelled = false;
    provider
      .listCalendarNotices()
      .then((rows) => {
        if (!cancelled) setNotices(rows);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [provider, revision]);

  const today = now === null ? null : shopDay(now);
  const occurrences = useMemo(() => {
    if (!today || (category !== "all" && category !== "notice")) return [];
    const first = notices.reduce((min, n) => (n.date < min ? n.date : min), today);
    return noticeOccurrences(notices, first, addDays(today, NOTICE_DAYS_AHEAD));
  }, [notices, today, category]);

  const filtered = useMemo(() => {
    if (!classes) return [];
    if (category === "all") return classes;
    return classes.filter((c) => c.category === category);
  }, [classes, category]);

  const listRows = useMemo(
    () =>
      [
        ...upcomingByStart(filtered, now).map((session) => ({
          at: session.startsAt,
          session,
          occurrence: null,
        })),
        ...occurrences
          .filter((row) => isStillAhead(row.endsAt, now))
          .map((occurrence) => ({ at: occurrence.startsAt, session: null, occurrence })),
      ].sort((a, b) => a.at.localeCompare(b.at)),
    [filtered, occurrences, now],
  );

  useEffect(() => {
    if (!calendar) return;
    calendar.events.set([
      ...filtered.map(toCalendarEvent),
      ...occurrences.map(toNoticeEvent),
    ]);
  }, [calendar, filtered, occurrences]);

  // The month view has no room for pictures, so the next few go above it.
  const photoCards = useMemo(() => {
    const seen = new Set<string>();
    return listRows
      .flatMap(({ at, session, occurrence }) => {
        const key = session ? classPhotoKey(session) : noticePhotoKey(occurrence.notice.id);
        const own = photos.get(key);
        if (!own?.length || seen.has(key)) return [];
        seen.add(key);
        return [{ key, at, session, occurrence, photos: own }];
      })
      .slice(0, PHOTO_CARDS);
  }, [listRows, photos]);

  // A filter that would come up empty is a dead end, so it is left out.
  const filters = CATEGORIES.filter(
    (c) =>
      c.id === "all" ||
      c.id === category ||
      (c.id === "notice"
        ? notices.length > 0
        : classes?.some((session) => session.category === c.id)),
  );

  const selected = classes?.find((c) => c.id === selectedId) ?? null;
  const selectedNotice = occurrences.find((row) => row.id === selectedId) ?? null;

  const popupDetails = (id: string): CalendarPopupDetails | null => {
    const session = classes?.find((c) => c.id === id);
    if (session) {
      return {
        title: session.title,
        kind: CATEGORY_LABEL[session.category],
        when: classTimeLabel(session.startsAt, session.endsAt),
        where: session.location,
        lines: [
          [session.priceText, sessionSeatsLabel(session)].filter(Boolean).join(" · "),
          session.instructor.displayName ? `With ${session.instructor.displayName}` : "",
          registerUrl(session) || session.salesClosed ? "" : "Sign in on the portal to book",
        ].filter(Boolean),
        signUpUrl: registerUrl(session),
        photos: photos.get(classPhotoKey(session)),
      };
    }
    const row = occurrences.find((o) => o.id === id);
    if (!row) return null;
    return {
      title: row.notice.title,
      kind: noticeKind(row.notice),
      when: `${noticeDayLabel(row.date)} · ${noticeTimeLabel(row.notice)}`,
      where: null,
      lines: [row.notice.note || "No sign-up needed."],
      signUpUrl: null,
      photos: photos.get(noticePhotoKey(row.notice.id)),
    };
  };

  if (classes === null || !calendar) {
    return <p className="text-secondary">Loading calendar…</p>;
  }

  return (
    <div className="space-y-6">
      {isStaff ? (
        <p>
          <Link
            href="/admin/notices?new"
            className="font-display inline-flex h-11 items-center rounded-full bg-button px-5 text-sm font-semibold text-white hover:bg-button-hover"
          >
            Add an event
          </Link>
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {filters.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                setCategory(c.id);
                setListLength(LIST_PAGE);
              }}
              className={cn(
                "font-display rounded-full px-4 py-2 text-sm font-medium transition-colors",
                category === c.id
                  ? "bg-primary/15 text-primary-text"
                  : "text-secondary hover:text-brown",
              )}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div
          role="group"
          aria-label="Calendar layout"
          className="inline-flex rounded-full border border-border bg-surface p-1"
        >
          {(
            [
              { id: "calendar", label: "Calendar" },
              { id: "list", label: "List" },
            ] as const
          ).map((option) => (
            <button
              key={option.id}
              type="button"
              aria-pressed={layout === option.id}
              onClick={() => setLayout(option.id)}
              className={cn(
                "font-display rounded-full px-4 py-1.5 text-sm font-semibold transition-colors",
                layout === option.id
                  ? "bg-button text-white"
                  : "text-secondary hover:text-brown",
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {layout === "calendar" ? (
        <>
          {photoCards.length > 0 ? (
            <section aria-labelledby="photo-cards-title">
              <h2
                id="photo-cards-title"
                className="font-display text-xl font-semibold text-brown"
              >
                See what’s coming up
              </h2>
              <ul className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
                {photoCards.map((card) => {
                  const title = card.session?.title ?? card.occurrence!.notice.title;
                  const when = card.session
                    ? classTimeLabel(card.session.startsAt, card.session.endsAt)
                    : `${noticeDayLabel(card.occurrence!.date)} · ${noticeTimeLabel(card.occurrence!.notice)}`;
                  const url = card.session ? registerUrl(card.session) : null;
                  return (
                    <li key={card.key}>
                      <EventCover photos={card.photos} title={title} className="w-full" />
                      <h3 className="mt-2 font-display font-semibold leading-snug text-brown">
                        {title}
                      </h3>
                      <p className="mt-0.5 text-sm text-secondary">{when}</p>
                      {url ? (
                        <a
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Sign up for ${title}, ${when}`}
                          className="mt-1 inline-block font-display text-sm font-semibold text-primary-text underline"
                        >
                          Sign up
                        </a>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
          <div className="sx-calendar overflow-hidden rounded-2xl border border-border bg-surface">
            <CalendarPopupProvider value={popupDetails}>
              <ScheduleXCalendar calendarApp={calendar} customComponents={CALENDAR_COMPONENTS} />
            </CalendarPopupProvider>
          </div>

          {selectedNotice ? (
            <aside className="rounded-2xl border border-dashed border-secondary bg-surface px-5 py-5 sm:px-6">
              <p className="eyebrow">{noticeKind(selectedNotice.notice)}</p>
              <h3 className="mt-2 font-display text-2xl font-semibold text-brown">
                {selectedNotice.notice.title}
              </h3>
              <p className="mt-2 text-secondary">
                {noticeDayLabel(selectedNotice.date)} ·{" "}
                {noticeTimeLabel(selectedNotice.notice)}
              </p>
              {selectedNotice.notice.note ? (
                <p className="mt-3 whitespace-pre-line text-charcoal">
                  {selectedNotice.notice.note}
                </p>
              ) : null}
              <EventPhotoGrid
                photos={photos.get(noticePhotoKey(selectedNotice.notice.id))}
                title={selectedNotice.notice.title}
                className="mt-5"
              />
              <div className="mt-5 flex flex-wrap items-center gap-3">
                {isStaff ? (
                  <Link
                    href={`/admin/notices?edit=${selectedNotice.notice.id}`}
                    className="font-display inline-flex h-11 items-center rounded-full border border-border px-5 text-sm font-semibold text-brown"
                  >
                    Edit event
                  </Link>
                ) : null}
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  className="font-display text-sm text-secondary underline"
                >
                  Clear
                </button>
              </div>
            </aside>
          ) : selected ? (
            <aside className="rounded-2xl border border-border bg-surface px-5 py-5 sm:px-6">
              <p className="eyebrow">{CATEGORY_LABEL[selected.category]}</p>
              <h3 className="mt-2 font-display text-2xl font-semibold text-brown">
                {selected.title}
              </h3>
              <p className="mt-2 text-secondary">
                {[classTimeLabel(selected.startsAt, selected.endsAt), selected.location, selected.priceText, sessionSeatsLabel(selected)]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <EventPhotoGrid
                photos={photos.get(classPhotoKey(selected))}
                title={selected.title}
                className="mt-5"
              />
              <div className="mt-5 flex flex-wrap gap-3">
                {registerUrl(selected) ? (
                  <a
                    href={registerUrl(selected)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-display inline-flex h-11 items-center rounded-full bg-button px-5 text-sm font-semibold text-white hover:bg-button-hover"
                  >
                    Sign up
                  </a>
                ) : null}
                {currentUser ? (
                  <Link
                    href={`/classes/${selected.id}`}
                    className="font-display inline-flex h-11 items-center rounded-full border border-border px-5 text-sm font-semibold text-brown"
                  >
                    Member details
                  </Link>
                ) : !booksHere(selected) ? null : (
                  <Link
                    href="/login"
                    className="font-display inline-flex h-11 items-center rounded-full border border-border px-5 text-sm font-semibold text-brown"
                  >
                    Sign in to book
                  </Link>
                )}
                {isStaff ? (
                  <Link
                    href={`/admin/classes/${selected.id}`}
                    className="font-display inline-flex h-11 items-center rounded-full border border-border px-5 text-sm font-semibold text-brown"
                  >
                    Edit class and photos
                  </Link>
                ) : null}
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  className="font-display text-sm text-secondary underline"
                >
                  Clear
                </button>
              </div>
            </aside>
          ) : (
            <p className="text-sm text-secondary">
              Pick a class on the calendar to see its details and sign up.
            </p>
          )}
        </>
      ) : listRows.length === 0 ? (
        <p className="text-secondary">
          No upcoming events
          {category !== "all"
            ? ` in ${CATEGORIES.find((c) => c.id === category)?.label ?? category}`
            : ""}
          .
        </p>
      ) : (
        <>
        <ul className="divide-y divide-border border-y border-border">
          {listRows.slice(0, listLength).map(({ session, occurrence }) => occurrence ? (
            <li key={occurrence.id} className="py-6 sm:flex sm:gap-6">
              <EventCover
                photos={photos.get(noticePhotoKey(occurrence.notice.id))}
                title={occurrence.notice.title}
                className="mb-4 w-full sm:mb-0 sm:w-48 sm:shrink-0 sm:self-start"
              />
              <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-display text-xl font-semibold text-brown">
                    {occurrence.notice.title}
                  </p>
                  <p className="mt-1 text-sm text-secondary">
                    {noticeDayLabel(occurrence.date)} · {noticeTimeLabel(occurrence.notice)}
                  </p>
                </div>
                <StatusPill tone={occurrence.notice.closed ? "danger" : "info"}>
                  {noticeKind(occurrence.notice)}
                </StatusPill>
              </div>
              {occurrence.notice.note ? (
                <p className="mt-3 whitespace-pre-line text-sm text-charcoal">
                  {occurrence.notice.note}
                </p>
              ) : null}
              {isStaff ? (
                <p className="mt-4">
                  <Link
                    href={`/admin/notices?edit=${occurrence.notice.id}`}
                    className="font-display text-sm font-semibold text-brown hover:underline"
                  >
                    Edit event →
                  </Link>
                </p>
              ) : null}
              </div>
            </li>
          ) : (
            <li key={session.id} className="py-6 sm:flex sm:gap-6">
              <EventCover
                photos={photos.get(classPhotoKey(session))}
                title={session.title}
                className="mb-4 w-full sm:mb-0 sm:w-48 sm:shrink-0 sm:self-start"
              />
              <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => setSelectedId(session.id)}
                    className="text-left font-display text-xl font-semibold text-brown hover:text-primary-text"
                  >
                    {session.title}
                  </button>
                  <p className="mt-1 text-sm text-secondary">
                    {classTimeLabel(session.startsAt, session.endsAt)}
                    {session.location ? ` · ${session.location}` : ""}
                  </p>
                </div>
                <StatusPill tone="muted">
                  {CATEGORY_LABEL[session.category]}
                </StatusPill>
              </div>
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-charcoal">
                <span>{session.priceText}</span>
                {sessionSeatsLabel(session) ? <span>{sessionSeatsLabel(session)}</span> : null}
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-4">
                {registerUrl(session) ? (
                  <Button asChild>
                    <a
                      href={registerUrl(session)!}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Sign up for ${session.title}, ${classTimeLabel(session.startsAt, session.endsAt)}`}
                    >
                      Sign up
                    </a>
                  </Button>
                ) : null}
                {currentUser ? (
                  <Link
                    href={`/classes/${session.id}`}
                    className="font-display text-sm font-semibold text-brown hover:underline"
                  >
                    Member details →
                  </Link>
                ) : !booksHere(session) ? null : (
                  <Link
                    href="/login"
                    className="font-display text-sm font-semibold text-brown hover:underline"
                  >
                    Sign in to book →
                  </Link>
                )}
                {isStaff ? (
                  <Link
                    href={`/admin/classes/${session.id}`}
                    className="font-display text-sm font-semibold text-brown hover:underline"
                  >
                    {photos.has(classPhotoKey(session)) ? "Edit class and photos →" : "Add photos →"}
                  </Link>
                ) : null}
              </div>
              </div>
            </li>
          ))}
        </ul>
        {listRows.length > listLength ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => setListLength((n) => n + LIST_PAGE)}
          >
            Show more
          </Button>
        ) : null}
        </>
      )}
    </div>
  );
}
