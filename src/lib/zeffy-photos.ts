import type { EventPhotoSet } from "@/lib/event-photos";

/**
 * The banner photo of each class, as its public Zeffy page shows it. Zeffy's
 * API does not share banners, so the hourly pull reads the address from the
 * page. Kept as one SiteRecord row (`zeffyPhotos:default`), by class address.
 * Photos staff add on this site always come before it.
 */
export interface ZeffyPhoto {
  /** Null when the page has no picture. */
  src: string | null;
  /** SHA-256 of the picture, to tell a photo from Zeffy's stock drawing. */
  hash: string | null;
  checkedAt: string;
}

export interface ZeffyPhotos {
  pages: Record<string, ZeffyPhoto>;
}

/** Zeffy's drawing of four people at a party, which a page gets by default. */
const STOCK_PICTURES = new Set([
  "786267f27fa28a27158b07f8931652ee94a3d0262bcfcf15c54161dab9c90522",
  "e3501a3b00faff071351c8f94031ee1319d4eaf6729b4add453507d5b9158370",
]);

/** A picture on this many different classes says nothing about any of them. */
const SHARED_BY = 3;

/** Only Zeffy's own picture host, and nothing that could break out of a URL. */
export function zeffyPictureAddress(value: unknown): string | null {
  return typeof value === "string" &&
    value.length <= 500 &&
    /^https:\/\/res\.cloudinary\.com\/[A-Za-z0-9_.,%:/=-]+$/.test(value)
    ? value
    : null;
}

/** The picture a page names for sharing, or null. */
export function bannerFromPage(html: string): string | null {
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
    if (!/\bproperty=["']og:image["']/i.test(tag)) continue;
    const content = /\bcontent=["']([^"']+)["']/i.exec(tag)?.[1];
    return zeffyPictureAddress(content?.replace(/&amp;/g, "&"));
  }
  return null;
}

/** The saved row, with anything missing or damaged left out. */
export function normalizeZeffyPhotos(raw: unknown): ZeffyPhotos {
  const saved = (raw && typeof raw === "object" ? raw : {}) as Partial<ZeffyPhotos>;
  const pages: ZeffyPhotos["pages"] = {};
  for (const [url, value] of Object.entries(saved.pages ?? {})) {
    if (!value || typeof value !== "object" || typeof value.checkedAt !== "string") continue;
    pages[url] = {
      src: zeffyPictureAddress(value.src),
      hash: typeof value.hash === "string" ? value.hash : null,
      checkedAt: value.checkedAt,
    };
  }
  return { pages };
}

/** The real photos, one set for each class. Stock drawings are left out. */
export function zeffyPhotoSets({ pages }: ZeffyPhotos): EventPhotoSet[] {
  const uses = new Map<string, number>();
  for (const { hash } of Object.values(pages)) {
    if (hash) uses.set(hash, (uses.get(hash) ?? 0) + 1);
  }
  return Object.entries(pages).flatMap(([id, { src, hash, checkedAt }]) =>
    src && hash && !STOCK_PICTURES.has(hash) && uses.get(hash)! < SHARED_BY
      ? [{ id, photos: [{ src, cardSrc: src, alt: "" }], updatedAt: checkedAt }]
      : [],
  );
}
