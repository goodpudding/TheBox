import { describe, expect, it } from "vitest";
import type { MembershipProduct } from "@/lib/data/types";
import { householdPayPlan } from "@/lib/household";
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

const adult = { rate: "adult" as const };
const community = { rate: "community" as const };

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
