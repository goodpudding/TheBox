import { describe, expect, it } from "vitest";
import type { MembershipProduct } from "@/lib/data/types";
import {
  creditToSpend,
  householdPayPlan,
  householdPrices,
  sharedCreditOwner,
} from "@/lib/household";
import { inferMembershipTier } from "@/lib/zeffy/memberships";
import { splitHouseholdPayment } from "@/lib/zeffy/household-payment";
import type { ZeffyPayment } from "@/lib/zeffy/types";

const option = (name: string, priceCents: number, over: Partial<MembershipProduct> = {}) =>
  ({
    name,
    priceCents,
    tier: "household_addon",
    joinable: true,
    billingInterval: "monthly",
    zeffyUrl: "https://example.com/family",
    ...over,
  }) as MembershipProduct;

const adult = { priceCents: 2000 };
const community = { priceCents: 1000 };

describe("what each additional person pays", () => {
  it("is half of the ordinary price, whatever plan the first person has", () => {
    for (const tier of ["maker", "maker_pro", "community", null] as const) {
      expect(householdPrices(tier, "normal_price")).toEqual({ adult: 2000, community: 1000 });
    }
  });

  it("can be half of the first person's own plan with one setting", () => {
    expect(householdPrices("maker_pro", "first_person_plan")).toEqual({ adult: 3750, community: 1000 });
    expect(householdPrices("maker", "first_person_plan")).toEqual({ adult: 2000, community: 1000 });
    // A plan with no price of its own falls back to the ordinary price.
    expect(householdPrices("scholarship", "first_person_plan")).toEqual({ adult: 2000, community: 1000 });
  });
});

describe("whose credit is spent", () => {
  const now = Date.parse("2027-01-04T20:00:00Z");
  const person = { primaryUserId: "first", activeUntil: "2027-02-01T00:00:00Z", removedAt: null };
  const first = { tier: "maker_pro" as const, status: "active" as const, deletedAt: null };

  it("shares only a running Maker+ membership, and only with someone who is paid for", () => {
    expect(sharedCreditOwner(person, first, now)).toBe("first");
    expect(sharedCreditOwner({ ...person, activeUntil: null }, first, now)).toBeNull();
    expect(sharedCreditOwner({ ...person, activeUntil: "2027-01-04T00:00:00Z" }, first, now)).toBeNull();
    expect(sharedCreditOwner({ ...person, removedAt: "2027-01-02T00:00:00Z" }, first, now)).toBeNull();
    expect(sharedCreditOwner(person, { ...first, tier: "maker" }, now)).toBeNull();
    expect(sharedCreditOwner(person, { ...first, status: "lapsed" }, now)).toBeNull();
    expect(sharedCreditOwner(null, first, now)).toBeNull();
  });

  it("takes someone's own credit first, and never puts the family in debt", () => {
    expect(creditToSpend(500, 500, 5000)).toBe("own");
    expect(creditToSpend(500, 499, 5000)).toBe("shared");
    expect(creditToSpend(500, 0, 499)).toBe("own");
    expect(creditToSpend(500, 0, null)).toBe("own");
  });
});

describe("how to pay for family", () => {
  it("uses the option where the family's amount is typed", () => {
    expect(
      householdPayPlan([adult, community], 3000, [
        option("Household Add-on - Monthly", 2000),
        option("Household Add-on – Family total, Monthly", 0),
      ]),
    ).toMatchObject({ kind: "typed", amountCents: 3000 });
  });

  it("falls back to one payment for each person", () => {
    const products = [
      option("Household Add-on - Annual", 20000, { billingInterval: "annual" }),
      option("Household Add-on - Monthly", 2000),
    ];
    expect(householdPayPlan([adult, adult], 4000, products)).toEqual({
      kind: "each",
      url: "https://example.com/family",
      payments: [{ name: "Household Add-on - Monthly", priceCents: 2000, count: 2 }],
    });
    expect(householdPayPlan([adult, community], 3000, products)).toEqual({ kind: "ask" });
    expect(
      householdPayPlan([adult, community], 3000, [
        ...products,
        option("Household Add-on - Community, Monthly", 1000),
      ]),
    ).toMatchObject({ kind: "each", payments: [{ count: 1 }, { count: 1 }] });
  });

  it("has nothing to offer when Zeffy sells nothing that fits", () => {
    expect(householdPayPlan([adult], 2000, [])).toEqual({ kind: "ask" });
    expect(
      householdPayPlan([adult], 2000, [option("Maker", 2000, { tier: "maker" })]),
    ).toEqual({ kind: "ask" });
  });
});

describe("reading a household payment", () => {
  it("never reads a household option as a membership of its own", () => {
    expect(inferMembershipTier("Household Add-on - Community, Monthly", 1000)).toBe("household_addon");
    expect(inferMembershipTier("Community", 2000)).toBe("community");
  });

  it("splits it from a membership bought in the same payment", () => {
    const item = (rate_title: string, amount: number) => ({
      id: rate_title,
      type: "ticket" as const,
      amount,
      currency: "usd",
      rate_title,
    });
    const payment = {
      id: "p",
      created: 1_800_000_000,
      amount: 6000,
      status: "succeeded",
      campaign_category: "MembershipV2",
      items: [item("Maker - Monthly", 4000), item("Household Add-on - Monthly", 2000)],
    } as unknown as ZeffyPayment;
    const { household, rest } = splitHouseholdPayment(payment);
    expect(household).toMatchObject({ monthlyCents: 2000, counts: true });
    expect(rest?.items?.map((i) => i.rate_title)).toEqual(["Maker - Monthly"]);
    expect(splitHouseholdPayment({ ...payment, dispute: {} }).household?.counts).toBe(false);
    expect(splitHouseholdPayment({ ...payment, status: "failed" }).household?.counts).toBe(false);
  });
});
