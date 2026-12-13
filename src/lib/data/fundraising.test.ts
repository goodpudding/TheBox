import { describe, expect, it } from "vitest";
import {
  DEFAULT_WISHLIST_FUNDRAISING,
  applyFundraisingInput,
  coreBuildCents,
  findDonationCampaign,
  fundraisingView,
  normalizeWishlistFundraising,
  WISHLIST_ZEFFY_FORM_URL,
  isZeffyDashboardUrl,
  normalizeZeffyUrl,
  safeDonationUrl,
  sumSucceededPayments,
  zeffyFormIdFromUrl,
} from "./fundraising";
import { createMockDataProvider } from "./mock-provider";
import { syncWishlistDonationsWith } from "@/lib/sync/wishlist-donations";

const items = [
  { tier: "core" as const, priceCents: 10_000, qty: 2 },
  { tier: "core" as const, priceCents: 5_000, qty: 1 },
  { tier: "stretch" as const, priceCents: 99_900, qty: 1 },
];

describe("wishlist fundraising", () => {
  it("uses the core build total when no goal is set", () => {
    expect(coreBuildCents(items)).toBe(25_000);
    const view = fundraisingView(
      { ...DEFAULT_WISHLIST_FUNDRAISING, uses: [], zeffyRaisedCents: 5_000, offlineCents: 2_500 },
      items,
    );
    expect(view.goalCents).toBe(25_000);
    expect(view.goalIsCustom).toBe(false);
    expect(view.raisedCents).toBe(7_500);
    expect(view.percent).toBe(30);
  });

  it("caps the meter at 100 and prefers a set goal", () => {
    const view = fundraisingView(
      { ...DEFAULT_WISHLIST_FUNDRAISING, goalCents: 1_000, offlineCents: 5_000 },
      items,
    );
    expect(view.goalCents).toBe(1_000);
    expect(view.percent).toBe(100);
  });

  it("never sends people to a starter example link", () => {
    expect(safeDonationUrl("https://www.zeffy.com/en-US/donation-form/example-the-box-donate")).toBeNull();
    expect(safeDonationUrl("http://www.zeffy.com/x")).toBeNull();
    const view = fundraisingView(DEFAULT_WISHLIST_FUNDRAISING, items, "https://www.zeffy.com/en-US/donation-form/real");
    expect(view.donateUrl).toBe("https://www.zeffy.com/en-US/donation-form/real");
  });

  it("reads damaged records field by field", () => {
    const f = normalizeWishlistFundraising({ goalCents: "abc", offlineCents: -4, donationUrl: 7 });
    expect(f.goalCents).toBe(0);
    expect(f.offlineCents).toBe(0);
    expect(f.donationUrl).toBe(WISHLIST_ZEFFY_FORM_URL);
  });

  it("matches a Zeffy form whatever the language prefix", () => {
    expect(normalizeZeffyUrl("https://www.zeffy.com/en-US/donation-form/the-box/")).toBe(
      normalizeZeffyUrl("https://zeffy.com/fr-CA/donation-form/the-box?x=1"),
    );
    const found = findDonationCampaign(
      [
        { id: "c1", url: "https://www.zeffy.com/en-US/ticketing/class" },
        { id: "c2", url: "https://www.zeffy.com/en-US/donation-form/the-box" },
      ],
      "https://www.zeffy.com/donation-form/the-box",
    );
    expect(found?.id).toBe("c2");
  });

  it("counts only payments that went through, once each", () => {
    expect(
      sumSucceededPayments([
        { id: "p1", amount: 2_500, status: "succeeded" },
        { id: "p1", amount: 2_500, status: "succeeded" },
        { id: "p2", amount: 1_000, status: "refunded" },
        { id: "p3", amount: 500 },
      ]),
    ).toBe(3_000);
  });

  it("rejects bad input and resets the Zeffy count for a new form", () => {
    const current = {
      ...DEFAULT_WISHLIST_FUNDRAISING,
      donationUrl: "https://www.zeffy.com/en-US/donation-form/a",
      zeffyCampaignId: "c1",
      zeffyRaisedCents: 9_000,
    };
    expect(() =>
      applyFundraisingInput(current, { goalCents: -1, offlineCents: 0, donationUrl: "" }, "now"),
    ).toThrow(/goal/);
    expect(() =>
      applyFundraisingInput(current, { goalCents: 0, offlineCents: 0, donationUrl: "ftp://x" }, "now"),
    ).toThrow(/https/);
    const same = applyFundraisingInput(
      current,
      { goalCents: 100, offlineCents: 0, donationUrl: "https://zeffy.com/donation-form/a/" },
      "now",
    );
    expect(same.zeffyRaisedCents).toBe(9_000);
    const changed = applyFundraisingInput(
      current,
      { goalCents: 100, offlineCents: 0, donationUrl: "https://www.zeffy.com/en-US/donation-form/b" },
      "now",
    );
    expect(changed.zeffyCampaignId).toBeNull();
    expect(changed.zeffyRaisedCents).toBe(0);
  });

  it("is on the catalog and saved by staff through the provider", async () => {
    const provider = createMockDataProvider();
    const before = await provider.getWishlistCatalog();
    expect(before.fundraising.raisedCents).toBe(0);
    expect(before.fundraising.goalCents).toBeGreaterThan(0);
    await provider.adminSaveWishlistFundraising({
      goalCents: 2_000_000,
      offlineCents: 15_000,
      donationUrl: "https://www.zeffy.com/en-US/donation-form/the-box-equipment",
    });
    const after = await provider.getWishlistCatalog();
    expect(after.fundraising.goalCents).toBe(2_000_000);
    expect(after.fundraising.raisedCents).toBe(15_000);
    expect(after.fundraising.donateUrl).toBe(
      "https://www.zeffy.com/en-US/donation-form/the-box-equipment",
    );
  });
});

describe("wishlist donation sync", () => {
  it("finds the form's campaign and saves what it raised", async () => {
    let saved: unknown = null;
    const result = await syncWishlistDonationsWith(
      {
        load: async () => ({
          fundraising: {
            ...DEFAULT_WISHLIST_FUNDRAISING,
            donationUrl: "https://www.zeffy.com/en-US/donation-form/the-box",
          },
          fallbackUrl: null,
        }),
        save: async (next) => {
          saved = next;
        },
        listCampaigns: async () => [
          { id: "c9", url: "https://www.zeffy.com/en-US/donation-form/the-box" },
        ],
        listPayments: async (id) =>
          id === "c9"
            ? [
                { id: "p1", amount: 5_000, status: "succeeded" },
                { id: "p2", amount: 2_000, status: "succeeded" },
              ]
            : [],
      },
      new Date("2026-12-13T22:00:00Z"),
    );
    expect(result).toEqual({ status: "counted", campaignId: "c9", raisedCents: 7_000 });
    expect(saved).toMatchObject({
      zeffyCampaignId: "c9",
      zeffyRaisedCents: 7_000,
      zeffyCheckedAt: "2026-12-13T22:00:00.000Z",
    });
  });

  it("skips quietly when no form is set or Zeffy has no such form", async () => {
    const deps = {
      save: async () => {
        throw new Error("should not save");
      },
      listCampaigns: async () => [],
      listPayments: async () => [],
    };
    await expect(
      syncWishlistDonationsWith({
        ...deps,
        load: async () => ({
          fundraising: { ...DEFAULT_WISHLIST_FUNDRAISING, donationUrl: "" },
          fallbackUrl: null,
        }),
      }),
    ).resolves.toEqual({ status: "skipped", reason: "no_form" });
    await expect(
      syncWishlistDonationsWith({
        ...deps,
        load: async () => ({
          fundraising: { ...DEFAULT_WISHLIST_FUNDRAISING, donationUrl: "" },
          fallbackUrl: "https://www.zeffy.com/en-US/donation-form/missing",
        }),
      }),
    ).resolves.toEqual({ status: "skipped", reason: "form_not_found" });
  });
});

describe("wishlist Zeffy form from its edit link", () => {
  const FORM_ID = "f2541d1a-9723-472f-bc7e-b01a68a65475";

  it("reads the form id and never sends donors to the edit page", () => {
    expect(zeffyFormIdFromUrl(WISHLIST_ZEFFY_FORM_URL)).toBe(FORM_ID);
    expect(isZeffyDashboardUrl(WISHLIST_ZEFFY_FORM_URL)).toBe(true);
    expect(isZeffyDashboardUrl("https://www.zeffy.com/en-US/donation-form/the-box")).toBe(false);
    const view = fundraisingView(DEFAULT_WISHLIST_FUNDRAISING, items);
    expect(view.donateUrl).toBeNull();
  });

  it("finds the campaign by id and uses its public page for the button", async () => {
    let saved: unknown = null;
    const result = await syncWishlistDonationsWith(
      {
        load: async () => ({ fundraising: DEFAULT_WISHLIST_FUNDRAISING, fallbackUrl: null }),
        save: async (next) => {
          saved = next;
        },
        listCampaigns: async () => [
          { id: "other", url: "https://www.zeffy.com/en-US/donation-form/snacks" },
          { id: FORM_ID, url: "https://www.zeffy.com/en-US/donation-form/equipment" },
        ],
        listPayments: async (id) =>
          id === FORM_ID ? [{ id: "p1", amount: 2_500, status: "succeeded" }] : [],
      },
      new Date("2026-12-13T23:00:00Z"),
    );
    expect(result).toEqual({ status: "counted", campaignId: FORM_ID, raisedCents: 2_500 });
    expect(saved).toMatchObject({
      zeffyCampaignId: FORM_ID,
      zeffyPublicUrl: "https://www.zeffy.com/en-US/donation-form/equipment",
    });
    const view = fundraisingView(normalizeWishlistFundraising(saved), items);
    expect(view.donateUrl).toBe("https://www.zeffy.com/en-US/donation-form/equipment");
    expect(view.zeffyConnected).toBe(true);
  });

  it("keeps the wishlist form when the saved record predates it", () => {
    expect(normalizeWishlistFundraising({}).donationUrl).toBe(WISHLIST_ZEFFY_FORM_URL);
    expect(normalizeWishlistFundraising({ donationUrl: "" }).donationUrl).toBe("");
  });
});

describe("where the money goes", () => {
  it("starts with the artist memberships and counts them in the goal", () => {
    const view = fundraisingView(DEFAULT_WISHLIST_FUNDRAISING, items);
    expect(view.uses.map((u) => [u.qty, u.totalCents])).toEqual([
      [5, 360_000],
      [10, 240_000],
    ]);
    expect(view.equipmentCents).toBe(25_000);
    expect(view.goalCents).toBe(25_000 + 360_000 + 240_000);
    // Items already bought drop out of the equipment line, as on the list.
    const bought = fundraisingView(DEFAULT_WISHLIST_FUNDRAISING, [
      ...items,
      { tier: "core" as const, priceCents: 9_999, qty: 1, status: "fulfilled" as const },
    ]);
    expect(bought.equipmentCents).toBe(25_000);
  });

  it("checks each line staff save and keeps the list when none is sent", () => {
    const now = "2026-12-13T22:40:00Z";
    const kept = applyFundraisingInput(
      DEFAULT_WISHLIST_FUNDRAISING,
      { goalCents: 0, offlineCents: 0, donationUrl: "" },
      now,
    );
    expect(kept.uses).toHaveLength(2);
    const changed = applyFundraisingInput(
      DEFAULT_WISHLIST_FUNDRAISING,
      {
        goalCents: 0,
        offlineCents: 0,
        donationUrl: "",
        uses: [{ title: "Youth class seats", detail: "", qty: 8, unitCents: 7_500 }],
      },
      now,
    );
    expect(changed.uses).toEqual([
      { id: "use-1", title: "Youth class seats", detail: "", qty: 8, unitCents: 7_500 },
    ]);
    expect(() =>
      applyFundraisingInput(
        DEFAULT_WISHLIST_FUNDRAISING,
        { goalCents: 0, offlineCents: 0, donationUrl: "", uses: [{ title: "", detail: "", qty: 1, unitCents: 1 }] },
        now,
      ),
    ).toThrow(/needs a name/);
    expect(normalizeWishlistFundraising({ uses: [] }).uses).toEqual([]);
  });
});
