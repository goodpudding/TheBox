import { readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { FIRST_CALENDAR_NOTICES } from "./calendar-notices";
import type { ClassSessionView } from "./data";
import {
  checkedHomePromotion,
  FIRST_HOME_PROMOTIONS,
  HOME_PROMOTIONS_SHOWN,
  isPublicPromotion,
  promotionState,
  showingPromotions,
  type HomePromotion,
} from "./home-promotions";

const NOW = Date.parse("2026-12-24T12:00:00-08:00");
const [teaLights, neon, valentines] = FIRST_HOME_PROMOTIONS as [
  HomePromotion,
  HomePromotion,
  HomePromotion,
];

function session(slug: string, startsAt: string, endsAt: string, more = {}): ClassSessionView {
  return {
    id: `${slug}-${startsAt}`,
    title: slug,
    zeffyUrl: `https://www.zeffy.com/ticketing/${slug}`,
    startsAt: new Date(startsAt).toISOString(),
    endsAt: new Date(endsAt).toISOString(),
    cancelledAt: null,
    salesClosed: false,
    spotsRemaining: 6,
    waitlistCount: 0,
    priceText: "$25, members $20",
    ...more,
  } as unknown as ClassSessionView;
}

const tea = session(
  "tea-light-holders-with-wendy",
  "2026-12-27T14:00:00-08:00",
  "2026-12-27T16:00:00-08:00",
);
const neonDates = [
  ["2027-01-22T18:00:00-08:00", "2027-01-22T21:00:00-08:00"],
  ["2027-01-23T11:00:00-08:00", "2027-01-23T14:00:00-08:00"],
  ["2027-01-23T14:30:00-08:00", "2027-01-23T17:30:00-08:00"],
].map(([a, b]) => session("dog-and-cat-neon-sign", a!, b!));

describe("a promotion that points at a class", () => {
  it("takes its date, price, places and link from the class", () => {
    const state = promotionState(teaLights, [tea], [], NOW);
    expect(state.showing).toBe(true);
    expect(state.links).toEqual([
      {
        key: tea.zeffyUrl,
        title: tea.title,
        when: "Sun, Dec 27 · 2:00 – 4:00 PM",
        price: "$25, members $20",
        seats: "6 spots left",
        href: tea.zeffyUrl,
      },
    ]);
    expect(state.dateTile).toEqual({ month: "Dec", days: "27" });
  });

  it("covers every date, and says each day once", () => {
    const state = promotionState(neon, neonDates, [], NOW);
    expect(state.links[0]!.when).toBe("Fri Jan 22 and Sat Jan 23");
    expect(state.dateTile).toEqual({ month: "Jan", days: "22–23" });
  });

  it("gives each of several classes its own button", () => {
    const glass = session(
      "valentines-stained-glass-hearts-for-couples",
      "2027-02-12T18:00:00-08:00",
      "2027-02-12T21:00:00-08:00",
    );
    const hearts = session(
      "valentines-neon-heart-signs-for-couples",
      "2027-02-13T14:30:00-08:00",
      "2027-02-13T17:30:00-08:00",
    );
    expect(promotionState(valentines, [hearts, glass], [], NOW).links.map((l) => l.href)).toEqual([
      glass.zeffyUrl,
      hearts.zeffyUrl,
    ]);
    // One of the two is called off: the other stays.
    expect(promotionState(valentines, [hearts], [], NOW).links).toHaveLength(1);
  });

  it("comes down when the class is over, cancelled, closed, full or gone", () => {
    const up = (c: ClassSessionView[], at = NOW) => promotionState(teaLights, c, [], at).showing;
    expect(up([tea])).toBe(true);
    expect(up([tea], Date.parse("2026-12-27T14:00:00-08:00"))).toBe(false);
    expect(up([{ ...tea, cancelledAt: "2026-12-24T00:00:00Z" }])).toBe(false);
    expect(up([{ ...tea, salesClosed: true }])).toBe(false);
    expect(up([{ ...tea, spotsRemaining: 0 }])).toBe(false);
    expect(up([{ ...tea, spotsRemaining: null }])).toBe(true);
    expect(up([])).toBe(false);
  });
});

describe("a promotion that points elsewhere", () => {
  const page: HomePromotion = {
    ...teaLights,
    id: "promo-sale",
    title: "Clearance sale",
    target: "page",
    classKeys: [],
    href: "/sale",
  };

  it("opens the page", () => {
    const state = promotionState(page, [], [], NOW);
    expect(state.links[0]!.href).toBe("/sale");
    expect(state.dateTile).toBeNull();
  });

  it("follows a calendar event and leaves when it is over", () => {
    const event: HomePromotion = {
      ...page,
      target: "event",
      noticeId: "notice-sale-prep-sat",
      href: "",
    };
    const state = promotionState(event, [], FIRST_CALENDAR_NOTICES, NOW);
    expect(state.links[0]).toMatchObject({
      when: "Sat, Jan 9 · 10:00 AM – 4:00 PM",
      href: "/events",
    });
    const after = Date.parse("2027-01-09T16:00:00-08:00");
    expect(promotionState(event, [], FIRST_CALENDAR_NOTICES, after).showing).toBe(false);
    expect(promotionState(event, [], [], NOW).showing).toBe(false);
  });

  it("goes up on its first day and down after its last, on the shop's clock", () => {
    const dated = { ...page, startsOn: "2027-02-01", endsOn: "2027-02-14" };
    const up = (at: string) => promotionState(dated, [], [], Date.parse(at)).showing;
    expect(up("2027-01-31T23:59:00-08:00")).toBe(false);
    expect(up("2027-02-01T00:00:00-08:00")).toBe(true);
    expect(up("2027-02-14T23:59:00-08:00")).toBe(true);
    expect(up("2027-02-15T00:00:00-08:00")).toBe(false);
    expect(isPublicPromotion(dated, "2027-01-31")).toBe(false);
    expect(isPublicPromotion(dated, "2027-02-14")).toBe(true);
    expect(isPublicPromotion({ ...dated, published: false }, "2027-02-14")).toBe(false);
  });

  it("shows only the first few that are up, in order", () => {
    const many = Array.from({ length: 7 }, (_, i) => ({
      ...page,
      id: `p${i}`,
      sortOrder: 70 - i * 10,
      published: i !== 6,
    }));
    const ids = showingPromotions(many, [], [], NOW).map((row) => row.promotion.id);
    expect(ids).toEqual(["p5", "p4", "p3", "p2"]);
    expect(ids).toHaveLength(HOME_PROMOTIONS_SHOWN);
  });
});

describe("what staff send", () => {
  const input = { title: "Sale", target: "page" as const, href: "/sale" };

  it("is checked", () => {
    expect(checkedHomePromotion(input)).toMatchObject({ href: "/sale", startsOn: null });
    expect(() => checkedHomePromotion({ ...input, title: " " })).toThrow(/title/i);
    expect(() => checkedHomePromotion({ ...input, href: "" })).toThrow(/link/i);
    for (const href of ["javascript:alert(1)", "//evil.example", "/\\evil.example", "http://x.example"]) {
      expect(() => checkedHomePromotion({ ...input, href })).toThrow(/link/i);
    }
    expect(() => checkedHomePromotion({ ...input, target: "class" })).toThrow(/class/i);
    expect(() => checkedHomePromotion({ ...input, target: "event" })).toThrow(/event/i);
    expect(() =>
      checkedHomePromotion({ ...input, startsOn: "2027-02-14", endsOn: "2027-02-01" }),
    ).toThrow(/after/i);
    expect(() => checkedHomePromotion({ ...input, endsOn: "2027-02-31" })).toThrow(/last day/i);
  });
});

describe("the first promotions", () => {
  it("are what migration 0028 adds to the live site", () => {
    const db = new DatabaseSync(":memory:");
    for (const file of ["0019_site_records.sql", "0028_home_promotions.sql"]) {
      db.exec(readFileSync(path.join(process.cwd(), "migrations", file), "utf8"));
    }
    const rows = db
      .prepare(`SELECT "id", "data" FROM "SiteRecord" WHERE "collection" = 'homePromotions' ORDER BY "id"`)
      .all() as { id: string; data: string }[];
    const byId = [...FIRST_HOME_PROMOTIONS].sort((a, b) => a.id.localeCompare(b.id));
    expect(rows.map((r) => r.id)).toEqual(byId.map((p) => `homePromotions:${p.id}`));
    expect(rows.map((r) => JSON.parse(r.data))).toEqual(byId);
    db.close();
  });

  it("use pictures that are in the site", () => {
    for (const { imageSrc } of FIRST_HOME_PROMOTIONS) {
      if (imageSrc) readFileSync(path.join(process.cwd(), "public", imageSrc));
    }
  });
});
