"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EVENT_PHOTOS_MAX, type EventPhoto } from "@/lib/event-photos";
import { resizeBlob } from "@/lib/inventory/compress-client";
import {
  INVENTORY_JPEG_QUALITY,
  INVENTORY_PHOTO_LONG_EDGE,
  PHOTO_UPLOAD_FAILED,
} from "@/lib/inventory/config";
import { readJson } from "@/lib/read-json";

/** Wide enough for a card on a phone, small enough for a list of them. */
const CARD_LONG_EDGE = 800;

async function shrink(file: File, edge: number): Promise<Blob> {
  try {
    return (await resizeBlob(file, edge, INVENTORY_JPEG_QUALITY)).blob;
  } catch {
    throw new Error("this browser cannot open it. Save it as a JPEG or PNG and try again.");
  }
}

async function send(blob: Blob): Promise<string> {
  const body = new FormData();
  body.set("file", blob, "photo.jpg");
  const res = await fetch("/api/admin/uploads", { method: "POST", body });
  const data = await readJson<{ url?: string; error?: string }>(res);
  if (!res.ok || !data?.url) throw new Error(data?.error ?? PHOTO_UPLOAD_FAILED);
  return data.url;
}

async function upload(file: File): Promise<EventPhoto> {
  const full = await shrink(file, INVENTORY_PHOTO_LONG_EDGE);
  const card = await shrink(file, CARD_LONG_EDGE);
  return { src: await send(full), cardSrc: await send(card), alt: "" };
}

/**
 * Add, describe, order and remove photos. The caller keeps the list: `onChange`
 * gets the whole new one after each change.
 */
export function EventPhotosField({
  photos,
  onChange,
  onBusy,
  disabled = false,
}: {
  photos: EventPhoto[];
  onChange: (next: EventPhoto[]) => void;
  onBusy?: (busy: boolean) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const room = EVENT_PHOTOS_MAX - photos.length;
  const locked = disabled || uploading;

  async function onFiles(files: File[]) {
    if (files.length === 0) return;
    setUploading(true);
    onBusy?.(true);
    const problems: string[] = [];
    const added: EventPhoto[] = [];
    for (const file of files.slice(0, room)) {
      try {
        added.push(await upload(file));
      } catch (err) {
        problems.push(`${file.name}: ${err instanceof Error ? err.message : PHOTO_UPLOAD_FAILED}`);
      }
    }
    if (files.length > room) {
      problems.push(`Only ${EVENT_PHOTOS_MAX} photos fit, so the rest were left out.`);
    }
    setError(problems.join(" ") || null);
    setUploading(false);
    onBusy?.(false);
    if (added.length > 0) onChange([...photos, ...added]);
  }

  return (
    <div className="space-y-4">
      {photos.length > 0 ? (
        <ul className="grid gap-4 sm:grid-cols-2">
          {photos.map((photo, index) => {
            const describe = (alt: string) => {
              if (alt.trim() === photo.alt) return;
              onChange(photos.map((p, i) => (i === index ? { ...p, alt: alt.trim() } : p)));
            };
            return (
              <li key={photo.src} className="rounded-2xl border border-border bg-surface p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photo.cardSrc}
                  alt={photo.alt || `Photo ${index + 1}`}
                  className="aspect-[4/3] w-full rounded-xl bg-brown/10 object-cover"
                />
                <div className="mt-3 space-y-1.5">
                  <Label htmlFor={`${id}-alt-${index}`}>
                    What photo {index + 1} shows (for screen readers)
                  </Label>
                  <Input
                    id={`${id}-alt-${index}`}
                    defaultValue={photo.alt}
                    maxLength={300}
                    disabled={locked}
                    placeholder="A finished cutting board"
                    onBlur={(e) => describe(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") describe(e.currentTarget.value);
                    }}
                  />
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1">
                  {index === 0 ? (
                    <span className="px-3 font-display text-sm font-semibold text-primary-text">
                      Cover photo
                    </span>
                  ) : (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={locked}
                      aria-label={`Make photo ${index + 1} the cover`}
                      onClick={() => onChange([photo, ...photos.filter((p) => p !== photo)])}
                    >
                      Make cover
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={locked}
                    aria-label={`Remove photo ${index + 1}`}
                    onClick={() => onChange(photos.filter((p) => p !== photo))}
                  >
                    Remove
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}

      {room > 0 ? (
        <div className="space-y-2">
          <Label htmlFor={`${id}-files`}>Add photos</Label>
          <input
            id={`${id}-files`}
            type="file"
            accept="image/*"
            multiple
            disabled={locked}
            className="block w-full text-sm text-charcoal"
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              // So the same file can be picked again after it is removed.
              e.target.value = "";
              void onFiles(files);
            }}
          />
          <p className="text-sm text-secondary">
            Choose several at once, up to {EVENT_PHOTOS_MAX} in all. Big phone photos are fine: they
            are made smaller first.
          </p>
        </div>
      ) : (
        <p className="text-sm text-secondary">
          That is all {EVENT_PHOTOS_MAX}. Remove one to add another.
        </p>
      )}
      {uploading ? (
        <p role="status" className="text-sm text-secondary">
          Uploading…
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-brown">
          {error}
        </p>
      ) : null}
    </div>
  );
}
