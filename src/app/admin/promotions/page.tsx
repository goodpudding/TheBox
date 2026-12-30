"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { AdminShell } from "@/components/admin-shell";
import { AdminNotice } from "@/components/admin/admin-notice";
import { HomePromotionCards } from "@/components/home-promotions";
import { StatusPill } from "@/components/status-pill";
import { useData } from "@/components/providers";
import { useEventPhotos } from "@/components/use-event-photos";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { noticeDayLabel, type CalendarNotice } from "@/lib/calendar-notices";
import type { ClassSessionView } from "@/lib/data";
import {
  HOME_PROMOTIONS_SHOWN,
  PROMOTION_CLASSES_MAX,
  promotionClassKey,
  promotionState,
  showingPromotions,
  type HomePromotion,
  type PromotionTarget,
} from "@/lib/home-promotions";
import { compressInventoryPhoto } from "@/lib/inventory/compress-client";
import { PHOTO_UPLOAD_FAILED } from "@/lib/inventory/config";
import { readJson } from "@/lib/read-json";
import { upcomingByStart } from "@/lib/time-window";
import { useNow } from "@/lib/use-now";

type Draft = {
  id?: string;
  title: string;
  line: string;
  imageSrc: string;
  imageAlt: string;
  target: PromotionTarget;
  classKeys: string[];
  noticeId: string;
  href: string;
  buttonLabel: string;
  startsOn: string;
  endsOn: string;
  published: boolean;
};

const blank = (): Draft => ({
  title: "",
  line: "",
  imageSrc: "",
  imageAlt: "",
  target: "class",
  classKeys: [],
  noticeId: "",
  href: "",
  buttonLabel: "",
  startsOn: "",
  endsOn: "",
  published: true,
});

const toDraft = (p: HomePromotion): Draft => ({
  id: p.id,
  title: p.title,
  line: p.line,
  imageSrc: p.imageSrc,
  imageAlt: p.imageAlt,
  target: p.target,
  classKeys: [...p.classKeys],
  noticeId: p.noticeId ?? "",
  href: p.href,
  buttonLabel: p.buttonLabel,
  startsOn: p.startsOn ?? "",
  endsOn: p.endsOn ?? "",
  published: p.published,
});

const TARGETS: { value: PromotionTarget; label: string }[] = [
  { value: "class", label: "A class" },
  { value: "event", label: "A calendar event" },
  { value: "page", label: "Any page" },
];

const selectClass =
  "h-11 w-full rounded-full border border-border bg-surface px-4 text-charcoal";

const messageOf = (err: unknown, fallback: string) =>
  err instanceof Error ? err.message : fallback;

export default function AdminPromotionsPage() {
  const { provider, revision, bump } = useData();
  const [promotions, setPromotions] = useState<HomePromotion[] | null>(null);
  const [classes, setClasses] = useState<ClassSessionView[]>([]);
  const [notices, setNotices] = useState<CalendarNotice[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pending, setPending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const now = useNow();
  const photos = useEventPhotos();

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      provider.adminListHomePromotions(),
      provider.listClasses({ upcomingOnly: true }),
      provider.listCalendarNotices(),
    ])
      .then(([rows, sessions, events]) => {
        if (cancelled) return;
        setPromotions(rows);
        setClasses(sessions);
        setNotices(events);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setPromotions((rows) => rows ?? []);
        setError(messageOf(err, "Could not load the promotions."));
      });
    return () => {
      cancelled = true;
    };
  }, [provider, revision]);

  /** Each class once, however many dates it has, soonest first. */
  const classChoices = useMemo(() => {
    const byKey = new Map<string, string>();
    for (const c of upcomingByStart(classes, now)) {
      const key = promotionClassKey(c);
      if (!byKey.has(key)) byKey.set(key, c.title);
    }
    return [...byKey].map(([key, title]) => ({ key, title }));
  }, [classes, now]);

  const showing = showingPromotions(promotions ?? [], classes, notices, now);

  function open(next: Draft) {
    setDraft(next);
    setMessage(null);
    setError(null);
    window.scrollTo({ top: 0 });
  }

  async function onPicture(file: File) {
    setUploading(true);
    setError(null);
    try {
      const compressed = await compressInventoryPhoto(file);
      const body = new FormData();
      body.set("file", compressed.full, "promotion.jpg");
      const res = await fetch("/api/admin/uploads", { method: "POST", body });
      const data = await readJson<{ url?: string; error?: string }>(res);
      if (!res.ok || !data?.url) throw new Error(data?.error ?? PHOTO_UPLOAD_FAILED);
      const url = data.url;
      setDraft((d) => (d ? { ...d, imageSrc: url } : d));
    } catch (err) {
      setError(messageOf(err, PHOTO_UPLOAD_FAILED));
    } finally {
      setUploading(false);
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!draft) return;
    setPending(true);
    setError(null);
    try {
      const saved = await provider.adminSaveHomePromotion(draft);
      setMessage(`Saved ${saved.title}.`);
      setDraft(null);
      bump();
    } catch (err) {
      setError(messageOf(err, "Could not save."));
    } finally {
      setPending(false);
    }
  }

  /** One change from a button in the list, then a fresh list. */
  async function change(done: string, act: () => Promise<unknown>) {
    setMessage(null);
    setError(null);
    try {
      await act();
      setMessage(done);
      bump();
    } catch (err) {
      setError(messageOf(err, "Could not save."));
    }
  }

  return (
    <AdminShell
      title="Promotions"
      description={`The featured cards at the top of the home page, above the next classes. The first ${HOME_PROMOTIONS_SHOWN} that are up show, in this order. A class brings its own dates, price and sign-up link, and its card comes down by itself when no date is left.`}
    >
      <AdminNotice message={message} error={error} />

      {draft ? (
        <form onSubmit={(e) => void onSubmit(e)} className="max-w-xl space-y-5">
          <h2 className="font-display text-xl font-semibold text-brown">
            {draft.id ? "Edit promotion" : "Add a promotion"}
          </h2>
          <div className="space-y-2">
            <Label htmlFor="promo-target">What it promotes</Label>
            <select
              id="promo-target"
              value={draft.target}
              className={selectClass}
              onChange={(e) =>
                setDraft({ ...draft, target: e.target.value as PromotionTarget })
              }
            >
              {TARGETS.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>

          {draft.target === "class" ? (
            <fieldset className="space-y-2">
              <legend className="font-display text-sm font-medium text-brown">Class</legend>
              <p className="text-sm text-secondary">
                Tick one, or up to {PROMOTION_CLASSES_MAX} that belong together. Every coming
                date is included.
              </p>
              <div className="max-h-72 space-y-2.5 overflow-y-auto rounded-2xl border border-border bg-surface p-4">
                {[
                  ...classChoices,
                  // One that is over stays ticked until staff untick it.
                  ...draft.classKeys
                    .filter((key) => !classChoices.some((c) => c.key === key))
                    .map((key) => ({ key, title: "A class with no dates left" })),
                ].map((choice) => (
                  <label key={choice.key} className="flex items-start gap-3 text-charcoal">
                    <input
                      type="checkbox"
                      className="mt-0.5 size-5 shrink-0"
                      checked={draft.classKeys.includes(choice.key)}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          classKeys: e.target.checked
                            ? [...draft.classKeys, choice.key]
                            : draft.classKeys.filter((k) => k !== choice.key),
                          title: draft.title || (e.target.checked ? choice.title : ""),
                        })
                      }
                    />
                    {choice.title}
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null}

          {draft.target === "event" ? (
            <div className="space-y-2">
              <Label htmlFor="promo-notice">Calendar event</Label>
              <select
                id="promo-notice"
                required
                value={draft.noticeId}
                className={selectClass}
                onChange={(e) => setDraft({ ...draft, noticeId: e.target.value })}
              >
                <option value="">Choose one</option>
                {notices.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.title}, {noticeDayLabel(n.date)}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          {draft.target !== "class" ? (
            <div className="space-y-2">
              <Label htmlFor="promo-href">
                {draft.target === "event" ? "Link (optional)" : "Link"}
              </Label>
              <Input
                id="promo-href"
                required={draft.target === "page"}
                value={draft.href}
                placeholder="/sale"
                aria-describedby="promo-href-help"
                onChange={(e) => setDraft({ ...draft, href: e.target.value })}
              />
              <p id="promo-href-help" className="text-sm text-secondary">
                A page here, like /sale, or an address that starts with https://.
                {draft.target === "event" ? " Leave blank for the Events page." : ""}
              </p>
            </div>
          ) : null}

          <div className="space-y-2">
            <Label htmlFor="promo-title">Title</Label>
            <Input
              id="promo-title"
              required
              value={draft.title}
              placeholder="Valentine's classes for couples"
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="promo-line">Short line (optional)</Label>
            <Textarea
              id="promo-line"
              rows={2}
              value={draft.line}
              onChange={(e) => setDraft({ ...draft, line: e.target.value })}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="promo-picture">Picture (optional)</Label>
            {draft.imageSrc ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={draft.imageSrc}
                alt=""
                className="aspect-[2/1] w-full max-w-sm rounded-2xl object-cover"
              />
            ) : null}
            <input
              id="promo-picture"
              type="file"
              accept="image/*"
              disabled={uploading}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void onPicture(file);
              }}
              className="block w-full text-sm text-charcoal"
            />
            {uploading ? <p className="text-sm text-secondary">Uploading…</p> : null}
            {draft.imageSrc ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setDraft({ ...draft, imageSrc: "", imageAlt: "" })}
              >
                Remove picture
              </Button>
            ) : (
              <p className="text-sm text-secondary">Without one, the card uses the cover photo of the class or event, or shows the date large.</p>
            )}
          </div>
          {draft.imageSrc ? (
            <div className="space-y-2">
              <Label htmlFor="promo-alt">Describe the picture (for screen readers)</Label>
              <Input
                id="promo-alt"
                value={draft.imageAlt}
                onChange={(e) => setDraft({ ...draft, imageAlt: e.target.value })}
              />
            </div>
          ) : null}

          <div className="space-y-2">
            <Label htmlFor="promo-button">Button (optional)</Label>
            <Input
              id="promo-button"
              value={draft.buttonLabel}
              placeholder={draft.target === "class" ? "Sign up" : "See details"}
              onChange={(e) => setDraft({ ...draft, buttonLabel: e.target.value })}
            />
          </div>

          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="promo-start">First day</Label>
                <Input
                  id="promo-start"
                  type="date"
                  value={draft.startsOn}
                  aria-describedby="promo-days-help"
                  onChange={(e) => setDraft({ ...draft, startsOn: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="promo-end">Last day</Label>
                <Input
                  id="promo-end"
                  type="date"
                  value={draft.endsOn}
                  aria-describedby="promo-days-help"
                  onChange={(e) => setDraft({ ...draft, endsOn: e.target.value })}
                />
              </div>
            </div>
            <p id="promo-days-help" className="text-sm text-secondary">
              Leave blank to put it up now and keep it up.
            </p>
          </div>

          <label className="flex items-center gap-3 text-charcoal">
            <input
              type="checkbox"
              className="size-5"
              checked={draft.published}
              onChange={(e) => setDraft({ ...draft, published: e.target.checked })}
            />
            Show on the home page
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
            Add a promotion
          </Button>
          {promotions === null || now === null ? (
            <p className="mt-8 text-secondary">Loading promotions…</p>
          ) : promotions.length === 0 ? (
            <p className="mt-8 text-secondary">
              No promotions yet. The home page starts with the next classes.
            </p>
          ) : (
            <>
              <ul className="mt-8 divide-y divide-border border-y border-border">
                {promotions.map((p, index) => {
                  const state = promotionState(p, classes, notices, now);
                  const up = showing.some((row) => row.promotion.id === p.id);
                  return (
                    <li
                      key={p.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3"
                    >
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-2 font-display font-semibold text-brown">
                          {p.title}
                          <StatusPill tone={up ? "ok" : "muted"}>
                            {up ? "Showing" : "Not showing"}
                          </StatusPill>
                        </p>
                        <p className="text-sm text-secondary">
                          {up
                            ? p.endsOn
                              ? `Until ${noticeDayLabel(p.endsOn)}`
                              : state.links.map((l) => l.when).filter(Boolean).join(" · ")
                            : (state.reason ??
                              `Waiting: only the first ${HOME_PROMOTIONS_SHOWN} show`)}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          disabled={index === 0}
                          aria-label={`Move ${p.title} up`}
                          onClick={() =>
                            void change(`Moved ${p.title} up.`, () =>
                              provider.adminMoveHomePromotion(p.id, -1),
                            )
                          }
                        >
                          Up
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          disabled={index === promotions.length - 1}
                          aria-label={`Move ${p.title} down`}
                          onClick={() =>
                            void change(`Moved ${p.title} down.`, () =>
                              provider.adminMoveHomePromotion(p.id, 1),
                            )
                          }
                        >
                          Down
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          aria-label={`${p.published ? "Hide" : "Show"} ${p.title}`}
                          onClick={() =>
                            void change(
                              p.published ? `Hid ${p.title}.` : `${p.title} can show again.`,
                              () =>
                                provider.adminSaveHomePromotion({ ...p, published: !p.published }),
                            )
                          }
                        >
                          {p.published ? "Hide" : "Show"}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          aria-label={`Edit ${p.title}`}
                          onClick={() => open(toDraft(p))}
                        >
                          Edit
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          aria-label={`Delete ${p.title}`}
                          onClick={() => {
                            if (!window.confirm(`Delete the promotion ${p.title}?`)) return;
                            void change(`Deleted ${p.title}.`, () =>
                              provider.adminDeleteHomePromotion(p.id),
                            );
                          }}
                        >
                          Delete
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
              <h2 className="mt-12 font-display text-xl font-semibold text-brown">
                What visitors see now
              </h2>
              <div className="mt-4">
                {showing.length > 0 ? (
                  <HomePromotionCards rows={showing} photos={photos} />
                ) : (
                  <p className="text-secondary">
                    No cards. The home page starts with the next classes.
                  </p>
                )}
              </div>
            </>
          )}
        </>
      )}
    </AdminShell>
  );
}
