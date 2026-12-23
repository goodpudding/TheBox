"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AdminShell } from "@/components/admin-shell";
import { AdminNotice } from "@/components/admin/admin-notice";
import { StatusPill } from "@/components/status-pill";
import { useData } from "@/components/providers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  isCalendarDay,
  nextNoticeDate,
  noticeDayLabel,
  noticeTimeLabel,
  repeatLabel,
  shopDay,
  type CalendarNotice,
  type NoticeRepeat,
} from "@/lib/calendar-notices";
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
  published: boolean;
};

const blank = (): Draft => ({
  title: "",
  date: "",
  startTime: "",
  endTime: "",
  note: "",
  closed: false,
  repeat: "none",
  until: "",
  published: true,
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
  published: n.published,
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
  const now = useNow();

  useEffect(() => {
    let cancelled = false;
    provider
      .adminListCalendarNotices()
      .then((list) => {
        if (!cancelled) setNotices(list);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setNotices([]);
        setError(err instanceof Error ? err.message : "Could not load the notices.");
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
      const saved = await provider.adminSaveCalendarNotice(draft);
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
    if (!window.confirm(`Remove ${what} from the calendar?`)) return;
    setMessage(null);
    setError(null);
    try {
      await provider.adminDeleteCalendarNotice(notice.id);
      setMessage(`Removed ${notice.title}.`);
      bump();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove.");
    }
  }

  const today = now === null ? null : shopDay(now);
  const day = draft && isCalendarDay(draft.date) ? draft.date : null;

  return (
    <AdminShell
      title="Notices"
      description="Things going on in the space that nobody signs up for, like a board meeting or a day closed for setup. They show on the Events calendar with no Register button."
    >
      <AdminNotice message={message} error={error} />

      {draft ? (
        <form onSubmit={(e) => void onSubmit(e)} className="max-w-xl space-y-5">
          <h2 className="font-display text-xl font-semibold text-brown">
            {draft.id ? "Edit notice" : "Add a notice"}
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
          <div className="space-y-2">
            <Label htmlFor="notice-note">Note (optional)</Label>
            <Textarea
              id="notice-note"
              rows={3}
              value={draft.note}
              onChange={(e) => setDraft({ ...draft, note: e.target.value })}
            />
          </div>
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
            <Button type="submit" disabled={pending}>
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
            Add a notice
          </Button>
          {notices === null ? (
            <p className="mt-8 text-secondary">Loading notices…</p>
          ) : notices.length === 0 ? (
            <p className="mt-8 text-secondary">No notices yet.</p>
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
                        aria-label={`Remove ${n.title}, ${noticeDayLabel(n.date)}`}
                        onClick={() => void onDelete(n)}
                      >
                        Remove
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
