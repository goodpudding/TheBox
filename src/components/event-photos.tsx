import type { EventPhoto } from "@/lib/event-photos";
import { cn } from "@/lib/utils";

/** The first photo of a class or event, for lists and cards. */
export function EventCover({
  photos,
  title,
  className,
}: {
  photos: EventPhoto[] | undefined;
  title: string;
  className?: string;
}) {
  const cover = photos?.[0];
  if (!cover) return null;
  return (
    // Uploads are already small copies, so they are shown as they are.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={cover.cardSrc}
      alt={cover.alt || title}
      loading="lazy"
      decoding="async"
      className={cn("aspect-[4/3] rounded-2xl bg-brown/10 object-cover", className)}
    />
  );
}

/** Every photo of a class or event. Each opens full size. */
export function EventPhotoGrid({
  photos,
  title,
  className,
}: {
  photos: EventPhoto[] | undefined;
  title: string;
  className?: string;
}) {
  if (!photos?.length) return null;
  return (
    <ul
      aria-label={`Photos of ${title}`}
      className={cn("grid grid-cols-2 gap-3 sm:grid-cols-3", className)}
    >
      {photos.map((photo, index) => {
        const alt = photo.alt || `${title}, photo ${index + 1}`;
        return (
          <li key={photo.src}>
            <a href={photo.src} target="_blank" rel="noopener noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={photo.cardSrc}
                alt={alt}
                loading="lazy"
                decoding="async"
                className="aspect-[4/3] w-full rounded-2xl bg-brown/10 object-cover"
              />
            </a>
          </li>
        );
      })}
    </ul>
  );
}
