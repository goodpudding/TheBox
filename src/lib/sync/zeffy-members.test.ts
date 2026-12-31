import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockDataProvider } from "@/lib/data/mock-provider";
import type { MockDataProvider } from "@/lib/data/mock-provider";
import {
  paidUntil,
  runningMemberships,
  syncZeffyMembersWith,
  type MemberSyncDeps,
} from "@/lib/sync/zeffy-members";
import type { ZeffyCampaign, ZeffyPayment } from "@/lib/zeffy/types";

const NOW = new Date("2026-12-29T20:00:00Z");
const at = (iso: string) => Math.floor(new Date(iso).getTime() / 1000);

const plans = {
  id: "camp-plans",
  object: "campaign",
  type: "ticketing",
  category: "membership",
  status: "active",
  title: "Memberships",
  rates: [
    { id: "r-maker-month", title: "Maker – Monthly", amount: 4000, currency: "usd" },
    { id: "r-extra", title: "Extra adult – Monthly", amount: 2000, currency: "usd", is_add_on: true },
  ],
} as unknown as ZeffyCampaign;

const classes = {
  ...plans,
  id: "camp-class",
  category: "event",
  title: "Class",
} as ZeffyCampaign;

let made = 0;
function pay(
  over: Partial<ZeffyPayment> & { title?: string | null; email?: string; interval?: string | null } = {},
): ZeffyPayment {
  const { title = "Maker – Monthly", email = "pat@example.org", interval = null, ...rest } = over;
  const amount = over.amount ?? 4000;
  made += 1;
  return {
    id: `pay-${made}`,
    object: "payment",
    created: at("2026-12-10T18:00:00Z"),
    amount,
    currency: "usd",
    status: "succeeded",
    type: "online",
    refund_status: "none",
    campaign_id: "camp-plans",
    campaign_type: "ticketing",
    campaign_category: "membership",
    buyer: { email, first_name: "Pat", last_name: "Lee" },
    items: [
      {
        id: `item-${made}`,
        type: "ticket",
        amount,
        currency: "usd",
        rate_id: "r-maker-month",
        rate_title: title,
        recurrence_interval: interval,
      },
    ],
    recurring: null,
    ...rest,
  } as ZeffyPayment;
}

function setup(payments: ZeffyPayment[]) {
  const provider = createMockDataProvider("u-admin") as MockDataProvider;
  const openProvider = vi.fn(async () => provider);
  const deps: MemberSyncDeps = {
    listCampaigns: async () => [{ ...plans, rates: undefined }, classes],
    getCampaign: async () => plans,
    listPayments: async () => payments,
    openProvider,
  };
  const find = async (email: string) =>
    (await provider.adminListMembers()).filter((u) => u.email.toLowerCase() === email);
  return { provider, deps, openProvider, find };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  // Any email or other call to the outside would go through fetch.
  vi.stubGlobal(
    "fetch",
    vi.fn(() => {
      throw new Error("no network");
    }),
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("paidUntil", () => {
  const until = (p: ZeffyPayment) => paidUntil(p, p.items![0]!)?.toISOString() ?? null;

  it("runs a monthly plan one month and a yearly plan one year", () => {
    expect(until(pay())).toBe("2027-01-10T18:00:00.000Z");
    expect(until(pay({ title: "Maker – Annual" }))).toBe("2027-12-10T18:00:00.000Z");
    expect(until(pay({ title: "Maker", interval: "yearly" }))).toBe("2027-12-10T18:00:00.000Z");
  });

  it("ends on the last day of a shorter month", () => {
    expect(until(pay({ created: at("2027-01-31T18:00:00Z") }))).toBe("2027-02-28T18:00:00.000Z");
  });

  it("takes the earlier end when Zeffy gives one of its own", () => {
    const recurring = (end: string) => ({
      is_recurring: true,
      status: "active",
      interval: "monthly",
      current_period_end: at(end),
    });
    expect(until(pay({ recurring: recurring("2027-01-05T00:00:00Z") }))).toBe(
      "2027-01-05T00:00:00.000Z",
    );
    expect(until(pay({ recurring: recurring("2027-03-05T00:00:00Z") }))).toBe(
      "2027-01-10T18:00:00.000Z",
    );
  });

  it("does not guess when nothing says how long", () => {
    expect(until(pay({ title: "Shop Steward" }))).toBeNull();
  });
});

describe("runningMemberships", () => {
  const read = (payments: ZeffyPayment[]) => runningMemberships(payments, [plans], NOW);

  it("leaves out what is not a paid membership running today", () => {
    const { running, leftOut } = read([
      pay({ status: "failed" }),
      pay({ status: "pending" }),
      pay({ refund_status: "full" }),
      pay({ refund_status: "partial" }),
      pay({ dispute: { status: "open" } }),
      pay({ type: "imported", amount: 0, title: "Maker – Annual" }),
      pay({ type: "manual", amount: 0, title: "Maker – Annual" }),
      pay({ title: "Shop Steward" }),
      pay({ title: "Maker – Annual", amount: 0 }),
      pay({ created: at("2026-11-20T18:00:00Z") }),
      pay({ title: "Maker – Annual", created: at("2025-12-28T18:00:00Z") }),
      pay({ title: "Household Add-on – Monthly" }),
      pay({ title: "Gift a Membership – 1 month" }),
      pay({ email: "" }),
      pay({ campaign_id: "camp-class", campaign_category: "event" }),
    ]);
    expect(running).toEqual([]);
    expect(leftOut).toEqual({
      not_paid: 2,
      refunded_or_disputed: 3,
      not_bought_online: 2,
      free: 1,
      end_unknown: 1,
      ended: 2,
      add_on_or_gift: 2,
      no_email: 1,
    });
  });

  it("skips an add-on by what Zeffy calls it, and keeps the plan bought with it", () => {
    const extra = {
      id: "i-extra",
      type: "ticket" as const,
      amount: 2000,
      currency: "usd",
      rate_id: "r-extra",
      rate_title: "Extra adult – Monthly",
    };
    const both = pay();
    both.items = [extra, ...both.items!];
    expect(read([both]).running[0]?.payment.items?.map((i) => i.rate_title)).toEqual([
      "Maker – Monthly",
    ]);
    expect(read([pay({ items: [extra] })]).leftOut).toEqual({ add_on_or_gift: 1 });
  });

  it("knows a membership page even when the payment has no category", () => {
    expect(read([pay({ campaign_category: undefined })]).running).toHaveLength(1);
  });

  it("keeps the newest payment for one email, however it is typed", () => {
    const old = pay({ email: "Pat@Example.org", created: at("2026-12-05T18:00:00Z") });
    const latest = pay({ email: "PAT@example.org ", title: "Patron – Monthly" });
    for (const order of [[old, latest], [latest, old]]) {
      const { running, leftOut } = read(order);
      expect(running.map((r) => [r.email, r.payment.id])).toEqual([["pat@example.org", latest.id]]);
      expect(leftOut).toEqual({ older_payment: 1 });
    }
  });
});

describe("syncZeffyMembersWith", () => {
  it("passes a payment for family on to the household, and never makes the buyer an add-on", async () => {
    const extra = pay({ title: "Household Add-on – Family total, Monthly", amount: 2000, email: "maya.chen@example.com" });
    const { deps, provider, find } = setup([extra]);
    await provider.addHouseholdPerson("u-maya", {
      firstName: "Ana",
      lastName: "Chen",
      email: "ana@example.com",
      rate: "adult",
      isAdult: true,
    });
    await syncZeffyMembersWith(deps, NOW);
    expect((await find("ana@example.com"))[0]).toMatchObject({ status: "active", shopAccess: true });
    expect((await find("maya.chen@example.com"))[0]!.tier).toBe("maker");
    // The next hour changes nothing.
    const before = JSON.stringify(provider.getState().users);
    await syncZeffyMembersWith(deps, NOW);
    expect(JSON.stringify(provider.getState().users)).toBe(before);
  });

  it("adds a paying member who has no account, once", async () => {
    const { deps, provider, find } = setup([
      pay({ email: "New.Person@Example.org" }),
      pay({ email: "new.person@example.org", created: at("2026-12-02T18:00:00Z") }),
    ]);
    const bookings = structuredClone(provider.getState().bookings);
    expect(await syncZeffyMembersWith(deps, NOW)).toMatchObject({ added: 1, updated: 0, failed: 0 });
    const [person, ...more] = await find("new.person@example.org");
    expect(more).toEqual([]);
    expect(person).toMatchObject({ status: "active", tier: "maker", role: "member", shopAccess: true });
    expect(provider.getState().bookings).toEqual(bookings);
    expect(fetch).not.toHaveBeenCalled();

    const again = await syncZeffyMembersWith(deps, NOW);
    expect(again).toMatchObject({ added: 0, updated: 0, leftOut: { already_counted: 1 } });
    expect(await find("new.person@example.org")).toHaveLength(1);
  });

  it("reads Maker+ as its own plan, with its machine credit", async () => {
    const { deps, provider, find } = setup([pay({ title: "Maker+ – Monthly", amount: 7500 })]);
    await syncZeffyMembersWith(deps, NOW);
    const [person] = await find("pat@example.org");
    expect(person?.tier).toBe("maker_pro");
    expect(
      provider.getState().creditLedgerEntries.filter((e) => e.userId === person!.id),
    ).toHaveLength(1);
  });

  async function existing(
    change: (p: MockDataProvider, id: string) => Promise<unknown>,
    changedAt: string,
    payment = pay({ title: "Patron – Monthly" }),
  ) {
    const s = setup([payment]);
    vi.setSystemTime(new Date("2026-11-01T18:00:00Z"));
    const user = await s.provider.adminCreateMember({ email: "pat@example.org", firstName: "Pat" });
    vi.setSystemTime(new Date(changedAt));
    await change(s.provider, user.id);
    vi.setSystemTime(NOW);
    const before = structuredClone((await s.find("pat@example.org"))[0]!);
    const counts = await syncZeffyMembersWith(s.deps, NOW);
    return { before, after: (await s.find("pat@example.org"))[0]!, counts };
  }

  it("makes an account that lapsed before the payment active again", async () => {
    const { after, counts } = await existing(
      (p, id) => p.adminUpdateMemberStatus(id, "lapsed", "u-admin"),
      "2026-12-01T18:00:00Z",
    );
    expect(counts).toMatchObject({ added: 0, updated: 1 });
    expect(after).toMatchObject({ status: "active", tier: "patron" });
  });

  it("leaves what staff set after the payment", async () => {
    const lapsed = await existing(
      (p, id) => p.adminUpdateMemberStatus(id, "lapsed", "u-admin"),
      "2026-12-20T18:00:00Z",
    );
    expect(lapsed.counts).toMatchObject({ updated: 0, leftOut: { changed_since: 1 } });
    expect(lapsed.after).toEqual(lapsed.before);

    const plan = await existing(
      (p, id) => p.adminUpdateMember(id, { tier: "scholarship", membershipEndsAt: "2027-06-30" }),
      "2026-12-20T18:00:00Z",
    );
    expect(plan.counts).toMatchObject({ updated: 0, leftOut: { changed_since: 1 } });
    expect(plan.after).toEqual(plan.before);
  });

  it("is not held up by a staff note", async () => {
    const { counts } = await existing(
      (p, id) => p.adminUpdateMember(id, { notes: "Met at the open house" }),
      "2026-12-20T18:00:00Z",
    );
    expect(counts.updated).toBe(1);
  });

  it("clears an end date staff set before the person paid", async () => {
    const { after, counts } = await existing(async (p, id) => {
      await p.adminUpdateMemberStatus(id, "active", "u-admin");
      await p.adminUpdateMember(id, { tier: "maker", membershipEndsAt: "2027-02-28" });
    }, "2026-12-01T18:00:00Z");
    expect(counts.updated).toBe(1);
    expect(after.membershipEndsAt ?? null).toBeNull();
  });

  it("never brings back someone suspended, even when they paid again", async () => {
    const { before, after, counts } = await existing(
      (p, id) => p.adminUpdateMemberStatus(id, "suspended", "u-admin"),
      "2026-12-01T18:00:00Z",
    );
    expect(counts).toMatchObject({ updated: 0, leftOut: { suspended_or_removed: 1 } });
    expect(after).toEqual(before);
  });

  it("leaves staff and admin accounts alone", async () => {
    const { before, after, counts } = await existing(
      (p, id) => p.adminUpdateMember(id, { role: "admin" }),
      "2026-12-01T18:00:00Z",
      pay({ title: "Friend of the Makerspace – Monthly" }),
    );
    expect(counts).toMatchObject({ updated: 0, leftOut: { staff_account: 1 } });
    expect(after).toEqual(before);
  });

  it("goes on with the others when one person cannot be saved", async () => {
    const { deps, provider, openProvider, find } = setup([
      pay({ email: "first@example.org" }),
      pay({ email: "second@example.org" }),
    ]);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(provider, "applyZeffyMembershipPayment").mockRejectedValueOnce(
      new Error("first@example.org was not saved"),
    );
    expect(await syncZeffyMembersWith(deps, NOW)).toMatchObject({ added: 1, failed: 1 });
    expect(openProvider).toHaveBeenCalledTimes(2);
    expect(await find("second@example.org")).toHaveLength(1);
    expect(JSON.stringify(log.mock.calls)).not.toContain("example.org");
    log.mockRestore();
  });

  it("does not open the database when nobody has a running membership", async () => {
    const { deps, openProvider } = setup([]);
    expect(await syncZeffyMembersWith(deps, NOW)).toMatchObject({ added: 0, updated: 0 });
    expect(openProvider).not.toHaveBeenCalled();
  });
});
