"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AdminShell } from "@/components/admin-shell";
import { AdminNotice } from "@/components/admin/admin-notice";
import { EventPhotosField } from "@/components/admin/event-photos-field";
import { StatusPill } from "@/components/status-pill";
import { useData } from "@/components/providers";
import { useEventPhotos } from "@/components/use-event-photos";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  comingDates,
  isCalendarDay,
  nextNoticeDate,
  noticeDayLabel,
  noticeTimeLabel,
  repeatLabel,
  shopDay,
  type CalendarNotice,
  type NoticeRepeat,
} from "@/lib/calendar-notices";
import { noticePhotoKey, type EventPhoto } from "@/lib/event-photos";
import { useNow } from "@/lib/use-now";

type Draft = {
  id?: string;
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  note: string;
  closed: boolean;
  repeat: NoticeRepeat;
  until: string;
  skip: string[];
  published: boolean;
  /** Null until staff change them, so saving leaves the stored ones alone. */
  photos: EventPhoto[] | null;
};

/** How many coming dates of a repeating event staff can take off one by one. */
const DATES_SHOWN = 6;

const blank = (): Draft => ({
  title: "",
  date: "",
  startTime: "",
  endTime: "",
  note: "",
  closed: false,
  repeat: "none",
  until: "",
  skip: [],
  published: true,
  photos: null,
});

const toDraft = (n: CalendarNotice): Draft => ({
  id: n.id,
  title: n.title,
  date: n.date,
  startTime: n.startTime ?? "",
  endTime: n.endTime ?? "",
  note: n.note,
  closed: n.closed,
  repeat: n.repeat,
  until: n.until ?? "",
  skip: n.skip ?? [],
  published: n.published,
  photos: null,
});

const selectClass =
  "h-11 w-full rounded-full border border-border bg-surface px-4 text-charcoal";

export default function AdminNoticesPage() {
  const { provider, revision, bump } = useData();
  const [notices, setNotices] = useState<CalendarNotice[] | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const storedPhotos = useEventPhotos({ admin: true });
  const now = useNow();

  useEffect(() => {
    let cancelled = false;
    provider
      .adminListCalendarNotices()
      .then((list) => {
        if (cancelled) return;
        setNotices(list);
        // "?edit=…" and "?new" come from the buttons on the Events calendar.
        const asked = new URLSearchParams(window.location.search);
        const wanted = list.find((n) => n.id === asked.get("edit"));
        if (wanted) setDraft(toDraft(wanted));
        else if (asked.has("new")) setDraft(blank());
        if (window.location.search) window.history.replaceState(null, "", window.location.pathname);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setNotices([]);
        setError(err instanceof Error ? err.message : "Could not load the events.");
      });
    return () => {
      cancelled = true;
    };
  }, [provider, revision]);

  function open(next: Draft) {
    setDraft(next);
    setMessage(null);
    setError(null);
    window.scrollTo({ top: 0 });
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!draft) return;
    setPending(true);
    setError(null);
    try {
      const { photos, ...notice } = draft;
      const saved = await provider.adminSaveCalendarNotice(notice);
      if (photos) {
        // If the photos fail, pressing Save again must not add a second event.
        setDraft({ ...draft, id: saved.id });
        await provider.adminSaveEventPhotos(noticePhotoKey(saved.id), photos);
      }
      setMessage(`Saved ${saved.title}.`);
      setDraft(null);
      bump();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save.");
    } finally {
      setPending(false);
    }
  }

  async function onDelete(notice: CalendarNotice) {
    const what =
      notice.repeat === "none" ? notice.title : `every date of ${notice.title}`;
    if (!window.confirm(`Delete ${what} from the calendar?`)) return;
    setMessage(null);
    setError(null);
    try {
      await provider.adminDeleteCalendarNotice(notice.id);
      setMessage(`Deleted ${notice.title}.`);
      bump();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete.");
    }
  }

  const today = now === null ? null : shopDay(now);
  const day = draft && isCalendarDay(draft.date) ? draft.date : null;
  const coming =
    draft && day && today && draft.repeat !== "none"
      ? comingDates(
          {
            date: day,
            repeat: draft.repeat,
            until: isCalendarDay(draft.until) ? draft.until : null,
          },
          today,
          DATES_SHOWN,
        )
      : [];

  return (
    <AdminShell
      title="Calendar events"
      description="Things going on in the space that nobody signs up for, like a board meeting or a day closed for setup. Add, edit or delete them here and they show on the Events calendar with no Register button. Classes come from Zeffy by themselves."
    >
      <AdminNotice message={message} error={error} />

      {draft ? (
        <form onSubmit={(e) => void onSubmit(e)} className="max-w-xl space-y-5">
          <h2 className="font-display text-xl font-semibold text-brown">
            {draft.id ? "Edit event" : "Add an event"}
          </h2>
          <div className="space-y-2">
            <Label htmlFor="notice-title">Title</Label>
            <Input
              id="notice-title"
              required
              value={draft.title}
              placeholder="Board meeting"
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="notice-date">Date</Label>
            <Input
              id="notice-date"
              type="date"
              required
              value={draft.date}
              onChange={(e) => setDraft({ ...draft, date: e.target.value })}
            />
          </div>
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="notice-start">Starts</Label>
                <Input
                  id="notice-start"
                  type="time"
                  value={draft.startTime}
                  aria-describedby="notice-time-help"
                  onChange={(e) => setDraft({ ...draft, startTime: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="notice-end">Ends</Label>
                <Input
                  id="notice-end"
                  type="time"
                  value={draft.endTime}
                  aria-describedby="notice-time-help"
                  onChange={(e) => setDraft({ ...draft, endTime: e.target.value })}
                />
              </div>
            </div>
            <p id="notice-time-help" className="text-sm text-secondary">
              Leave both blank for the whole day.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="notice-repeat">Repeats</Label>
            <select
              id="notice-repeat"
              value={draft.repeat}
              className={selectClass}
              onChange={(e) =>
                setDraft({ ...draft, repeat: e.target.value as NoticeRepeat })
              }
            >
              <option value="none">Does not repeat</option>
              <option value="weekly">
                {day ? repeatLabel(day, "weekly") : "Every week"}
              </option>
              <option value="monthly">
                {day ? repeatLabel(day, "monthly") : "Every month, on the same weekday"}
              </option>
            </select>
          </div>
          {draft.repeat !== "none" ? (
            <div className="space-y-2">
              <Label htmlFor="notice-until">Last date (optional)</Label>
              <Input
                id="notice-until"
                type="date"
                value={draft.until}
                aria-describedby="notice-until-help"
                onChange={(e) => setDraft({ ...draft, until: e.target.value })}
              />
              <p id="notice-until-help" className="text-sm text-secondary">
                Leave blank to keep it going.
              </p>
            </div>
          ) : null}
          {coming.length > 0 ? (
            <fieldset className="space-y-2">
              <legend className="font-display text-sm font-medium text-brown">
                Coming dates
              </legend>
              <p className="text-sm text-secondary">
                Untick a date to take only that one off the calendar.
              </p>
              {coming.map((date) => (
                <label key={date} className="flex items-center gap-3 text-charcoal">
                  <input
                    type="checkbox"
                    className="size-5"
                    checked={!draft.skip.includes(date)}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        skip: e.target.checked
                          ? draft.skip.filter((d) => d !== date)
                          : [...draft.skip, date],
                      })
                    }
                  />
                  {noticeDayLabel(date)}
                </label>
              ))}
            </fieldset>
          ) : null}
          <div className="space-y-2">
            <Label htmlFor="notice-note">Note (optional)</Label>
            <Textarea
              id="notice-note"
              rows={3}
              value={draft.note}
              onChange={(e) => setDraft({ ...draft, note: e.target.value })}
            />
          </div>
          <fieldset className="space-y-3">
            <legend className="font-display text-sm font-medium text-brown">
              Photos (optional)
            </legend>
            <EventPhotosField
              photos={
                draft.photos ??
                (draft.id ? storedPhotos.get(noticePhotoKey(draft.id)) : undefined) ??
                []
              }
              disabled={pending}
              onBusy={setUploading}
              onChange={(photos) => setDraft((d) => (d ? { ...d, photos } : d))}
            />
          </fieldset>
          <label className="flex items-center gap-3 text-charcoal">
            <input
              type="checkbox"
              className="size-5"
              checked={draft.closed}
              onChange={(e) => setDraft({ ...draft, closed: e.target.checked })}
            />
            The space is closed to members and the public
          </label>
          <label className="flex items-center gap-3 text-charcoal">
            <input
              type="checkbox"
              className="size-5"
              checked={draft.published}
              onChange={(e) => setDraft({ ...draft, published: e.target.checked })}
            />
            Show on the Events calendar
          </label>
          <div className="flex flex-wrap gap-3">
            <Button type="submit" disabled={pending || uploading}>
              {pending ? "Saving…" : "Save"}
            </Button>
            <Button type="button" variant="outline" onClick={() => setDraft(null)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <>
          <Button type="button" onClick={() => open(blank())}>
            Add an event
          </Button>
          {notices === null ? (
            <p className="mt-8 text-secondary">Loading events…</p>
          ) : notices.length === 0 ? (
            <p className="mt-8 text-secondary">No events yet.</p>
          ) : (
            <ul className="mt-8 divide-y divide-border border-y border-border">
              {notices.map((n) => {
                const next = today ? nextNoticeDate(n, today) : n.date;
                return (
                  <li
                    key={n.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 font-display font-semibold text-brown">
                        {n.title}
                        {n.closed ? <StatusPill tone="danger">Space closed</StatusPill> : null}
                        {n.published ? null : <StatusPill tone="muted">Hidden</StatusPill>}
                        {next ? null : <StatusPill tone="muted">Past</StatusPill>}
                      </p>
                      <p className="text-sm text-secondary">
                        {noticeDayLabel(next ?? n.date)} · {noticeTimeLabel(n)}
                        {n.repeat === "none" ? "" : ` · ${repeatLabel(n.date, n.repeat)}`}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        aria-label={`Edit ${n.title}, ${noticeDayLabel(n.date)}`}
                        onClick={() => open(toDraft(n))}
                      >
                        Edit
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        aria-label={`Delete ${n.title}, ${noticeDayLabel(n.date)}`}
                        onClick={() => void onDelete(n)}
                      >
                        Delete
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </AdminShell>
  );
}
