"use client";

import Image from "next/image";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { noticePhotoKey, type EventPhotoMap } from "@/lib/event-photos";
import type { HomePromotion, PromotionLink, PromotionState } from "@/lib/home-promotions";
import { cn } from "@/lib/utils";

/** Opens Zeffy and other sites in a new tab, and pages here in this one. */
function PromotionButton({
  link,
  label,
  about,
}: {
  link: PromotionLink;
  label: string;
  about: string;
}) {
  const name = `${label}: ${about}`;
  return (
    <Button asChild className="shrink-0">
      {link.href.startsWith("/") ? (
        <Link href={link.href} aria-label={name}>
          {label}
        </Link>
      ) : (
        <a href={link.href} target="_blank" rel="noopener noreferrer" aria-label={name}>
          {label}
        </a>
      )}
    </Button>
  );
}

function details(link: PromotionLink): string {
  return [link.price, link.seats].filter(Boolean).join(" · ");
}

/**
 * The picture staff chose for the card. Without one, the cover photo of the
 * class or event it promotes.
 */
function pictureFor(
  promotion: HomePromotion,
  state: PromotionState,
  photos: EventPhotoMap,
): { src: string; alt: string } | null {
  if (promotion.imageSrc) return { src: promotion.imageSrc, alt: promotion.imageAlt };
  if (promotion.target === "page") return null;
  for (const link of state.links) {
    const key = promotion.target === "event" ? noticePhotoKey(link.key) : link.key;
    const cover = photos.get(key)?.[0];
    if (cover) return { src: cover.cardSrc, alt: cover.alt || link.title };
  }
  return null;
}

/** The picture, or the date drawn large when the promotion has none. */
function PromotionVisual({
  picture,
  state,
}: {
  picture: { src: string; alt: string } | null;
  state: PromotionState;
}) {
  if (picture) {
    return (
      <div className="relative aspect-[2/1] w-full shrink-0 overflow-hidden bg-brown/10">
        <Image
          src={picture.src}
          alt={picture.alt}
          fill
          sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
          // Uploaded photos and outside addresses are shown as they are.
          unoptimized={!picture.src.startsWith("/images/")}
          className="object-cover object-center"
        />
      </div>
    );
  }
  if (!state.dateTile) return null;
  return (
    // The same date is in words beside it.
    <div
      aria-hidden
      className="flex w-24 shrink-0 flex-col items-center justify-center bg-brown font-display text-white sm:aspect-[2/1] sm:w-full"
    >
      <span className="text-sm font-semibold uppercase tracking-[0.14em] text-[#f2c56b]">
        {state.dateTile.month}
      </span>
      <span
        className={cn(
          "whitespace-nowrap font-semibold leading-none tracking-tight sm:text-6xl",
          state.dateTile.days.length > 2 ? "text-2xl" : "text-5xl",
        )}
      >
        {state.dateTile.days}
      </span>
    </div>
  );
}

function PromotionCard({
  promotion,
  state,
  photos,
}: {
  promotion: HomePromotion;
  state: PromotionState;
  photos: EventPhotoMap;
}) {
  const { links } = state;
  const picture = pictureFor(promotion, state, photos);
  const label =
    promotion.buttonLabel || (promotion.target === "class" ? "Sign up" : "See details");
  const only = links.length === 1 ? links[0]! : null;
  return (
    <li
      className={cn(
        "flex overflow-hidden rounded-[1.5rem] border border-border bg-surface sm:flex-col",
        // A picture needs the width. The date tile sits beside the words.
        picture && "flex-col",
      )}
    >
      <PromotionVisual picture={picture} state={state} />
      <div className="flex min-w-0 flex-1 flex-col p-4 sm:p-6">
        <h2 className="font-display text-lg font-semibold leading-snug text-brown sm:text-xl">
          {promotion.title}
        </h2>
        {promotion.line ? (
          <p className="mt-1.5 text-sm leading-relaxed text-secondary">{promotion.line}</p>
        ) : null}
        {only ? (
          <>
            {only.when ? (
              <p className="mt-2 font-display text-sm font-semibold text-charcoal">{only.when}</p>
            ) : null}
            {details(only) ? (
              <p className="mt-0.5 font-display text-sm text-secondary">{details(only)}</p>
            ) : null}
            <div className="mt-auto pt-4">
              <PromotionButton link={only} label={label} about={promotion.title} />
            </div>
          </>
        ) : (
          <ul className="mt-auto divide-y divide-border pt-2">
            {links.map((link) => (
              <li key={link.key} className="py-3 last:pb-0">
                <p className="font-display text-sm font-semibold text-charcoal">{link.title}</p>
                <p className="mt-0.5 font-display text-sm text-secondary">
                  {[link.when, details(link)].filter(Boolean).join(" · ")}
                </p>
                <div className="mt-2.5">
                  <PromotionButton link={link} label={label} about={link.title} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </li>
  );
}

/**
 * The featured cards. All of them are in view at once: stacked on a phone,
 * side by side on a computer. Nothing slides. With none, nothing is drawn.
 */
export function HomePromotionCards({
  rows,
  photos,
}: {
  rows: { promotion: HomePromotion; state: PromotionState }[];
  photos: EventPhotoMap;
}) {
  if (rows.length === 0) return null;
  return (
    <ul
      aria-label="Featured"
      className={cn(
        "grid gap-4 sm:gap-6",
        rows.length > 1 && "sm:grid-cols-2",
        rows.length === 3 && "lg:grid-cols-3",
      )}
    >
      {rows.map(({ promotion, state }) => (
        <PromotionCard key={promotion.id} promotion={promotion} state={state} photos={photos} />
      ))}
    </ul>
  );
}
