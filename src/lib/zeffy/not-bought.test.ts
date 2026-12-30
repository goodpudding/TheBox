import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockDataProvider, type MockDataProvider } from "@/lib/data/mock-provider";
import type { ZeffyPayment } from "@/lib/zeffy/types";

let provider: MockDataProvider;
let payments: ZeffyPayment[] = [];

vi.mock("@/lib/data/factory", () => ({ createServerDataProvider: async () => provider }));
vi.mock("@/lib/zeffy/config", () => ({ getZeffyApiKey: () => "key" }));
vi.mock("@/lib/zeffy/client", () => ({
  listAllZeffyPayments: async () => payments,
  getZeffyCampaign: async () => {
    throw new Error("not needed");
  },
}));

const EMAIL = "pat@example.org";

function entry(over: Partial<ZeffyPayment>): ZeffyPayment {
  const amount = over.amount ?? 4000;
  return {
    id: "pay-1",
    object: "payment",
    created: Math.floor(Date.now() / 1000) - 3600,
    amount,
    currency: "usd",
    status: "succeeded",
    campaign_id: "camp-plans",
    campaign_type: "ticketing",
    campaign_category: "membership",
    buyer: { email: EMAIL, first_name: "Pat", last_name: "Lee" },
    items: [{ id: "i1", type: "ticket", amount, currency: "usd", rate_title: "Maker – Annual" }],
    ...over,
  };
}

const notBought: Array<[string, Partial<ZeffyPayment>]> = [
  ["an imported membership", { type: "imported", amount: 0 }],
  ["an imported membership with an amount", { type: "imported" }],
  ["one staff typed in", { type: "manual" }],
  ["a free one", { type: "online", amount: 0 }],
  [
    "a free one with a donation on top",
    {
      type: "online",
      amount: 1000,
      items: [
        { id: "i1", type: "ticket", amount: 0, currency: "usd", rate_title: "Maker – Annual" },
        { id: "i2", type: "additional_donation", amount: 1000, currency: "usd" },
      ],
    },
  ],
  ["a refunded one", { type: "online", refund_status: "full" }],
];

const ways: Array<[string, (payment: ZeffyPayment) => Promise<unknown>]> = [
  [
    "the payment webhook",
    async (payment) => {
      const { applyZeffyWebhookPayment } = await import("@/lib/zeffy/provider-bridge");
      await applyZeffyWebhookPayment(provider, payment);
    },
  ],
  [
    "opening Account",
    async (payment) => {
      payments = [payment];
      const { syncZeffyPurchasesForEmail } = await import("@/lib/zeffy/sync-purchases");
      await syncZeffyPurchasesForEmail(EMAIL);
    },
  ],
];

const person = async () => (await provider.adminListMembers()).find((u) => u.email === EMAIL);

async function movedMember() {
  const { id } = await provider.adminCreateMember({ email: EMAIL, firstName: "Pat" });
  await provider.adminUpdateMemberStatus(id, "active", "u-admin");
  await provider.adminUpdateMember(id, {
    tier: "maker",
    shopAccess: true,
    membershipEndsAt: "2099-06-30",
  });
  return structuredClone((await person())!);
}

describe.each(ways)("a membership nobody bought, through %s", (_way, run) => {
  beforeEach(() => {
    provider = createMockDataProvider("u-admin") as MockDataProvider;
  });

  it.each(notBought)("%s opens no account and keeps an end date", async (_name, over) => {
    await run(entry(over));
    expect(await person()).toBeUndefined();

    const before = await movedMember();
    expect(before.membershipEndsAt).toBeTruthy();
    await run(entry(over));
    expect(await person()).toEqual(before);
  });

  it("a real payment later clears the end date", async () => {
    await movedMember();
    await run(entry({ type: "online" }));
    expect(await person()).toMatchObject({ status: "active", membershipEndsAt: null });
  });
});
