import { readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import {
  FIRST_CALENDAR_NOTICES,
  checkedCalendarNotice,
  nextNoticeDate,
  noticeDates,
  noticeDayLabel,
  noticeOccurrences,
  noticeTimeLabel,
  repeatLabel,
  shopDay,
  shopInstant,
  type CalendarNotice,
} from "./calendar-notices";

const notice = (over: Partial<CalendarNotice> = {}): CalendarNotice => ({
  id: "notice-1",
  title: "Board meeting",
  date: "2027-01-13",
  startTime: "18:00",
  endTime: "20:00",
  note: "",
  closed: false,
  repeat: "none",
  until: null,
  published: true,
  createdAt: "2026-12-23T12:00:00-08:00",
  updatedAt: "2026-12-23T12:00:00-08:00",
  ...over,
});

describe("the dates a notice falls on", () => {
  it("is one date when it does not repeat, inside the range asked for", () => {
    expect(noticeDates(notice(), "2027-01-01", "2027-12-31")).toEqual(["2027-01-13"]);
    expect(noticeDates(notice(), "2027-01-14", "2027-12-31")).toEqual([]);
    expect(noticeDates(notice(), "2026-01-01", "2027-01-12")).toEqual([]);
  });

  it("keeps the 2nd Wednesday of every month", () => {
    expect(
      noticeDates(notice({ repeat: "monthly" }), "2027-01-01", "2027-06-30"),
    ).toEqual([
      "2027-01-13",
      "2027-02-10",
      "2027-03-10",
      "2027-04-14",
      "2027-05-12",
      "2027-06-09",
    ]);
  });

  it("starts partway through when the range does", () => {
    expect(
      noticeDates(notice({ repeat: "monthly" }), "2027-12-01", "2028-02-28"),
    ).toEqual(["2027-12-08", "2028-01-12", "2028-02-09"]);
  });

  it("skips a month that has no fifth one", () => {
    // Saturday Jan 30, 2027 is a fifth Saturday; February and March have four.
    expect(
      noticeDates(notice({ date: "2027-01-30", repeat: "monthly" }), "2027-01-01", "2027-06-30"),
    ).toEqual(["2027-01-30", "2027-05-29"]);
  });

  it("repeats every week across a clock change", () => {
    expect(
      noticeDates(notice({ date: "2027-03-07", repeat: "weekly" }), "2027-03-01", "2027-03-28"),
    ).toEqual(["2027-03-07", "2027-03-14", "2027-03-21", "2027-03-28"]);
  });

  it("stops after the last day staff set, which counts", () => {
    expect(
      noticeDates(
        notice({ repeat: "monthly", until: "2027-03-10" }),
        "2027-01-01",
        "2027-12-31",
      ),
    ).toEqual(["2027-01-13", "2027-02-10", "2027-03-10"]);
  });
});

describe("what the calendar draws", () => {
  it("gives each date its own id, using only characters the calendar accepts", () => {
    const rows = noticeOccurrences(
      [notice({ repeat: "monthly" })],
      "2027-01-01",
      "2027-02-28",
    );
    expect(rows.map((r) => r.id)).toEqual([
      "notice-1_2027-01-13",
      "notice-1_2027-02-10",
    ]);
    for (const row of rows) expect(row.id).toMatch(/^[a-zA-Z0-9_-]+$/);
  });

  it("puts the hours on shop time, winter and summer", () => {
    expect(shopInstant("2027-01-13", "18:00")).toBe("2027-01-14T02:00:00.000Z");
    expect(shopInstant("2027-07-14", "18:00")).toBe("2027-07-15T01:00:00.000Z");
    // The morning the clocks go forward.
    expect(shopInstant("2027-03-14", "10:00")).toBe("2027-03-14T17:00:00.000Z");
  });

  it("tells the shop's day without the page's Intl.DateTimeFormat", () => {
    // The calendar's Temporal polyfill replaces it, and on top of the fake
    // clock the browser tests use, the replacement has no working methods.
    const real = Intl.DateTimeFormat;
    Intl.DateTimeFormat = class {} as unknown as typeof Intl.DateTimeFormat;
    try {
      expect(shopDay(Date.parse("2027-01-14T07:59:00Z"))).toBe("2027-01-13");
      expect(shopDay(Date.parse("2027-01-14T08:00:00Z"))).toBe("2027-01-14");
      expect(noticeDayLabel("2027-01-13")).toBe("Wednesday, Jan 13, 2027");
    } finally {
      Intl.DateTimeFormat = real;
    }
  });

  it("lasts until the end of the day when no time is given", () => {
    const [row] = noticeOccurrences(
      [notice({ startTime: null, endTime: null })],
      "2027-01-01",
      "2027-01-31",
    );
    expect(row!.startsAt).toBe("2027-01-13T08:00:00.000Z");
    expect(row!.endsAt).toBe("2027-01-14T08:00:00.000Z");
    expect(row!.allDay).toBe(true);
  });

  it("lists every notice in date order", () => {
    expect(
      noticeOccurrences(FIRST_CALENDAR_NOTICES, "2027-01-01", "2027-01-31").map((r) => r.date),
    ).toEqual(["2027-01-09", "2027-01-12", "2027-01-13", "2027-01-15"]);
  });

  it("says the hours in words", () => {
    expect(noticeTimeLabel(notice())).toBe("6:00 – 8:00 PM");
    expect(noticeTimeLabel(notice({ startTime: "10:00", endTime: "16:00" }))).toBe(
      "10:00 AM – 4:00 PM",
    );
    expect(noticeTimeLabel(notice({ endTime: null }))).toBe("6:00 PM");
    expect(noticeTimeLabel(notice({ startTime: null, endTime: null }))).toBe("All day");
  });

  it("says how it repeats in words", () => {
    expect(repeatLabel("2027-01-13", "monthly")).toBe("2nd Wednesday of every month");
    expect(repeatLabel("2027-01-13", "weekly")).toBe("Every Wednesday");
    expect(repeatLabel("2027-01-13", "none")).toBe("Does not repeat");
  });

  it("knows the next date, and that a finished notice has none", () => {
    expect(nextNoticeDate(notice({ repeat: "monthly" }), "2027-01-14")).toBe("2027-02-10");
    expect(nextNoticeDate(notice(), "2027-01-13")).toBe("2027-01-13");
    expect(nextNoticeDate(notice(), "2027-01-14")).toBeNull();
  });
});

describe("what staff type", () => {
  const input = {
    title: "  Board meeting ",
    date: "2027-01-13",
    startTime: "18:00",
    endTime: "20:00",
    note: " In the main room. ",
    closed: false,
    repeat: "monthly" as const,
    until: "",
  };

  it("is trimmed, and a blank box means none", () => {
    expect(checkedCalendarNotice(input)).toEqual({
      title: "Board meeting",
      date: "2027-01-13",
      startTime: "18:00",
      endTime: "20:00",
      note: "In the main room.",
      closed: false,
      repeat: "monthly",
      until: null,
      skip: [],
    });
    const allDay = checkedCalendarNotice({ ...input, startTime: "", endTime: "" });
    expect([allDay.startTime, allDay.endTime]).toEqual([null, null]);
  });

  it("drops an end date left behind on a notice that no longer repeats", () => {
    expect(
      checkedCalendarNotice({ ...input, repeat: "none", until: "2027-06-01" }).until,
    ).toBeNull();
  });

  it("is refused, in words staff can act on, when it makes no sense", () => {
    expect(() => checkedCalendarNotice({ ...input, title: " " })).toThrow(/title/i);
    expect(() => checkedCalendarNotice({ ...input, date: "2027-02-30" })).toThrow(/date/i);
    expect(() => checkedCalendarNotice({ ...input, date: "" })).toThrow(/date/i);
    expect(() => checkedCalendarNotice({ ...input, startTime: "25:00" })).toThrow(/start time/i);
    expect(() => checkedCalendarNotice({ ...input, startTime: "" })).toThrow(/start time/i);
    expect(() => checkedCalendarNotice({ ...input, endTime: "17:00" })).toThrow(/after/i);
    expect(() => checkedCalendarNotice({ ...input, until: "2027-01-01" })).toThrow(/after/i);
    expect(() =>
      checkedCalendarNotice({ ...input, repeat: "daily" as unknown as "weekly" }),
    ).toThrow(/repeat/i);
  });
});

describe("the first notices", () => {
  it("are what migration 0027 adds to the live site", () => {
    const db = new DatabaseSync(":memory:");
    for (const file of ["0019_site_records.sql", "0027_calendar_notices.sql"]) {
      db.exec(readFileSync(path.join(process.cwd(), "migrations", file), "utf8"));
    }
    const rows = db
      .prepare(`SELECT "id", "data" FROM "SiteRecord" WHERE "collection" = 'calendarNotices' ORDER BY "id"`)
      .all() as { id: string; data: string }[];
    const byId = [...FIRST_CALENDAR_NOTICES].sort((a, b) => a.id.localeCompare(b.id));
    expect(rows.map((r) => r.id)).toEqual(byId.map((n) => `calendarNotices:${n.id}`));
    expect(rows.map((r) => JSON.parse(r.data))).toEqual(byId);
    db.close();
  });

  it("close the space on the Saturday only", () => {
    expect(FIRST_CALENDAR_NOTICES.filter((n) => n.closed).map((n) => n.date)).toEqual([
      "2027-01-09",
    ]);
  });

  it("never use the old name", () => {
    expect(JSON.stringify(FIRST_CALENDAR_NOTICES)).not.toMatch(/the box/i);
  });
});
