import type { MembershipProduct, User } from "@/lib/data/types";
import { isStillAhead } from "@/lib/time-window";

/**
 * Family: people a member adds to their own membership. The member pays their
 * own membership plus an amount a month for each person, on Zeffy, and each
 * person gets an account of their own with their own waiver.
 *
 * Only adults for now. Anyone under 18 joins at the shop with a parent.
 */
export type HouseholdRate = "adult" | "community";

export const HOUSEHOLD_RATES: Record<HouseholdRate, { label: string; priceCents: number }> = {
  adult: { label: "Adult", priceCents: 2000 },
  community: { label: "Community Rate", priceCents: 1000 },
};

/** How many people one member can have on their list at a time. */
export const HOUSEHOLD_MAX = 8;
/** How many they can ever add before staff have to help. Stops a stream of made-up accounts. */
export const HOUSEHOLD_ADDED_MAX = 25;

/** Days a payment that renews keeps counting after its month, for a late renewal. */
export const HOUSEHOLD_GRACE_DAYS = 21;

const DAY = 24 * 60 * 60 * 1000;

/** One person on one member's list. */
export interface HouseholdPerson {
  id: string;
  userId: string;
  primaryUserId: string;
  /** As the member typed it. */
  firstName: string;
  lastName: string;
  rate: HouseholdRate;
  addedAt: string;
  removedAt: string | null;
  /** Until when the family's payments cover them. Null while they are not covered. */
  activeUntil: string | null;
}

/** One Zeffy payment toward a member's family. The id is Zeffy's payment id. */
export interface HouseholdPayment {
  id: string;
  primaryUserId: string;
  subscriptionId: string | null;
  /** What it adds for one month. A year paid at once counts as ten months' price. */
  monthlyCents: number;
  paidAt: string;
  paidUntil: string;
  renews: boolean;
  /** Set when Zeffy says it was refunded or disputed. */
  voidedAt: string | null;
}

export interface NewHouseholdPerson {
  firstName: string;
  lastName: string;
  email: string;
  rate: HouseholdRate;
  /** The member says this person is 18 or older. */
  isAdult: boolean;
}

export interface HouseholdPersonView {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  rate: HouseholdRate;
  priceCents: number;
  profileDone: boolean;
  waiverSigned: boolean;
  /** Covered by what the family has paid. */
  paid: boolean;
}

export interface HouseholdView {
  /** `person`: someone else's family membership covers them. `none`: no family yet, and none can be started. */
  role: "primary" | "person" | "none";
  /** Whose family it is, for a `person`. */
  primaryName: string | null;
  people: HouseholdPersonView[];
  /** What everyone on the list costs a month. */
  totalCents: number;
  /** What the running payments add up to a month. */
  paidCents: number;
  /** What still has to be paid before everyone on the list is covered. */
  owedCents: number;
}

/** Whether this member can have family on their membership: a running plan of their own with shop access. */
export function mayAddFamily(user: User | null | undefined, now: number): boolean {
  if (!user || user.deletedAt || user.status !== "active" || !user.shopAccess) return false;
  if (!user.tier || ["day", "friend", "household_addon"].includes(user.tier)) return false;
  return !user.membershipEndsAt || isStillAhead(user.membershipEndsAt, now);
}

function endOf(payment: HouseholdPayment): number {
  const until = new Date(payment.paidUntil).getTime();
  return payment.renews ? until + HOUSEHOLD_GRACE_DAYS * DAY : until;
}

/**
 * The payments that count: only the newest of each subscription, so the days
 * of grace after one month never add up with the next month's payment.
 */
function newestOfEach(payments: HouseholdPayment[]): HouseholdPayment[] {
  const newest = new Map<string, HouseholdPayment>();
  for (const payment of payments) {
    if (payment.voidedAt) continue;
    const key = payment.subscriptionId ?? payment.id;
    const other = newest.get(key);
    if (!other || new Date(payment.paidAt) > new Date(other.paidAt)) newest.set(key, payment);
  }
  return [...newest.values()];
}

/** What the payments running at `at` add up to a month. */
export function paidPerMonth(payments: HouseholdPayment[], at: number): number {
  return newestOfEach(payments)
    .filter((payment) => endOf(payment) > at)
    .reduce((sum, payment) => sum + payment.monthlyCents, 0);
}

export function pricePerMonth(people: Pick<HouseholdPerson, "rate">[]): number {
  return people.reduce((sum, person) => sum + HOUSEHOLD_RATES[person.rate].priceCents, 0);
}

type Coverable = Pick<HouseholdPerson, "id" | "rate" | "addedAt">;

/**
 * Who is covered. When the money covers the whole list, everyone is. When it
 * does not, nobody new is let in, and the people who were already in stay as
 * far as the money reaches, first added first.
 */
function covered(people: Coverable[], paidCents: number, already: Set<string>): Set<string> {
  if (paidCents >= pricePerMonth(people)) return new Set(people.map((p) => p.id));
  const stay = new Set<string>();
  let left = paidCents;
  const inOrder = people
    .filter((p) => already.has(p.id))
    .sort((a, b) => a.addedAt.localeCompare(b.addedAt));
  for (const person of inOrder) {
    const price = HOUSEHOLD_RATES[person.rate].priceCents;
    if (price > left) continue;
    left -= price;
    stay.add(person.id);
  }
  return stay;
}

/** Until when each person is covered. People who are not covered now are left out. */
export function coverage(
  people: HouseholdPerson[],
  payments: HouseholdPayment[],
  now: number,
): Map<string, string> {
  const alreadyIn = new Set(
    people
      .filter((p) => p.activeUntil && new Date(p.activeUntil).getTime() > now)
      .map((p) => p.id),
  );
  let on = covered(people, paidPerMonth(payments, now), alreadyIn);
  const until = new Map<string, string>();
  const ends = [...new Set(newestOfEach(payments).map(endOf))]
    .filter((end) => end > now)
    .sort((a, b) => a - b);
  for (const end of ends) {
    const next = covered(
      people.filter((p) => on.has(p.id)),
      paidPerMonth(payments, end),
      on,
    );
    for (const id of on) if (!next.has(id)) until.set(id, new Date(end).toISOString());
    on = next;
  }
  return until;
}

/** How to pay an amount with the options that are on sale on Zeffy. */
export type HouseholdPayPlan =
  /** One option where the buyer types the family's amount. */
  | { kind: "typed"; url: string; name: string; amountCents: number }
  /** One payment for each person. */
  | { kind: "each"; url: string; payments: { name: string; priceCents: number; count: number }[] }
  /** Zeffy sells nothing that fits. */
  | { kind: "ask" };

export function householdPayPlan(
  waiting: Pick<HouseholdPersonView, "rate">[],
  owedCents: number,
  products: MembershipProduct[],
): HouseholdPayPlan {
  const options = products.filter(
    (p) =>
      p.tier === "household_addon" &&
      p.joinable &&
      p.billingInterval === "monthly" &&
      Boolean(p.zeffyUrl),
  );
  const typed = options.find((p) => /family total/i.test(p.name));
  if (typed) {
    return { kind: "typed", url: typed.zeffyUrl!, name: typed.name, amountCents: owedCents };
  }
  const payments: { name: string; priceCents: number; count: number }[] = [];
  let url = "";
  for (const rate of ["adult", "community"] as const) {
    const count = waiting.filter((p) => p.rate === rate).length;
    if (count === 0) continue;
    const option = options.find((p) => p.priceCents === HOUSEHOLD_RATES[rate].priceCents);
    if (!option) return { kind: "ask" };
    url ||= option.zeffyUrl!;
    payments.push({ name: option.name, priceCents: option.priceCents, count });
  }
  return url ? { kind: "each", url, payments } : { kind: "ask" };
}
