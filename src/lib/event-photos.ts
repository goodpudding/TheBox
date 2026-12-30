import { optionalText } from "@/lib/data/input-limits";
import { pictureAddress } from "@/lib/data/site-info";
import { promotionClassKey } from "@/lib/home-promotions";
import type { ClassSessionView } from "@/lib/data";

/**
 * Photos of what people make in a class, or of a calendar event. Staff add
 * them under Admin → Classes and Admin → Calendar events.
 *
 * One SiteRecord row (collection `eventPhotos`) holds the photos of one class
 * or event. A class from Zeffy keeps the same address on every date, so its
 * photos are added once and show on all of them, new dates too. The hourly
 * Zeffy sync never touches them.
 */
export interface EventPhoto {
  /** The full picture. */
  src: string;
  /** A smaller copy for lists and cards. */
  cardSrc: string;
  /** What is in it, for screen readers. Empty for the title of the class. */
  alt: string;
}

export interface EventPhotoSet {
  /** `classPhotoKey` or `noticePhotoKey`. */
  id: string;
  /** The first one is the cover. */
  photos: EventPhoto[];
  updatedAt: string;
}

export type EventPhotoMap = ReadonlyMap<string, EventPhoto[]>;

export const EVENT_PHOTOS_MAX = 8;

export const classPhotoKey = (session: Pick<ClassSessionView, "id" | "zeffyUrl">): string =>
  promotionClassKey(session);

export const noticePhotoKey = (noticeId: string): string => `notice:${noticeId}`;

/** What staff sent, checked. Throws a sentence staff can act on. */
export function checkedEventPhotos(input: unknown): EventPhoto[] {
  if (!Array.isArray(input)) throw new Error("Add the photos again.");
  if (input.length > EVENT_PHOTOS_MAX) {
    throw new Error(`Keep ${EVENT_PHOTOS_MAX} photos at most. Remove one first.`);
  }
  return input.map((row: Partial<EventPhoto> | null) => {
    const src = pictureAddress(row?.src);
    return {
      src,
      cardSrc: row?.cardSrc ? pictureAddress(row.cardSrc) : src,
      alt: optionalText(row?.alt, "Photo description", 300) ?? "",
    };
  });
}

export function eventPhotoMap(sets: readonly EventPhotoSet[]): EventPhotoMap {
  return new Map(sets.map((set) => [set.id, set.photos]));
}
