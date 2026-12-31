import type { MembershipProduct, MembershipTier, User } from "@/lib/data/types";
import { isStillAhead } from "@/lib/time-window";

/**
 * Family: people a member adds to their own membership. The first person pays
 * their full membership. Each additional person pays half, on Zeffy, and gets
 * an account of their own with their own waiver.
 *
 * Only adults for now. Teenagers join on their own at the student price, and a
 * parent signs their waiver at the makerspace.
 */
export type HouseholdRate = "adult" | "community";

/** Each kind of person, and what a full membership costs them a month. */
export const HOUSEHOLD_RATES: Record<HouseholdRate, { label: string; fullCents: number }> = {
  adult: { label: "Adult", fullCents: 4000 },
  community: { label: "Community Rate", fullCents: 2000 },
};

/** The part of the full price each additional person pays. */
export const HOUSEHOLD_SHARE = 0.5;

/**
 * What the half is taken from. The one place to change it. The owner chose
 * the ordinary price on Dec 31, 2026: half of a regular membership.
 * - `normal_price`: the ordinary price above, whatever plan the first person has.
 * - `first_person_plan`: the first person's own plan, so on Maker+ ($75) an
 *   adult pays $37.50. The Community Rate never costs more than half of itself.
 */
export type HouseholdPriceBase = "normal_price" | "first_person_plan";
export const HOUSEHOLD_PRICE_BASE: HouseholdPriceBase = "normal_price";

/** A month of each plan on Zeffy. Plans that are free or given are left out. */
const PLAN_MONTHLY_CENTS: Partial<Record<MembershipTier, number>> = {
  community: 2000,
  maker: 4000,
  maker_pro: 7500,
  patron: 6000,
  unlimited: 12000,
};

/** What the first person's own plan costs a month, or null when it is free or given. */
export function planMonthlyCents(tier: MembershipTier | null | undefined): number | null {
  return (tier && PLAN_MONTHLY_CENTS[tier]) || null;
}

export type HouseholdPrices = Record<HouseholdRate, number>;

/** What each additional person pays a month in this member's family. */
export function householdPrices(
  firstPersonTier: MembershipTier | null | undefined,
  base: HouseholdPriceBase = HOUSEHOLD_PRICE_BASE,
): HouseholdPrices {
  const plan = base === "first_person_plan" ? planMonthlyCents(firstPersonTier) : null;
  const adult = plan ?? HOUSEHOLD_RATES.adult.fullCents;
  return {
    adult: Math.round(adult * HOUSEHOLD_SHARE),
    community: Math.round(Math.min(adult, HOUSEHOLD_RATES.community.fullCents) * HOUSEHOLD_SHARE),
  };
}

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

/** The member whose membership it is: the first person, who pays in full. */
export interface HouseholdFirstPerson {
  name: string;
  tier: MembershipTier | null;
  /** What their plan costs a month. Null when it is free or given. */
  planCents: number | null;
  /** They pay once a year, at ten months' price. */
  yearly: boolean;
  /** Set for someone paid up to a day, such as a member moved from the old system. */
  paidThrough: string | null;
}

export interface HouseholdView {
  /** `person`: someone else's family membership covers them. `none`: no family yet, and none can be started. */
  role: "primary" | "person" | "none";
  /** Whose family it is, for a `person`. */
  primaryName: string | null;
  /** Null for a `person`. */
  first: HouseholdFirstPerson | null;
  /** What each additional person pays a month in this family. */
  prices: HouseholdPrices;
  /** The Maker+ credit the whole family spends from. Null when there is none to share. */
  sharedCreditCents: number | null;
  people: HouseholdPersonView[];
  /** What the additional people cost a month, without the first person. */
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

export function pricePerMonth(
  people: Pick<HouseholdPerson, "rate">[],
  prices: HouseholdPrices,
): number {
  return people.reduce((sum, person) => sum + prices[person.rate], 0);
}

/**
 * Whose credit someone on a family list may spend, besides their own: the
 * first person's, while that person is on Maker+ and this one is covered.
 * There is one balance. Nobody on the list is given credit of their own.
 */
export function sharedCreditOwner(
  person: Pick<HouseholdPerson, "primaryUserId" | "activeUntil" | "removedAt"> | null | undefined,
  first: Pick<User, "tier" | "status" | "deletedAt"> | null | undefined,
  now: number,
): string | null {
  if (!person || person.removedAt || !person.activeUntil || !first) return null;
  if (new Date(person.activeUntil).getTime() <= now) return null;
  if (first.deletedAt || first.status !== "active" || first.tier !== "maker_pro") return null;
  return person.primaryUserId;
}

/**
 * Which balance a cost comes from. Someone's own credit first, when it covers
 * it, then the family's. A cost neither covers stays with the person who made
 * it, so nobody can put the first person in debt.
 */
export function creditToSpend(
  costCents: number,
  ownCents: number,
  sharedCents: number | null,
): "own" | "shared" {
  if (ownCents >= costCents) return "own";
  return sharedCents !== null && sharedCents >= costCents ? "shared" : "own";
}

type Coverable = Pick<HouseholdPerson, "id" | "rate" | "addedAt">;

/**
 * Who is covered. When the money covers the whole list, everyone is. When it
 * does not, nobody new is let in, and the people who were already in stay as
 * far as the money reaches, first added first.
 */
function covered(
  people: Coverable[],
  paidCents: number,
  already: Set<string>,
  prices: HouseholdPrices,
): Set<string> {
  if (paidCents >= pricePerMonth(people, prices)) return new Set(people.map((p) => p.id));
  const stay = new Set<string>();
  let left = paidCents;
  const inOrder = people
    .filter((p) => already.has(p.id))
    .sort((a, b) => a.addedAt.localeCompare(b.addedAt));
  for (const person of inOrder) {
    const price = prices[person.rate];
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
  prices: HouseholdPrices,
): Map<string, string> {
  const alreadyIn = new Set(
    people
      .filter((p) => p.activeUntil && new Date(p.activeUntil).getTime() > now)
      .map((p) => p.id),
  );
  let on = covered(people, paidPerMonth(payments, now), alreadyIn, prices);
  const until = new Map<string, string>();
  const ends = [...new Set(newestOfEach(payments).map(endOf))]
    .filter((end) => end > now)
    .sort((a, b) => a - b);
  for (const end of ends) {
    const next = covered(
      people.filter((p) => on.has(p.id)),
      paidPerMonth(payments, end),
      on,
      prices,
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
  waiting: Pick<HouseholdPersonView, "priceCents">[],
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
  const amounts = [...new Set(waiting.map((p) => p.priceCents))].sort((a, b) => b - a);
  for (const priceCents of amounts) {
    const option = options.find((p) => p.priceCents === priceCents);
    if (!option) return { kind: "ask" };
    url ||= option.zeffyUrl!;
    const count = waiting.filter((p) => p.priceCents === priceCents).length;
    payments.push({ name: option.name, priceCents, count });
  }
  return url ? { kind: "each", url, payments } : { kind: "ask" };
}
