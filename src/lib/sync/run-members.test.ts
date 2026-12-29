import { beforeEach, describe, expect, it, vi } from "vitest";

const syncZeffyMembers = vi.fn();

vi.mock("@/lib/sync/zeffy-members", () => ({
  syncZeffyMembers: (now: Date) => syncZeffyMembers(now),
}));

vi.mock("@/lib/zeffy/client", () => ({
  listAllZeffyCampaigns: async () => [],
  listAllZeffyPayments: async () => [],
  getZeffyCampaign: async () => {
    throw new Error("not needed");
  },
}));

// An empty database with one admin to teach the classes.
vi.mock("@/lib/db", () => ({
  prisma: new Proxy(
    {},
    {
      get: (_t, model: string) =>
        new Proxy(
          {},
          {
            get: (_m, method: string) => async () => {
              if (method === "findMany") return [];
              if (method === "findFirst") return model === "user" ? { id: "u-admin" } : null;
              return null;
            },
          },
        ),
    },
  ),
}));

describe("the hourly run and Zeffy memberships", () => {
  beforeEach(() => {
    syncZeffyMembers.mockReset();
    vi.spyOn(console, "info").mockImplementation(() => {});
  });

  it("reports how many members came in", async () => {
    syncZeffyMembers.mockResolvedValue({ status: "checked", added: 2, updated: 1, failed: 0, leftOut: {} });
    const { runClassSync } = await import("./run");
    expect((await runClassSync()).members).toMatchObject({ added: 2, updated: 1 });
  });

  it("still finishes when the memberships cannot be read", async () => {
    syncZeffyMembers.mockRejectedValue(new Error("Zeffy API 500 for /payments"));
    const { runClassSync } = await import("./run");
    const result = await runClassSync();
    expect(result).toMatchObject({
      created: 0,
      members: { status: "error", message: "Zeffy API 500 for /payments" },
    });
    expect(result.lastSyncedAt).toBeTruthy();
  });
});
