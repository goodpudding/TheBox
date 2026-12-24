import type { Booking, ClassSession } from "@/lib/data/types";
import type { ZeffyCampaign, ZeffyPayment, ZeffyRate } from "@/lib/zeffy/types";

/**
 * What Zeffy says about each class date: how many people signed up, the class
 * size when it can be read, whether sales are closed, and the price.
 *
 * Zeffy's API does not share the limit set on a whole event, only a limit set
 * on one kind of ticket. So the class size is often not known, and then the
 * site shows no size instead of a made-up one. Kept as one SiteRecord row
 * (`zeffyClassNumbers:default`), written by the hourly pull.
 */
export interface ZeffyDateNumbers {
  /** People signed up on Zeffy. Null when it cannot be told. */
  signedUp: number | null;
  /** The class size, in people. Null when Zeffy does not give it. */
  size: number | null;
  salesClosed: boolean;
  /** "$25, members $20". Null when Zeffy sent no prices. */
  price: string | null;
}

export interface ZeffyClassNumbers {
  checkedAt: string | null;
  /** By `zeffyDateKey`. */
  dates: Record<string, ZeffyDateNumbers>;
}

export interface ClassSeats {
  signedUp: number | null;
  size: number | null;
  /** Null unless both of the above are known. */
  spotsRemaining: number | null;
  salesClosed: boolean;
  priceText: string;
}

const SEAT_STATUSES: readonly Booking["status"][] = ["booked", "awaiting_payment", "attended"];

export function zeffyDateKey(campaignId: string, occurrenceId: string): string {
  return `${campaignId}:${occurrenceId}`;
}

const wholeOrNull = (value: unknown) =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null;

/** The saved row, with anything missing or damaged read as "not known". */
export function normalizeZeffyClassNumbers(raw: unknown): ZeffyClassNumbers {
  const saved = (raw && typeof raw === "object" ? raw : {}) as Partial<ZeffyClassNumbers>;
  const dates: ZeffyClassNumbers["dates"] = {};
  for (const [key, value] of Object.entries(saved.dates ?? {})) {
    if (!value || typeof value !== "object") continue;
    dates[key] = {
      signedUp: wholeOrNull(value.signedUp),
      size: wholeOrNull(value.size) || null,
      salesClosed: value.salesClosed === true,
      price: typeof value.price === "string" && value.price ? value.price : null,
    };
  }
  return { checkedAt: typeof saved.checkedAt === "string" ? saved.checkedAt : null, dates };
}

/** How many people one ticket is for. "Pair ticket (2 people)" is 2. */
function peoplePerTicket(title: string | null | undefined): number {
  const written = /\b(\d{1,2})\s*(?:people|persons)\b/i.exec(title ?? "");
  if (written) return Math.max(1, Number(written[1]));
  return /\b(?:pair|couple)s?\b/i.test(title ?? "") ? 2 : 1;
}

const isFree = (campaign: ZeffyCampaign) => {
  const rates = (campaign.rates ?? []).filter((r) => !r.is_add_on);
  return rates.length > 0 && rates.every((r) => r.amount === 0 && !r.is_pay_what_you_can);
};

/** People in one payment, whether Zeffy lists a pair as one ticket or two. */
function peopleIn(payment: ZeffyPayment, rates: Map<string, ZeffyRate>): number {
  const byRate = new Map<string, { title: string; count: number; paid: number; price: number }>();
  for (const item of payment.items ?? []) {
    if (item.type !== "ticket") continue;
    const rate = item.rate_id ? rates.get(item.rate_id) : undefined;
    if (rate?.is_add_on) continue;
    const key = item.rate_id ?? item.rate_title ?? "";
    const line = byRate.get(key) ?? {
      title: rate?.title ?? item.rate_title ?? "",
      count: 0,
      paid: 0,
      price: rate?.amount ?? 0,
    };
    line.count += 1;
    line.paid += item.amount;
    byRate.set(key, line);
  }
  let people = 0;
  for (const line of byRate.values()) {
    const each = peoplePerTicket(line.title);
    if (each === 1 || line.price <= 0) {
      people += line.count;
      continue;
    }
    // What was paid tells how many group tickets were bought.
    const bought = Math.min(line.count, Math.max(1, Math.round(line.paid / line.price)));
    people += bought * each;
  }
  return people;
}

/** People signed up for each date of an event, by occurrence id. */
export function countSignups(
  campaign: ZeffyCampaign,
  payments: readonly ZeffyPayment[],
): Record<string, number | null> {
  const ids = (campaign.occurrences ?? []).map((o) => o.id);
  const dates = ids.length > 0 ? ids : ["default"];
  const none = () => Object.fromEntries(dates.map((id) => [id, null]));

  // Until one free sign-up has been listed, an empty list for a free event
  // could mean "nobody" or "Zeffy does not list these".
  const listsFree = payments.some(
    (p) => p.amount === 0 && (p.items ?? []).some((i) => i.type === "ticket"),
  );
  if (isFree(campaign) && !listsFree) return none();

  const rates = new Map((campaign.rates ?? []).map((r) => [r.id, r]));
  const counts: Record<string, number | null> = Object.fromEntries(dates.map((id) => [id, 0]));
  for (const payment of payments) {
    if (payment.campaign_id !== campaign.id) continue;
    if (payment.status !== "succeeded" || payment.refund_status === "full") continue;
    const people = peopleIn(payment, rates);
    if (people === 0) continue;
    const date = dates.length === 1 ? dates[0]! : payment.occurrence_id;
    if (!date) return none();
    // A date since removed from the event has no class to count for.
    if (date in counts) counts[date] = (counts[date] ?? 0) + people;
  }
  return counts;
}

/**
 * The class size, when Zeffy gives one that can be trusted: a line reading
 * "Class size: 6" in the event's description, or the ticket limit of an event
 * with one date and one kind of ticket. Several kinds each carry their own
 * limit while sharing the room, so those do not add up to a class size.
 */
export function classSizeFromZeffy(campaign: ZeffyCampaign): number | null {
  const text = (campaign.description ?? "").replace(/<[^>]*>|&nbsp;/g, " ");
  const written = /\bclass size\s*:\s*(\d{1,3})\b/i.exec(text);
  if (written && Number(written[1]) > 0) return Number(written[1]);

  const rates = (campaign.rates ?? []).filter((r) => !r.is_add_on);
  const only = rates.length === 1 ? rates[0] : undefined;
  if (only?.seats && only.seats > 0 && (campaign.occurrences ?? []).length <= 1) {
    return only.seats * peoplePerTicket(only.title);
  }
  return null;
}

const dollars = (cents: number) =>
  cents % 100 === 0 ? `$${cents / 100}` : `$${(cents / 100).toFixed(2)}`;

function priceRange(rates: ZeffyRate[]): string {
  const amounts = rates.map((r) => r.amount);
  const low = Math.min(...amounts);
  const high = Math.max(...amounts);
  if (high === 0) return "Free";
  const from = low === 0 ? "Free" : dollars(low);
  return low === high ? from : `${from} to ${dollars(high)}`;
}

/** "$25, members $20". Null when Zeffy sent no ticket types. */
export function zeffyPriceText(rates: ZeffyRate[] | undefined): string | null {
  const tickets = (rates ?? []).filter((r) => !r.is_add_on && Number.isFinite(r.amount));
  if (tickets.length === 0) return null;
  if (tickets.some((r) => r.is_pay_what_you_can)) return "Pay what you can";
  // A pair ticket beside single ones is an extra offer, not the price.
  const singles = tickets.filter((r) => peoplePerTicket(r.title) === 1);
  const shown = singles.length > 0 ? singles : tickets;
  const forMembers = (r: ZeffyRate) =>
    /\bmembers?\b/i.test(r.title) && !/\bnon[\s-]*members?\b/i.test(r.title);
  const members = shown.filter(forMembers);
  const everyone = shown.filter((r) => !forMembers(r));
  if (members.length === 0 || everyone.length === 0) return priceRange(shown);
  const memberPrice = priceRange(members);
  return `${priceRange(everyone)}, members ${memberPrice === "Free" ? "free" : memberPrice}`;
}

/**
 * Zeffy has no "sales closed" field, only a status word it does not list the
 * values of. Events on sale read "active". If none does, Zeffy has changed
 * its words, and only one that says closed counts.
 */
export function zeffySalesClosed(campaign: ZeffyCampaign, someActive: boolean): boolean {
  const status = (campaign.status ?? "").toLowerCase();
  return someActive ? status !== "active" : /clos/.test(status);
}

type SeatClass = Pick<
  ClassSession,
  | "source"
  | "capacity"
  | "priceCents"
  | "zeffyCampaignId"
  | "zeffyOccurrenceId"
  | "staffEditedFields"
>;

/** Who is in a class and how much room is left, as far as it is known. */
export function classSeats(
  session: SeatClass,
  bookings: readonly Pick<Booking, "status" | "zeffyPaymentId">[],
  numbers: ZeffyClassNumbers,
): ClassSeats {
  const onSite = bookings.filter((b) => SEAT_STATUSES.includes(b.status));
  const ownPrice = session.priceCents <= 0 ? "Free" : dollars(session.priceCents);
  if (session.source !== "zeffy") {
    return {
      signedUp: onSite.length,
      size: session.capacity,
      spotsRemaining: Math.max(0, session.capacity - onSite.length),
      salesClosed: false,
      priceText: ownPrice,
    };
  }
  const staffOwned = session.staffEditedFields ?? [];
  const date =
    numbers.dates[zeffyDateKey(session.zeffyCampaignId ?? "", session.zeffyOccurrenceId ?? "default")];
  // Someone who paid on Zeffy is already in Zeffy's count.
  const signedUp =
    date?.signedUp == null
      ? null
      : date.signedUp + onSite.filter((b) => !b.zeffyPaymentId).length;
  const size = staffOwned.includes("capacity") ? session.capacity : (date?.size ?? null);
  return {
    signedUp,
    size,
    spotsRemaining: signedUp === null || size === null ? null : Math.max(0, size - signedUp),
    salesClosed: date?.salesClosed ?? false,
    priceText: staffOwned.includes("priceCents") ? ownPrice : (date?.price ?? ownPrice),
  };
}

/** For staff: "3 of 6 signed up", "3 signed up", "Sign-ups not known". */
export function seatsText(seats: Pick<ClassSeats, "signedUp" | "size">): string {
  if (seats.signedUp === null) return "Sign-ups not known";
  return seats.size === null
    ? `${seats.signedUp} signed up`
    : `${seats.signedUp} of ${seats.size} signed up`;
}
