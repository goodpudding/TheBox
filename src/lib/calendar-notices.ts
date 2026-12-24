import { MESSAGE_MAX, NAME_MAX, optionalText, requiredText } from "@/lib/data/input-limits";
import { timeLabel } from "@/lib/opening-hours";

/**
 * Things going on in the space that nobody signs up for: a board meeting, a
 * day closed for setup. They show on the Events calendar beside the classes,
 * without seats, a price or a Register button.
 *
 * Staff keep them under Admin → Notices. Each is one SiteRecord row
 * (collection `calendarNotices`). Dates and times are kept as written on a
 * wall calendar at the shop ("2027-01-13", "18:00"), so a clock change never
 * moves one. A repeating notice is one row; its dates are worked out here.
 */
export type NoticeRepeat = "none" | "weekly" | "monthly";

export interface CalendarNotice {
  id: string;
  title: string;
  /** The day it happens, or the first day when it repeats. */
  date: string;
  /** Null when no time is given: the notice covers the day. */
  startTime: string | null;
  endTime: string | null;
  note: string;
  /** The space is closed to members and the public while this is on. */
  closed: boolean;
  /** monthly means the same weekday of the month as `date`: "2nd Wednesday". */
  repeat: NoticeRepeat;
  /** The last day a repeating notice can fall on. Null for no end. */
  until: string | null;
  /** Dates of a repeating notice that are off this time. Missing on older rows. */
  skip?: string[];
  published: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CalendarNoticeInput {
  id?: string;
  title: string;
  date: string;
  startTime?: string | null;
  endTime?: string | null;
  note?: string;
  closed?: boolean;
  repeat?: NoticeRepeat;
  until?: string | null;
  skip?: string[];
  published?: boolean;
}

/** One date of a notice, as the calendar draws it. */
export interface NoticeOccurrence {
  /** Letters, digits, - and _ only: the calendar refuses anything else. */
  id: string;
  date: string;
  allDay: boolean;
  startsAt: string;
  endsAt: string;
  notice: CalendarNotice;
}

const TIME_ZONE = "America/Los_Angeles";
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;
const ORDINALS = ["1st", "2nd", "3rd", "4th", "5th"] as const;

/** Midnight UTC of a day, only ever used to count days. */
const dayMs = (day: string) => Date.parse(`${day}T00:00:00Z`);
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const weekdayOf = (day: string) => new Date(dayMs(day)).getUTCDay();
/** 0 for the first one in its month, 1 for the second, up to 4. */
const weekOfMonth = (day: string) => Math.floor((Number(day.slice(8, 10)) - 1) / 7);

export function addDays(day: string, count: number): string {
  return dayOf(dayMs(day) + count * DAY_MS);
}

type NoticeDates = Pick<CalendarNotice, "date" | "repeat" | "until" | "skip">;

/** Every date the notice falls on from `from` to `to`, both included. */
export function noticeDates(
  notice: NoticeDates,
  from: string,
  to: string,
): string[] {
  if (notice.repeat === "none") {
    return notice.date >= from && notice.date <= to ? [notice.date] : [];
  }
  const last = notice.until && notice.until < to ? notice.until : to;
  const weekday = weekdayOf(notice.date);
  const week = weekOfMonth(notice.date);
  const first = from > notice.date ? from : notice.date;
  const dates: string[] = [];
  let day = addDays(first, (weekday - weekdayOf(first) + 7) % 7);
  while (day <= last) {
    if (notice.repeat === "weekly" || weekOfMonth(day) === week) dates.push(day);
    day = addDays(day, 7);
  }
  return notice.skip?.length ? dates.filter((d) => !notice.skip!.includes(d)) : dates;
}

/** The next `count` dates a repeating notice would fall on, skipped ones too. */
export function comingDates(
  notice: Pick<CalendarNotice, "date" | "repeat" | "until">,
  from: string,
  count: number,
): string[] {
  const start = from > notice.date ? from : notice.date;
  const { date, repeat, until } = notice;
  return noticeDates({ date, repeat, until }, start, addDays(start, 400)).slice(0, count);
}

/** The first date on or after `from`, or null when the notice is over. */
export function nextNoticeDate(
  notice: NoticeDates,
  from: string,
): string | null {
  // A fifth weekday can be months away, never more than a few.
  const start = from > notice.date ? from : notice.date;
  return noticeDates(notice, from, addDays(start, 200))[0] ?? null;
}

/** Minutes the shop's clock is ahead of UTC at a moment. Negative in Burien. */
function zoneOffsetMinutes(at: number): number {
  // "01/13/2027, 18:00". Not Intl.DateTimeFormat, which the calendar's
  // Temporal polyfill replaces.
  const clock = new Date(at).toLocaleString("en-US", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const [month, day, year, hour, minute] = clock.split(/\D+/).map(Number) as [
    number,
    number,
    number,
    number,
    number,
  ];
  return Math.round((Date.UTC(year, month - 1, day, hour, minute) - at) / 60_000);
}

/** The moment the shop's clock reads this day and time, as ISO. */
export function shopInstant(day: string, time: string): string {
  const wall = Date.parse(`${day}T${time}:00Z`);
  // Twice, because the first guess can sit on the other side of a clock change.
  const guess = wall - zoneOffsetMinutes(wall) * 60_000;
  return new Date(wall - zoneOffsetMinutes(guess) * 60_000).toISOString();
}

/** Today at the shop, "2027-01-13". */
export function shopDay(now: number): string {
  return new Date(now + zoneOffsetMinutes(now) * 60_000).toISOString().slice(0, 10);
}

/** Every date of every notice from `from` to `to`, soonest first. */
export function noticeOccurrences(
  notices: readonly CalendarNotice[],
  from: string,
  to: string,
): NoticeOccurrence[] {
  return notices
    .flatMap((notice) =>
      noticeDates(notice, from, to).map((date) => {
        const startsAt = shopInstant(date, notice.startTime ?? "00:00");
        const endsAt = !notice.startTime
          ? shopInstant(addDays(date, 1), "00:00")
          : notice.endTime
            ? shopInstant(date, notice.endTime)
            : new Date(Date.parse(startsAt) + 60 * 60_000).toISOString();
        return {
          id: `${notice.id}_${date}`,
          date,
          allDay: notice.startTime === null,
          startsAt,
          endsAt,
          notice,
        };
      }),
    )
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

const minutesOf = (time: string) =>
  Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** "6:00 – 8:00 PM", "6:00 PM", "All day". */
export function noticeTimeLabel(
  notice: Pick<CalendarNotice, "startTime" | "endTime">,
): string {
  if (!notice.startTime) return "All day";
  const start = timeLabel(minutesOf(notice.startTime));
  if (!notice.endTime) return start;
  const end = timeLabel(minutesOf(notice.endTime));
  const sameHalf = start.slice(-2) === end.slice(-2);
  return `${sameHalf ? start.slice(0, -3) : start} – ${end}`;
}

/** "Wednesday, Jan 13, 2027", the same wherever the reader is. */
export function noticeDayLabel(day: string): string {
  return new Date(dayMs(day)).toLocaleDateString("en-US", {
    timeZone: "UTC",
    weekday: "long",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** "2nd Wednesday of every month", "Every Wednesday", "Does not repeat". */
export function repeatLabel(date: string, repeat: NoticeRepeat): string {
  if (repeat === "none") return "Does not repeat";
  const weekday = WEEKDAYS[weekdayOf(date)];
  if (repeat === "weekly") return `Every ${weekday}`;
  return `${ORDINALS[weekOfMonth(date)]} ${weekday} of every month`;
}

/** A real day written as "2027-01-13". */
export function isCalendarDay(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(dayMs(value)) &&
    dayOf(dayMs(value)) === value
  );
}

function optionalTime(value: unknown, label: string): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    throw new Error(`Enter the ${label} as hours and minutes, or leave it blank.`);
  }
  return value;
}

/** What staff sent, checked. Throws a sentence staff can act on. */
export function checkedCalendarNotice(
  input: CalendarNoticeInput,
): Omit<CalendarNotice, "id" | "published" | "createdAt" | "updatedAt"> {
  const title = requiredText(input.title, "Title", NAME_MAX);
  if (!isCalendarDay(input.date)) throw new Error("Choose a date.");
  const startTime = optionalTime(input.startTime, "start time");
  const endTime = optionalTime(input.endTime, "end time");
  if (endTime && !startTime) {
    throw new Error("Add a start time, or leave both times blank for the whole day.");
  }
  if (startTime && endTime && endTime <= startTime) {
    throw new Error("Set the end time after the start time.");
  }
  const repeat = input.repeat ?? "none";
  if (repeat !== "none" && repeat !== "weekly" && repeat !== "monthly") {
    throw new Error("Choose how it repeats.");
  }
  let until: string | null = null;
  if (repeat !== "none" && input.until) {
    if (!isCalendarDay(input.until)) throw new Error("Choose a last date, or leave it blank.");
    if (input.until < input.date) throw new Error("Set the last date after the first one.");
    until = input.until;
  }
  const skip = [...new Set(input.skip ?? [])].sort();
  if (!skip.every(isCalendarDay)) throw new Error("Choose the dates to skip again.");
  return {
    title,
    date: input.date,
    startTime,
    endTime,
    note: optionalText(input.note, "Note", MESSAGE_MAX) ?? "",
    closed: input.closed ?? false,
    repeat,
    until,
    // Dates of an old schedule mean nothing once the day or the repeat changes.
    skip: skip.filter(
      (day) => noticeDates({ date: input.date, repeat, until }, day, day).length > 0 && repeat !== "none",
    ),
  };
}

const stamps = {
  createdAt: "2026-12-23T12:00:00-08:00",
  updatedAt: "2026-12-23T12:00:00-08:00",
};

/**
 * What the calendar starts with. Migration 0027 puts the same rows in the
 * live database, once; a unit test keeps the two in step. After that, staff
 * change them under Admin → Notices.
 */
export const FIRST_CALENDAR_NOTICES: readonly CalendarNotice[] = [
  {
    id: "notice-sale-prep-sat",
    title: "Clearance sale prep",
    date: "2027-01-09",
    startTime: "10:00",
    endTime: "16:00",
    note: "The makerspace is closed to members and the public all day while volunteers get it ready for the clearance sale.",
    closed: true,
    repeat: "none",
    until: null,
    published: true,
    ...stamps,
  },
  {
    id: "notice-sale-prep-tue",
    title: "Clearance sale prep",
    date: "2027-01-12",
    startTime: "17:00",
    endTime: "19:30",
    note: "Volunteers are getting the space ready for the clearance sale.",
    closed: false,
    repeat: "none",
    until: null,
    published: true,
    ...stamps,
  },
  {
    id: "notice-sale-prep-fri",
    title: "Clearance sale prep",
    date: "2027-01-15",
    startTime: "17:00",
    endTime: "19:30",
    note: "Volunteers are getting the space ready for the clearance sale.",
    closed: false,
    repeat: "none",
    until: null,
    published: true,
    ...stamps,
  },
  {
    id: "notice-board-meeting",
    title: "Board meeting",
    date: "2027-01-13",
    startTime: "18:00",
    endTime: "20:00",
    note: "The board is meeting in the space. It usually ends between 7:30 and 8:00 PM.",
    closed: false,
    repeat: "monthly",
    until: null,
    published: true,
    ...stamps,
  },
];
