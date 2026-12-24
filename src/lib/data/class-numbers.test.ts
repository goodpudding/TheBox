import { describe, expect, it } from "vitest";
import { loadFixtures } from "./load-fixtures";
import { MockDataProvider } from "./mock-provider";
import type { ClassSession } from "./types";

const STARTS = "2027-04-01T01:00:00.000Z";

/** One Zeffy event with two dates, as the sync leaves it. */
async function setup(
  dates: Record<string, { signedUp: number | null; size: number | null; salesClosed?: boolean }>,
) {
  const bundle = loadFixtures();
  const base: ClassSession = {
    ...bundle.classSessions[0],
    source: "zeffy",
    zeffyCampaignId: "neon",
    capacity: 8,
    priceCents: 2000,
    startsAt: STARTS,
    endsAt: "2027-04-01T03:00:00.000Z",
    cancelledAt: null,
    published: true,
    staffEditedFields: null,
    prerequisiteCertificationIds: [],
  };
  bundle.classSessions = [
    { ...base, id: "c1", slug: "neon-1", zeffyOccurrenceId: "d1" },
    { ...base, id: "c2", slug: "neon-2", zeffyOccurrenceId: "d2" },
  ];
  bundle.bookings = [];
  bundle.zeffyClassNumbers = {
    checkedAt: "2027-01-01T00:00:00.000Z",
    dates: Object.fromEntries(
      Object.entries(dates).map(([id, d]) => [
        `neon:${id}`,
        { salesClosed: false, price: "$25, members $20", ...d },
      ]),
    ),
  };
  const provider = new MockDataProvider(bundle, "u-admin");
  const view = async (id: string) => (await provider.getClass(id))!;
  return { provider, view };
}

describe("class numbers on the site", () => {
  it("shows what Zeffy sold, not who has an account here", async () => {
    const { view } = await setup({ d1: { signedUp: 3, size: 6 }, d2: { signedUp: 0, size: 6 } });
    expect(await view("c1")).toMatchObject({
      signedUp: 3,
      size: 6,
      spotsRemaining: 3,
      priceText: "$25, members $20",
    });
    expect((await view("c2")).signedUp).toBe(0);
  });

  it("shows no size and no spots when nobody has said how big the class is", async () => {
    const { view } = await setup({ d1: { signedUp: 3, size: null } });
    expect(await view("c1")).toMatchObject({ signedUp: 3, size: null, spotsRemaining: null });
    expect(await view("c2")).toMatchObject({ signedUp: null, size: null, spotsRemaining: null });
  });

  it("uses a size staff type for every date, even the same number as the stand-in", async () => {
    const { provider, view } = await setup({
      d1: { signedUp: 3, size: null },
      d2: { signedUp: 1, size: null },
    });
    await provider.adminUpsertClass({ ...(await view("c1")), capacity: 8 });
    expect((await view("c1")).spotsRemaining).toBe(5);
    expect((await view("c2")).spotsRemaining).toBe(7);
  });

  it("leaves the size unknown when staff save a class without typing one", async () => {
    const { provider, view } = await setup({ d1: { signedUp: 3, size: null } });
    await provider.adminUpsertClass({ ...(await view("c1")), title: "Neon", capacity: undefined });
    const after = await view("c1");
    expect(after.title).toBe("Neon");
    expect(after.size).toBeNull();
    expect(after.capacity).toBe(8);
  });
});
