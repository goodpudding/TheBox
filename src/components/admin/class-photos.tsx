"use client";

import { useState } from "react";
import { AdminNotice } from "@/components/admin/admin-notice";
import { EventCover } from "@/components/event-photos";
import { EventPhotosField } from "@/components/admin/event-photos-field";
import { useData } from "@/components/providers";
import { useEventPhotos } from "@/components/use-event-photos";
import type { ClassSessionView } from "@/lib/data";
import { classPhotoKey, type EventPhoto } from "@/lib/event-photos";

/** The photos of one class, on its admin page. Every change is saved at once. */
export function ClassPhotos({ session }: { session: ClassSessionView }) {
  const { provider, bump } = useData();
  const key = classPhotoKey(session);
  const photos = useEventPhotos({ admin: true }).get(key) ?? [];
  const shown = useEventPhotos().get(key);
  const fromZeffy = photos.length === 0 ? shown?.[0] : undefined;
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function save(next: EventPhoto[]) {
    setPending(true);
    setMessage(null);
    setError(null);
    try {
      await provider.adminSaveEventPhotos(key, next);
      setMessage("Photos saved.");
      bump();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the photos.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="mt-8 max-w-2xl">
      <h2 className="font-display text-xl font-semibold text-brown">Photos</h2>
      <p className="mt-2 mb-5 text-sm leading-relaxed text-secondary">
        Show what people will make. The cover photo is on the home page and the Events page, and all
        of them are with the class details.
        {session.zeffyUrl ? " They show on every date of this class, so add them once." : ""}{" "}
        Changes save by themselves.
      </p>
      <AdminNotice message={message} error={error} />
      {fromZeffy ? (
        <div className="mb-5">
          <EventCover photos={[fromZeffy]} title={session.title} className="w-full max-w-72" />
          <p className="mt-2 text-sm text-secondary">
            Showing now: the banner from Zeffy. Photos you add here take its place.
          </p>
        </div>
      ) : session.zeffyUrl && photos.length === 0 ? (
        <p className="mb-5 text-sm text-secondary">
          The banner from Zeffy shows here by itself within a few hours, unless it is Zeffy’s stock
          drawing.
        </p>
      ) : null}
      <EventPhotosField
        photos={photos}
        disabled={pending}
        onChange={(next) => void save(next)}
      />
    </section>
  );
}
