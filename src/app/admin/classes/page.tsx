"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AdminShell } from "@/components/admin-shell";
import { StatusPill } from "@/components/status-pill";
import { useData } from "@/components/providers";
import { useEventPhotos } from "@/components/use-event-photos";
import { Button } from "@/components/ui/button";
import { classPhotoKey } from "@/lib/event-photos";
import { formatDateTime } from "@/lib/format";
import { hasStarted, type Now } from "@/lib/time-window";
import { useNow } from "@/lib/use-now";
import { seatsText } from "@/lib/zeffy-class-numbers";
import type { ClassCategory, ClassSessionView } from "@/lib/data";

const CATEGORY_LABEL: Record<ClassCategory, string> = {
  orientation: "Orientation",
  certification_checkoff: "Certification checkoff",
  workshop: "Workshop",
  open_studio: "Open studio",
};

/**
 * One word for where a class stands. A class that has started is Past
 * whatever else is true of it: the Zeffy pull marks finished classes
 * cancelled and unpublished, which says nothing about whether they ran.
 */
function classStatus(
  session: ClassSessionView,
  now: Now,
): { label: string; tone: "ok" | "muted" | "danger" | "warn" } {
  if (hasStarted(session.startsAt, now)) return { label: "Past", tone: "muted" };
  if (session.cancelledAt) return { label: "Cancelled", tone: "danger" };
  if (!session.published) return { label: "Draft", tone: "warn" };
  return { label: "Upcoming", tone: "ok" };
}

export default function AdminClassesPage() {
  const { provider, revision, bump } = useData();
  const [classes, setClasses] = useState<ClassSessionView[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncNote, setSyncNote] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const now = useNow();
  const photos = useEventPhotos({ admin: true });
  const shownPhotos = useEventPhotos();

  useEffect(() => {
    void fetch("/api/sync/zeffy", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { lastSyncedAt?: string | null } | null) => {
        setLastSyncedAt(body?.lastSyncedAt ?? null);
      })
      .catch(() => setLastSyncedAt(null));
  }, [revision]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        // Every class, not the public list: drafts, cancelled and past too.
        const rows = await provider.adminListClasses();
        if (!cancelled) {
          setClasses(rows);
          setError(null);
        }
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "Failed to load classes");
          setClasses([]);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [provider, revision]);

  async function syncNow() {
    setSyncing(true);
    setError(null);
    try {
      const res = await fetch("/api/sync/zeffy", { method: "POST" });
      const body = (await res.json()) as {
        error?: string;
        created?: number;
        updated?: number;
        cancelled?: number;
        pulled?: number;
        lastSyncedAt?: string | null;
        members?: { status: string; added?: number; updated?: number; failed?: number };
      };
      if (!res.ok) throw new Error(body.error || "Sync failed");
      const members =
        body.members?.status === "checked"
          ? ` Members from Zeffy: ${body.members.added ?? 0} added, ${body.members.updated ?? 0} updated${body.members.failed ? `, ${body.members.failed} could not be saved` : ""}.`
          : body.members?.status === "error"
            ? " Memberships could not be read this time. They are tried again every hour."
            : "";
      setSyncNote(
        ((body.pulled ?? 0) === 0
          ? "Zeffy returned no upcoming events. Publish the events in Zeffy, then sync again."
          : `Zeffy events: ${body.pulled ?? 0}. Created ${body.created ?? 0}, updated ${body.updated ?? 0}, cancelled ${body.cancelled ?? 0}.`) +
          members,
      );
      setLastSyncedAt(body.lastSyncedAt ?? null);
      bump();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sync failed");
    } finally {
      setSyncing(false);
    }
  }

  async function archiveCsv() {
    setSyncing(true);
    setError(null);
    try {
      const res = await fetch("/api/sync/zeffy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ archiveCsv: true }),
      });
      const body = (await res.json()) as { error?: string; archived?: number };
      if (!res.ok) throw new Error(body.error || "Could not archive");
      setSyncNote(`Archived ${body.archived ?? 0} CSV-imported sessions.`);
      bump();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not archive");
    } finally {
      setSyncing(false);
    }
  }

  return (
    <AdminShell
      title="Classes"
      description="Classes come from Zeffy every hour, with their prices and sign-ups. Zeffy does not share the size of a class: type it on the class, or put a line like “Class size: 6” in its Zeffy description. A date drops off Google Calendar after it ends."
    >
      <div className="flex flex-wrap items-center gap-3">
        <Button asChild>
          <Link href="/admin/classes/new">New class</Link>
        </Button>
        <Button type="button" variant="outline" disabled={syncing} onClick={() => void syncNow()}>
          {syncing ? "Working…" : "Sync from Zeffy now"}
        </Button>
        <Button type="button" variant="outline" disabled={syncing} onClick={() => void archiveCsv()}>
          Archive CSV-imported sessions
        </Button>
      </div>
      {lastSyncedAt ? (
        <p className="mt-3 text-sm text-secondary">
          Last sync {formatDateTime(lastSyncedAt)}
        </p>
      ) : null}
      {syncNote ? (
        <p className="mt-3 text-sm text-brown">{syncNote}</p>
      ) : null}

      {error ? (
        <p className="mt-6 text-sm text-brown" role="alert">
          {error}
        </p>
      ) : null}

      {classes === null ? (
        <p className="mt-10 text-secondary">Loading classes…</p>
      ) : classes.length === 0 ? (
        <p className="mt-10 text-secondary">No classes yet.</p>
      ) : (
        <ul className="mt-10 divide-y divide-border border-y border-border">
          {classes.map((session) => {
            const status = classStatus(session, now);
            const photoCount = photos.get(classPhotoKey(session))?.length ?? 0;
            return (
              <li key={session.id} className="py-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      href={`/admin/classes/${session.id}`}
                      className="font-display text-xl font-semibold text-brown hover:text-primary-text"
                    >
                      {session.title}
                    </Link>
                    <p className="mt-1 text-sm text-secondary">
                      {formatDateTime(session.startsAt)}
                      {session.location ? ` · ${session.location}` : ""}
                      {session.instructor?.displayName
                        ? ` · ${session.instructor.displayName}`
                        : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusPill tone="muted">
                      {CATEGORY_LABEL[session.category]}
                    </StatusPill>
                    <StatusPill tone={status.tone}>{status.label}</StatusPill>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-charcoal">
                  <span>{session.priceText}</span>
                  <span>
                    {seatsText(session)}
                    {session.source === "zeffy" && session.size === null
                      ? " · class size not set"
                      : ""}
                    {session.salesClosed ? " · sales closed on Zeffy" : ""}
                    {session.waitlistCount > 0
                      ? ` · ${session.waitlistCount} waitlist`
                      : ""}
                  </span>
                  <span>
                    {photoCount === 0
                      ? shownPhotos.has(classPhotoKey(session))
                        ? "Photo from Zeffy"
                        : "No photo yet"
                      : `${photoCount} ${photoCount === 1 ? "photo" : "photos"}`}
                  </span>
                </div>
                <p className="mt-3">
                  <Link
                    href={`/admin/classes/${session.id}`}
                    className="font-display text-sm font-semibold text-primary-text hover:underline"
                  >
                    Manage and add photos →
                  </Link>
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </AdminShell>
  );
}
