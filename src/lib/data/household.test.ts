import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadFixtures } from "./load-fixtures";
import { MockDataProvider } from "./mock-provider";
import { allSiteRecords, shouldPersistAfter } from "./persist-delta";
import { handleDataRpc } from "./rpc-policy";
import type { HouseholdRate } from "@/lib/household";
import type { MockFixtureBundle, User } from "./types";
import type { ZeffyPayment } from "@/lib/zeffy/types";

const NOW = new Date("2027-01-04T20:00:00Z");
const DAY = 86_400_000;
const MAYA = "u-maya";
const MAYA_EMAIL = "maya.chen@example.com";

let made = 0;
function pay(
  dollars: number,
  over: Partial<ZeffyPayment> & { email?: string; sub?: string | null; title?: string } = {},
): ZeffyPayment {
  made += 1;
  const {
    email = MAYA_EMAIL,
    sub = `sub-${made}`,
    title = "Household Add-on – Family total, Monthly",
    ...rest
  } = over;
  return {
    id: `pay-${made}`,
    object: "payment",
    created: Math.floor(Date.now() / 1000),
    amount: dollars * 100,
    currency: "usd",
    status: "succeeded",
    type: "online",
    refund_status: "none",
    campaign_id: "camp-household",
    campaign_type: "ticketing",
    campaign_category: "membership",
    buyer: { email, first_name: "Maya", last_name: "Chen" },
    items: [
      {
        id: `item-${made}`,
        type: "ticket",
        amount: dollars * 100,
        currency: "usd",
        rate_id: "r-family",
        rate_title: title,
      },
    ],
    recurring: sub ? { is_recurring: true, status: "active", interval: "month", subscription_id: sub } : null,
    ...rest,
  };
}

function setup() {
  const provider = new MockDataProvider(loadFixtures(), MAYA);
  // The rows themselves, to set up what a member or staff did elsewhere.
  const bundle = (provider as unknown as { state: MockFixtureBundle }).state;
  const user = (id: string) => bundle.users.find((u) => u.id === id)!;
  const byEmail = (email: string) => bundle.users.find((u) => u.email === email);
  const add = async (name: string, rate: HouseholdRate = "adult", by = MAYA) =>
    provider.addHouseholdPerson(by, {
      firstName: name,
      lastName: "Chen",
      email: `${name.toLowerCase()}@example.com`,
      rate,
      isAdult: true,
    });
  const paidNames = async (by = MAYA) =>
    (await provider.getHousehold(by)).people.filter((p) => p.paid).map((p) => p.firstName);
  return { bundle, provider, user, byEmail, add, paidNames };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

describe("adding family", () => {
  it("makes each person an account of their own, with no shop access before it is paid", async () => {
    const { provider, byEmail, add } = setup();
    await add("Ana");
    await add("Ben");
    await add("Cam");
    await add("Dot", "community");
    expect(byEmail("ana@example.com")).toMatchObject({
      status: "pending",
      shopAccess: false,
      tier: null,
      role: "member",
    });
    expect(await provider.getHousehold(MAYA)).toMatchObject({
      role: "primary",
      totalCents: 7000,
      paidCents: 0,
      owedCents: 7000,
    });
  });

  it("refuses someone under 18, a shared email, a bad email and the same person twice", async () => {
    const { provider, add } = setup();
    const input = { firstName: "Ana", lastName: "Chen", email: "ana@example.com", rate: "adult" as const };
    await expect(
      provider.addHouseholdPerson(MAYA, { ...input, isAdult: false }),
    ).rejects.toThrow("Teenagers can join on their own");
    await expect(
      provider.addHouseholdPerson(MAYA, { ...input, email: MAYA_EMAIL.toUpperCase(), isAdult: true }),
    ).rejects.toThrow("email address of their own");
    await expect(
      provider.addHouseholdPerson(MAYA, { ...input, email: "nope", isAdult: true }),
    ).rejects.toThrow("Enter their email address");
    await add("Ana");
    await expect(add("Ana")).rejects.toThrow("already on your family list");
  });

  it("gives one answer for every account that can't be added, and says nothing about it", async () => {
    const { bundle, provider, user } = setup();
    const answers = new Set<string>();
    const pending = bundle.users.find((u) => u.status === "pending" && u.role === "member")!;
    for (const [id, patch] of [
      ["u-admin", {}],
      ["u-nova", {}],
      ["u-skye", {}],
      [pending.id, { status: "suspended" }],
      [pending.id, { status: "pending", deletedAt: NOW.toISOString() }],
    ] as [string, Partial<User>][]) {
      Object.assign(user(id), patch);
      const error = await provider
        .addHouseholdPerson(MAYA, {
          firstName: "X",
          lastName: "Y",
          email: user(id).email,
          rate: "adult",
          isAdult: true,
        })
        .catch((err: Error) => err);
      answers.add((error as Error).message);
    }
    expect(answers.size).toBe(1);
    expect([...answers][0]).toMatch(/^We can't add that email here\./);
  });

  it("adds someone who only had an unused account", async () => {
    const { bundle, provider } = setup();
    const pending = bundle.users.find((u) => u.status === "pending" && u.role === "member")!;
    await provider.addHouseholdPerson(MAYA, {
      firstName: "Avery",
      lastName: "B",
      email: pending.email,
      rate: "adult",
      isAdult: true,
    });
    await provider.applyZeffyMembershipPayment(pay(20));
    expect(pending).toMatchObject({ status: "active", tier: "household_addon", shopAccess: true });
  });

  it("is only for members with a running plan of their own", async () => {
    const { user, add, provider } = setup();
    const plans: Partial<User>[] = [
      { status: "lapsed" },
      { status: "active", tier: "day" },
      { tier: "friend" },
      { tier: "household_addon" },
      { tier: "maker", shopAccess: false },
      { shopAccess: true, membershipEndsAt: new Date(NOW.getTime() - DAY).toISOString() },
    ];
    for (const plan of plans) {
      Object.assign(user(MAYA), plan);
      await expect(add("Ana")).rejects.toThrow("running membership of your own");
      expect((await provider.getHousehold(MAYA)).role).toBe("none");
    }
    // Moved from the old system: an end date that is still ahead.
    user(MAYA).membershipEndsAt = new Date(NOW.getTime() + 30 * DAY).toISOString();
    await add("Ana");
  });

  it("stops at 8 people", async () => {
    const { add } = setup();
    for (const name of ["A", "B", "C", "D", "E", "F", "G", "H"]) await add(`P${name}`);
    await expect(add("Pi")).rejects.toThrow("up to 8 people");
  });
});

describe("paying for family", () => {
  it("lets everyone in when the payment covers the whole list", async () => {
    const { provider, byEmail, add, user } = setup();
    for (const name of ["Ana", "Ben", "Cam", "Dee"]) await add(name);
    const before = { ...user(MAYA) };
    const payment = pay(80);
    expect((await provider.applyZeffyMembershipPayment(payment)).status).toBe("applied");
    for (const name of ["ana", "ben", "cam", "dee"]) {
      expect(byEmail(`${name}@example.com`)).toMatchObject({
        status: "active",
        tier: "household_addon",
        shopAccess: true,
      });
    }
    // The member's own plan is not touched by it.
    expect(user(MAYA)).toEqual(before);
    expect(await provider.getHousehold(MAYA)).toMatchObject({ paidCents: 8000, owedCents: 0 });
    expect((await provider.applyZeffyMembershipPayment(payment)).status).toBe("duplicate");
    expect((await provider.getHousehold(MAYA)).paidCents).toBe(8000);
  });

  it("lets nobody in when it is too little, until the rest is paid", async () => {
    const { provider, add, paidNames } = setup();
    for (const name of ["Ana", "Ben", "Cam"]) await add(name);
    await add("Dot", "community");
    await provider.applyZeffyMembershipPayment(pay(60));
    expect(await paidNames()).toEqual([]);
    expect((await provider.getHousehold(MAYA)).owedCents).toBe(1000);
    await provider.applyZeffyMembershipPayment(pay(10));
    expect(await paidNames()).toEqual(["Ana", "Ben", "Cam", "Dot"]);
  });

  it("keeps the others in when someone is added later, and lets the new one in once the rest is paid", async () => {
    const { provider, add, paidNames } = setup();
    await add("Ana");
    await add("Ben");
    await provider.applyZeffyMembershipPayment(pay(40));
    await add("Cam");
    expect(await paidNames()).toEqual(["Ana", "Ben"]);
    expect((await provider.getHousehold(MAYA)).owedCents).toBe(2000);
    await provider.applyZeffyMembershipPayment(pay(20));
    expect(await paidNames()).toEqual(["Ana", "Ben", "Cam"]);
  });

  it("counts a payment made before anyone was added", async () => {
    const { provider, add, paidNames } = setup();
    await provider.applyZeffyMembershipPayment(pay(20));
    await add("Ana");
    expect(await paidNames()).toEqual(["Ana"]);
  });

  it("takes a renewal instead of the month before it, never on top", async () => {
    const { provider, add, paidNames, byEmail } = setup();
    await add("Ana");
    await provider.applyZeffyMembershipPayment(pay(20, { sub: "sub-x" }));
    const first = byEmail("ana@example.com")!.membershipEndsAt!;
    vi.setSystemTime(new Date("2027-02-04T20:05:00Z"));
    await provider.applyZeffyMembershipPayment(pay(20, { sub: "sub-x" }));
    expect((await provider.getHousehold(MAYA)).paidCents).toBe(2000);
    await add("Ben");
    expect(await paidNames()).toEqual(["Ana"]);
    expect(byEmail("ana@example.com")!.membershipEndsAt! > first).toBe(true);
  });

  it("ends access 21 days after the last paid month, and brings it back with a payment", async () => {
    const { provider, add, byEmail } = setup();
    await add("Ana");
    await provider.applyZeffyMembershipPayment(pay(20, { sub: "sub-x" }));
    const ana = byEmail("ana@example.com")!;
    expect(ana.membershipEndsAt).toBe("2027-02-25T20:00:00.000Z");
    vi.setSystemTime(new Date("2027-02-24T20:00:00Z"));
    expect(await provider.settleHouseholds()).toBe(0);
    vi.setSystemTime(new Date("2027-02-26T20:00:00Z"));
    expect(await provider.settleHouseholds()).toBe(1);
    expect(ana).toMatchObject({ status: "lapsed", shopAccess: false });
    await provider.applyZeffyMembershipPayment(pay(20, { sub: "sub-x" }));
    expect(ana).toMatchObject({ status: "active", shopAccess: true });
  });

  it("takes access back when the payment is refunded, and ignores ones staff typed in", async () => {
    const { provider, add, paidNames } = setup();
    await add("Ana");
    await provider.applyZeffyMembershipPayment(pay(20, { type: "manual" }));
    expect(await paidNames()).toEqual([]);
    const payment = pay(20);
    await provider.applyZeffyMembershipPayment(payment);
    expect(await paidNames()).toEqual(["Ana"]);
    await provider.applyZeffyMembershipPayment({ ...payment, refund_status: "full" });
    expect(await paidNames()).toEqual([]);
  });

  it("counts a payment the family member made with their own email", async () => {
    const { provider, add, paidNames, byEmail } = setup();
    await add("Ana");
    await provider.applyZeffyMembershipPayment(
      pay(20, { email: "ana@example.com", title: "Household Add-on - Monthly" }),
    );
    expect(await paidNames()).toEqual(["Ana"]);
    expect(byEmail("ana@example.com")!.membershipEndsAt).toBeTruthy();
  });

  it("gives nothing to a stranger who buys only the add-on, whatever they typed", async () => {
    const { bundle, provider } = setup();
    const pending = bundle.users.find((u) => u.status === "pending" && u.role === "member")!;
    const result = await provider.applyZeffyMembershipPayment(
      pay(1, { email: pending.email }),
      undefined,
      { createIfMissing: true },
    );
    expect(result).toMatchObject({ status: "ignored", reason: "no_household" });
    expect(pending.status).toBe("pending");
    const users = bundle.users.length;
    await provider.applyZeffyMembershipPayment(pay(20, { email: "new@example.com" }), undefined, {
      createIfMissing: true,
    });
    expect(bundle.users.length).toBe(users);
  });

  it("counts a year paid at once at ten months' price", async () => {
    const { provider, add, byEmail } = setup();
    await add("Ana");
    await provider.applyZeffyMembershipPayment(
      pay(200, { title: "Household Add-on - Annual", sub: null }),
    );
    expect(byEmail("ana@example.com")!.membershipEndsAt).toBe("2028-01-04T20:00:00.000Z");
    expect((await provider.getHousehold(MAYA)).paidCents).toBe(2000);
  });
});

describe("changes afterwards", () => {
  it("tells someone on a list whose family it is, and shows them nobody else", async () => {
    const { provider } = setup();
    expect(await provider.getHousehold("u-skye")).toMatchObject({
      role: "person",
      primaryName: "Nova Park",
      people: [],
    });
  });

  it("ends a removed person's access and lets the money cover someone else", async () => {
    const { provider, add, byEmail, paidNames } = setup();
    const { personId } = await add("Ana");
    await add("Ben");
    await provider.applyZeffyMembershipPayment(pay(40));
    await provider.removeHouseholdPerson(MAYA, personId);
    expect(byEmail("ana@example.com")).toMatchObject({ status: "lapsed", shopAccess: false });
    expect(await provider.getHousehold(MAYA)).toMatchObject({ totalCents: 2000, paidCents: 4000 });
    await add("Cam");
    expect(await paidNames()).toEqual(["Ben", "Cam"]);
    // And the same person can come back.
    await add("Ana", "community");
    expect((await provider.getHousehold(MAYA)).people).toHaveLength(3);
  });

  it("does not take anyone off somebody else's list", async () => {
    const { provider, paidNames } = setup();
    await expect(provider.removeHouseholdPerson(MAYA, "household-u-skye")).rejects.toThrow(
      "not on your family list",
    );
    expect(await paidNames("u-nova")).toEqual(["Skye"]);
  });

  it("pauses the family when the member's own membership ends, and brings it back with it", async () => {
    const { provider, add, user, byEmail } = setup();
    await add("Ana");
    await provider.applyZeffyMembershipPayment(pay(20));
    user(MAYA).status = "lapsed";
    expect(await provider.settleHouseholds()).toBe(1);
    expect(byEmail("ana@example.com")!.status).toBe("lapsed");
    expect(await provider.getHousehold(MAYA)).toMatchObject({ role: "none", people: [{ paid: false }] });
    user(MAYA).status = "active";
    expect(await provider.settleHouseholds()).toBe(1);
    expect(byEmail("ana@example.com")!.status).toBe("active");
    expect(await provider.settleHouseholds()).toBe(0);
  });

  it("works for a member moved from the old system, before and after they pay on Zeffy", async () => {
    const { provider, add, user, byEmail, paidNames } = setup();
    // Active on the Maker plan with an end date, and no Zeffy payment yet.
    user(MAYA).membershipEndsAt = "2027-01-20T07:59:59.000Z";
    await add("Ana");
    await provider.applyZeffyMembershipPayment(pay(20));
    expect(await paidNames()).toEqual(["Ana"]);
    expect(user(MAYA).membershipEndsAt).toBe("2027-01-20T07:59:59.000Z");
    // Their paid time runs out: the family waits for them.
    vi.setSystemTime(new Date("2027-01-20T08:30:00Z"));
    Object.assign(user(MAYA), { status: "lapsed", shopAccess: false });
    await provider.settleHouseholds();
    expect(byEmail("ana@example.com")!.status).toBe("lapsed");
    // They join on Zeffy: both are back at once.
    await provider.applyZeffyMembershipPayment(pay(40, { title: "Maker – Monthly" }));
    expect(user(MAYA)).toMatchObject({ status: "active", membershipEndsAt: null });
    expect(byEmail("ana@example.com")).toMatchObject({ status: "active", shopAccess: true });
  });

  it("lets go of someone who buys a membership of their own", async () => {
    const { provider, add, byEmail } = setup();
    await add("Ana");
    await provider.applyZeffyMembershipPayment(pay(20));
    await provider.applyZeffyMembershipPayment(
      pay(40, { email: "ana@example.com", title: "Maker - Monthly" }),
    );
    expect(byEmail("ana@example.com")).toMatchObject({ tier: "maker", membershipEndsAt: null });
    expect((await provider.getHousehold(MAYA)).people).toEqual([]);
    await provider.settleHouseholds();
    expect(byEmail("ana@example.com")!.status).toBe("active");
  });

  it("leaves someone staff suspended alone", async () => {
    const { provider, add, byEmail } = setup();
    await add("Ana");
    byEmail("ana@example.com")!.status = "suspended";
    await provider.applyZeffyMembershipPayment(pay(20));
    expect(byEmail("ana@example.com")).toMatchObject({ status: "suspended", shopAccess: false });
  });
});

describe("the first person and the price", () => {
  it("puts the first person on top at their full price, apart from what is still to pay", async () => {
    const { provider, add, user } = setup();
    await add("Ana");
    await add("Dot", "community");
    expect(await provider.getHousehold(MAYA)).toMatchObject({
      first: { name: "Maya Chen", tier: "maker", planCents: 4000, yearly: false, paidThrough: null },
      prices: { adult: 2000, community: 1000 },
      people: [{ priceCents: 2000 }, { priceCents: 1000 }],
      totalCents: 3000,
      owedCents: 3000,
      sharedCreditCents: null,
    });
    user(MAYA).membershipEndsAt = "2027-01-20T07:59:59.000Z";
    expect((await provider.getHousehold(MAYA)).first?.paidThrough).toBe("2027-01-20T07:59:59.000Z");
  });
});

describe("sharing the Maker+ credit", () => {
  async function plusFamily() {
    const all = setup();
    const { provider, bundle, add, byEmail, user } = all;
    user(MAYA).tier = "maker_pro";
    bundle.creditLedgerEntries = [];
    // The month's credit comes with the first person's own payment.
    await provider.applyZeffyMembershipPayment(pay(75, { title: "Maker+ – Monthly" }));
    const { personId } = await add("Ana");
    await add("Ben");
    const ana = byEmail("ana@example.com")!;
    const ben = byEmail("ben@example.com")!;
    for (const person of [ana, ben]) {
      person.profileComplete = true;
      bundle.waiverSignatures.push({
        ...bundle.waiverSignatures[0]!,
        id: `w-${person.id}`,
        userId: person.id,
        version: bundle.settings.currentWaiverVersion,
      });
      const page = bundle.contentPages.find(
        (c) => c.slug === bundle.settings.memberExpectationsPolicySlug && c.published,
      );
      bundle.policyAcknowledgements.push({
        ...bundle.policyAcknowledgements[0]!,
        id: `a-${person.id}`,
        userId: person.id,
        policySlug: bundle.settings.memberExpectationsPolicySlug,
        version: page?.version ?? bundle.settings.currentWaiverVersion,
      });
    }
    const book = (userId: string, dollars: number) => {
      const session = bundle.classSessions[0]!;
      session.priceCents = dollars * 100;
      session.startsAt = "2027-03-01T20:00:00Z";
      session.endsAt = "2027-03-01T22:00:00Z";
      const id = `b-${userId}-${bundle.bookings.length}`;
      bundle.bookings.push({
        id,
        classSessionId: session.id,
        userId,
        status: "awaiting_payment",
        createdAt: NOW.toISOString(),
        updatedAt: NOW.toISOString(),
      });
      return id;
    };
    const balance = async (id: string) => (await provider.getCreditWallet(id)).balanceCents;
    return { ...all, ana, ben, personId, book, balance };
  }

  it("is one $50 for everyone, and nobody gets a second", async () => {
    const { provider, ana, ben, balance } = await plusFamily();
    expect(await balance(MAYA)).toBe(5000);
    // Not before they are paid for.
    expect((await provider.getCreditWallet(ana.id)).shared).toBeNull();
    await provider.applyZeffyMembershipPayment(pay(40));
    expect(await balance(MAYA)).toBe(5000);
    for (const person of [ana, ben]) {
      expect(await provider.getCreditWallet(person.id)).toMatchObject({
        balanceCents: 0,
        entries: [],
        shared: { ownerName: "Maya Chen", balanceCents: 5000 },
      });
      expect((await provider.getHousehold(person.id)).sharedCreditCents).toBe(5000);
    }
    expect((await provider.getHousehold(MAYA)).sharedCreditCents).toBe(5000);
  });

  it("goes down for everyone when one person spends it, and says who did", async () => {
    const { provider, ana, ben, balance, book } = await plusFamily();
    await provider.applyZeffyMembershipPayment(pay(40));
    const booking = book(ana.id, 30);
    await provider.payBookingWithCredits(booking, ana.id);
    expect(await balance(MAYA)).toBe(2000);
    const used = (await provider.getCreditWallet(MAYA)).entries.find((e) => e.kind === "class");
    expect(used).toMatchObject({
      amountCents: -3000,
      actorId: ana.id,
      note: expect.stringContaining("by Ana Chen"),
    });
    expect((await provider.getCreditWallet(ben.id)).shared?.balanceCents).toBe(2000);
    // What is left does not cover this one, so nothing is spent.
    await expect(provider.payBookingWithCredits(book(ben.id, 30), ben.id)).rejects.toThrow("$20.00");
    expect(await balance(MAYA)).toBe(2000);
    // A cancelled class goes back to the balance that paid, even after Ana left the list.
    await provider.cancel(booking, ana.id);
    expect(await balance(MAYA)).toBe(5000);
    expect(await balance(ana.id)).toBe(0);
  });

  it("stops when a person leaves the list, and keeps what is theirs", async () => {
    const { provider, bundle, ana, ben, balance, book, personId } = await plusFamily();
    await provider.applyZeffyMembershipPayment(pay(40));
    await provider.adminGrantCredits({ userId: ana.id, amountCents: 700, actorId: "u-admin" });
    const booking = book(ana.id, 30);
    await provider.payBookingWithCredits(booking, ana.id);
    await provider.removeHouseholdPerson(MAYA, personId);
    expect(await provider.getCreditWallet(ana.id)).toMatchObject({ balanceCents: 700, shared: null });
    expect((await provider.getCreditWallet(ben.id)).shared?.balanceCents).toBe(2000);
    await provider.cancel(booking, ana.id);
    expect(await balance(MAYA)).toBe(5000);
    expect(await balance(ana.id)).toBe(700);
    expect(bundle.creditLedgerEntries.filter((e) => e.kind === "membership_grant")).toHaveLength(1);
  });

  it("is not shared on any other plan", async () => {
    const { provider, user, ana } = await plusFamily();
    await provider.applyZeffyMembershipPayment(pay(40));
    user(MAYA).tier = "maker";
    expect((await provider.getCreditWallet(ana.id)).shared).toBeNull();
    expect((await provider.getHousehold(MAYA)).sharedCreditCents).toBeNull();
  });
});

describe("who can reach it", () => {
  const call = async (method: string, args: unknown[], as = MAYA) => {
    const provider = new MockDataProvider(loadFixtures(), as);
    const res = await handleDataRpc({
      method,
      args,
      sessionUser: await provider.getCurrentUser(),
      provider,
      productionLocked: true,
    });
    return res;
  };

  it("lets a member see and change only their own family", async () => {
    expect((await call("getHousehold", [MAYA])).status).toBe(200);
    // Naming someone else reads the member's own list, or is refused.
    const other = await call("getHousehold", ["u-nova"]);
    expect(JSON.stringify(other.body)).not.toContain("skye");
    const taken = await call("removeHouseholdPerson", ["u-nova", "household-u-skye"]);
    expect(taken.body).toMatchObject({ ok: false });
  });

  it("keeps the payment methods for staff", async () => {
    expect((await call("settleHouseholds", [])).status).toBe(403);
    expect((await call("applyZeffyMembershipPayment", [pay(80)])).status).toBe(403);
  });

  it("is saved as records", async () => {
    expect(shouldPersistAfter("addHouseholdPerson")).toBe(true);
    expect(shouldPersistAfter("settleHouseholds")).toBe(true);
    expect(shouldPersistAfter("getHousehold")).toBe(false);
    const { bundle, add } = setup();
    const { personId } = await add("Ana");
    expect(allSiteRecords(bundle).map((r) => r.id)).toContain(`householdPeople:${personId}`);
  });
});
