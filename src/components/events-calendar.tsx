"use client";

import "temporal-polyfill/global";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  createViewDay,
  createViewList,
  createViewMonthAgenda,
  createViewMonthGrid,
  createViewWeek,
  type CalendarEvent,
} from "@schedule-x/calendar";
import { createEventModalPlugin } from "@schedule-x/event-modal";
import { ScheduleXCalendar, useNextCalendarApp } from "@schedule-x/react";
import "@schedule-x/theme-default/dist/index.css";

import { useData } from "@/components/providers";
import { StatusPill } from "@/components/status-pill";
import {
  addDays,
  noticeDayLabel,
  noticeOccurrences,
  noticeTimeLabel,
  shopDay,
  type CalendarNotice,
  type NoticeOccurrence,
} from "@/lib/calendar-notices";
import { formatDateTime } from "@/lib/format";
import { isStillAhead, upcomingByStart } from "@/lib/time-window";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";
import type { ClassCategory, ClassSessionView } from "@/lib/data";

type LayoutMode = "calendar" | "list";
type Filter = ClassCategory | "notice" | "all";

/** How far ahead a repeating notice is drawn. */
const NOTICE_DAYS_AHEAD = 366;

const CATEGORIES: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "orientation", label: "Orientation" },
  { id: "workshop", label: "Workshops" },
  { id: "certification_checkoff", label: "Certification" },
  { id: "open_studio", label: "Open studio" },
  { id: "notice", label: "Notices" },
];

const CATEGORY_LABEL: Record<ClassCategory, string> = {
  orientation: "Orientation",
  certification_checkoff: "Certification",
  workshop: "Workshop",
  open_studio: "Open studio",
};

const CALENDARS = {
  orientation: {
    colorName: "orientation",
    label: "Orientation",
    lightColors: {
      main: "#cf9426",
      container: "#f5e6c8",
      onContainer: "#3a2408",
    },
  },
  workshop: {
    colorName: "workshop",
    label: "Workshop",
    lightColors: {
      main: "#cd7d3c",
      container: "#f3dfcf",
      onContainer: "#3a2408",
    },
  },
  certification_checkoff: {
    colorName: "certification_checkoff",
    label: "Certification",
    lightColors: {
      main: "#e37263",
      container: "#f8ddd9",
      onContainer: "#3a2408",
    },
  },
  open_studio: {
    colorName: "open_studio",
    label: "Open studio",
    lightColors: {
      main: "#3a2408",
      container: "#e8e0d8",
      onContainer: "#3a2408",
    },
  },
  // Not classes: grey, so they do not read as something to book.
  notice: {
    colorName: "notice",
    label: "Notice",
    lightColors: {
      main: "#645e5e",
      container: "#eeedeb",
      onContainer: "#3f3a3a",
    },
  },
  closed: {
    colorName: "closed",
    label: "Space closed",
    lightColors: {
      main: "#222222",
      container: "#4a4444",
      onContainer: "#ffffff",
    },
  },
} as const;

const TIMEZONE = "America/Los_Angeles";

function toZoned(iso: string) {
  return Temporal.Instant.from(new Date(iso).toISOString()).toZonedDateTimeISO(
    TIMEZONE,
  );
}

/** What the public sees about room in a class. Null when it is not known. */
function sessionSeatsLabel(session: ClassSessionView): string | null {
  if (session.salesClosed) return "Sign-ups closed";
  if (session.spotsRemaining === null) return null;
  if (session.spotsRemaining > 0) {
    return `${session.spotsRemaining} spot${session.spotsRemaining === 1 ? "" : "s"} left`;
  }
  if (session.waitlistCount > 0) {
    return `Full · ${session.waitlistCount} on waitlist`;
  }
  return "Full · join waitlist";
}

/** Where to buy a ticket, while there are tickets to buy. */
function registerUrl(session: ClassSessionView): string | null {
  return session.salesClosed ? null : (session.zeffyUrl ?? null);
}

function toCalendarEvent(session: ClassSessionView): CalendarEvent {
  const register = registerUrl(session);

  return {
    id: session.id,
    title: session.title,
    start: toZoned(session.startsAt),
    end: toZoned(session.endsAt),
    location: session.location,
    calendarId: session.category,
    description: [
      CATEGORY_LABEL[session.category],
      session.priceText,
      sessionSeatsLabel(session),
      session.instructor.displayName
        ? `Instructor: ${session.instructor.displayName}`
        : null,
      register
        ? `Register: ${register}`
        : session.salesClosed
          ? null
          : "Sign in on the portal to book",
    ]
      .filter(Boolean)
      .join("\n"),
    zeffyUrl: register,
    category: session.category,
  };
}

function noticeTitle(notice: CalendarNotice) {
  return notice.closed ? `Closed: ${notice.title}` : notice.title;
}

function noticeKind(notice: CalendarNotice) {
  return notice.closed ? "Space closed" : "Notice";
}

function toNoticeEvent(row: NoticeOccurrence): CalendarEvent {
  const day = Temporal.PlainDate.from(row.date);
  return {
    id: row.id,
    title: noticeTitle(row.notice),
    start: row.allDay ? day : toZoned(row.startsAt),
    end: row.allDay ? day : toZoned(row.endsAt),
    calendarId: row.notice.closed ? "closed" : "notice",
    // One sentence: the pop-up runs separate lines together.
    description: row.notice.note || "No sign-up needed.",
    _options: { additionalClasses: ["calendar-notice"] },
  };
}

export function EventsCalendar() {
  const { provider, currentUser, revision } = useData();
  const [classes, setClasses] = useState<ClassSessionView[] | null>(null);
  const [notices, setNotices] = useState<CalendarNotice[]>([]);
  const [category, setCategory] = useState<Filter>("all");
  const [layout, setLayout] = useState<LayoutMode>("calendar");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const now = useNow();
  const isStaff = currentUser?.role === "staff" || currentUser?.role === "admin";

  const eventModal = useMemo(() => createEventModalPlugin(), []);
  const monthGrid = useMemo(() => createViewMonthGrid(), []);

  const calendar = useNextCalendarApp(
    {
      views: [
        monthGrid,
        createViewMonthAgenda(),
        createViewWeek(),
        createViewDay(),
        createViewList(),
      ],
      defaultView: monthGrid.name,
      locale: "en-US",
      timezone: TIMEZONE,
      firstDayOfWeek: 7,
      dayBoundaries: { start: "09:00", end: "21:00" },
      weekOptions: { gridHeight: 720, gridStep: 60 },
      calendars: { ...CALENDARS },
      events: [],
      callbacks: {
        onEventClick(event) {
          setSelectedId(String(event.id));
        },
      },
    },
    [eventModal],
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      // Full published catalog so month navigation isn't empty
      const rows = await provider.listClasses();
      if (!cancelled) setClasses(rows);
    })();
    return () => {
      cancelled = true;
    };
  }, [provider, revision]);

  // On its own, so the classes still show if the notices cannot be read.
  useEffect(() => {
    let cancelled = false;
    provider
      .listCalendarNotices()
      .then((rows) => {
        if (!cancelled) setNotices(rows);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [provider, revision]);

  const today = now === null ? null : shopDay(now);
  const occurrences = useMemo(() => {
    if (!today || (category !== "all" && category !== "notice")) return [];
    const first = notices.reduce((min, n) => (n.date < min ? n.date : min), today);
    return noticeOccurrences(notices, first, addDays(today, NOTICE_DAYS_AHEAD));
  }, [notices, today, category]);

  const filtered = useMemo(() => {
    if (!classes) return [];
    if (category === "all") return classes;
    return classes.filter((c) => c.category === category);
  }, [classes, category]);

  const listRows = useMemo(
    () =>
      [
        ...upcomingByStart(filtered, now).map((session) => ({
          at: session.startsAt,
          session,
          occurrence: null,
        })),
        ...occurrences
          .filter((row) => isStillAhead(row.endsAt, now))
          .map((occurrence) => ({ at: occurrence.startsAt, session: null, occurrence })),
      ].sort((a, b) => a.at.localeCompare(b.at)),
    [filtered, occurrences, now],
  );

  useEffect(() => {
    if (!calendar) return;
    calendar.events.set([
      ...filtered.map(toCalendarEvent),
      ...occurrences.map(toNoticeEvent),
    ]);
  }, [calendar, filtered, occurrences]);

  const selected = classes?.find((c) => c.id === selectedId) ?? null;
  const selectedNotice = occurrences.find((row) => row.id === selectedId) ?? null;

  if (classes === null || !calendar) {
    return <p className="text-secondary">Loading calendar…</p>;
  }

  return (
    <div className="space-y-6">
      {isStaff ? (
        <p>
          <Link
            href="/admin/notices?new"
            className="font-display inline-flex h-11 items-center rounded-full bg-button px-5 text-sm font-semibold text-white hover:bg-button-hover"
          >
            Add an event
          </Link>
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategory(c.id)}
              className={cn(
                "font-display rounded-full px-4 py-2 text-sm font-medium transition-colors",
                category === c.id
                  ? "bg-primary/15 text-primary-text"
                  : "text-secondary hover:text-brown",
              )}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div
          role="group"
          aria-label="Calendar layout"
          className="inline-flex rounded-full border border-border bg-surface p-1"
        >
          {(
            [
              { id: "calendar", label: "Calendar" },
              { id: "list", label: "List" },
            ] as const
          ).map((option) => (
            <button
              key={option.id}
              type="button"
              aria-pressed={layout === option.id}
              onClick={() => setLayout(option.id)}
              className={cn(
                "font-display rounded-full px-4 py-1.5 text-sm font-semibold transition-colors",
                layout === option.id
                  ? "bg-button text-white"
                  : "text-secondary hover:text-brown",
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {layout === "calendar" ? (
        <>
          <div className="sx-calendar overflow-hidden rounded-2xl border border-border bg-surface">
            <ScheduleXCalendar calendarApp={calendar} />
          </div>

          {selectedNotice ? (
            <aside className="rounded-2xl border border-dashed border-secondary bg-surface px-5 py-5 sm:px-6">
              <p className="eyebrow">{noticeKind(selectedNotice.notice)}</p>
              <h3 className="mt-2 font-display text-2xl font-semibold text-brown">
                {selectedNotice.notice.title}
              </h3>
              <p className="mt-2 text-secondary">
                {noticeDayLabel(selectedNotice.date)} ·{" "}
                {noticeTimeLabel(selectedNotice.notice)}
              </p>
              {selectedNotice.notice.note ? (
                <p className="mt-3 whitespace-pre-line text-charcoal">
                  {selectedNotice.notice.note}
                </p>
              ) : null}
              <div className="mt-5 flex flex-wrap items-center gap-3">
                {isStaff ? (
                  <Link
                    href={`/admin/notices?edit=${selectedNotice.notice.id}`}
                    className="font-display inline-flex h-11 items-center rounded-full border border-border px-5 text-sm font-semibold text-brown"
                  >
                    Edit event
                  </Link>
                ) : null}
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  className="font-display text-sm text-secondary underline"
                >
                  Clear
                </button>
              </div>
            </aside>
          ) : selected ? (
            <aside className="rounded-2xl border border-border bg-surface px-5 py-5 sm:px-6">
              <p className="eyebrow">{CATEGORY_LABEL[selected.category]}</p>
              <h3 className="mt-2 font-display text-2xl font-semibold text-brown">
                {selected.title}
              </h3>
              <p className="mt-2 text-secondary">
                {[selected.location, selected.priceText, sessionSeatsLabel(selected)]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <div className="mt-5 flex flex-wrap gap-3">
                {registerUrl(selected) ? (
                  <a
                    href={registerUrl(selected)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-display inline-flex h-11 items-center rounded-full bg-button px-5 text-sm font-semibold text-white hover:bg-button-hover"
                  >
                    Register
                  </a>
                ) : null}
                {currentUser ? (
                  <Link
                    href={`/classes/${selected.id}`}
                    className="font-display inline-flex h-11 items-center rounded-full border border-border px-5 text-sm font-semibold text-brown"
                  >
                    Member details
                  </Link>
                ) : selected.salesClosed ? null : (
                  <Link
                    href="/login"
                    className="font-display inline-flex h-11 items-center rounded-full border border-border px-5 text-sm font-semibold text-brown"
                  >
                    Sign in to book
                  </Link>
                )}
                {isStaff ? (
                  <Link
                    href={`/admin/classes/${selected.id}`}
                    className="font-display inline-flex h-11 items-center rounded-full border border-border px-5 text-sm font-semibold text-brown"
                  >
                    Edit class
                  </Link>
                ) : null}
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  className="font-display text-sm text-secondary underline"
                >
                  Clear
                </button>
              </div>
            </aside>
          ) : (
            <p className="text-sm text-secondary">
              Click an event for details and registration. Use Month, Week, Day,
              or List in the calendar toolbar.
            </p>
          )}
        </>
      ) : listRows.length === 0 ? (
        <p className="text-secondary">
          No upcoming events
          {category !== "all"
            ? ` in ${CATEGORIES.find((c) => c.id === category)?.label ?? category}`
            : ""}
          .
        </p>
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {listRows.map(({ session, occurrence }) => occurrence ? (
            <li key={occurrence.id} className="py-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-display text-xl font-semibold text-brown">
                    {occurrence.notice.title}
                  </p>
                  <p className="mt-1 text-sm text-secondary">
                    {noticeDayLabel(occurrence.date)} · {noticeTimeLabel(occurrence.notice)}
                  </p>
                </div>
                <StatusPill tone={occurrence.notice.closed ? "danger" : "info"}>
                  {noticeKind(occurrence.notice)}
                </StatusPill>
              </div>
              {occurrence.notice.note ? (
                <p className="mt-3 whitespace-pre-line text-sm text-charcoal">
                  {occurrence.notice.note}
                </p>
              ) : null}
              {isStaff ? (
                <p className="mt-4">
                  <Link
                    href={`/admin/notices?edit=${occurrence.notice.id}`}
                    className="font-display text-sm font-semibold text-brown hover:underline"
                  >
                    Edit event →
                  </Link>
                </p>
              ) : null}
            </li>
          ) : (
            <li key={session.id} className="py-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => setSelectedId(session.id)}
                    className="text-left font-display text-xl font-semibold text-brown hover:text-primary-text"
                  >
                    {session.title}
                  </button>
                  <p className="mt-1 text-sm text-secondary">
                    {formatDateTime(session.startsAt)}
                    {session.location ? ` · ${session.location}` : ""}
                  </p>
                </div>
                <StatusPill tone="muted">
                  {CATEGORY_LABEL[session.category]}
                </StatusPill>
              </div>
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-charcoal">
                <span>{session.priceText}</span>
                {sessionSeatsLabel(session) ? <span>{sessionSeatsLabel(session)}</span> : null}
              </div>
              <div className="mt-4 flex flex-wrap gap-4">
                {registerUrl(session) ? (
                  <a
                    href={registerUrl(session)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-display text-sm font-semibold text-primary-text hover:underline"
                  >
                    Register on Zeffy →
                  </a>
                ) : null}
                {currentUser ? (
                  <Link
                    href={`/classes/${session.id}`}
                    className="font-display text-sm font-semibold text-brown hover:underline"
                  >
                    Member details →
                  </Link>
                ) : session.salesClosed ? null : (
                  <Link
                    href="/login"
                    className="font-display text-sm font-semibold text-brown hover:underline"
                  >
                    Sign in to book →
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
