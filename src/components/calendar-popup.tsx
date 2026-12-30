"use client";

import Link from "next/link";
import { createContext, useContext, useLayoutEffect, useRef } from "react";
import { EventCover } from "@/components/event-photos";
import type { EventPhoto } from "@/lib/event-photos";

/** What the pop-up of one calendar entry shows. */
export interface CalendarPopupDetails {
  title: string;
  kind: string;
  when: string;
  where: string | null;
  /** Price, seats, instructor, or the note of an event. */
  lines: string[];
  /** Opens the Zeffy page in a new tab. */
  signUpUrl: string | null;
  /** Pages on this site: booking, member details, or editing for staff. */
  links: { href: string; label: string }[];
  photos: EventPhoto[] | undefined;
}

interface PopupSource {
  lookup: (id: string) => CalendarPopupDetails | null;
  close: () => void;
}

const PopupContext = createContext<PopupSource>({ lookup: () => null, close: () => {} });

export const CalendarPopupProvider = PopupContext.Provider;

/** Schedule-X draws this in place of its own pop-up, which cannot hold a picture. */
function CalendarPopup({ calendarEvent }: { calendarEvent?: { id: string | number } }) {
  const { lookup, close } = useContext(PopupContext);
  const details = calendarEvent ? lookup(String(calendarEvent.id)) : null;
  const box = useRef<HTMLDivElement>(null);

  // Schedule-X places the pop-up before this is drawn, so it does not know how
  // tall it is. globals.css uses the height to keep all of it on the screen.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.parentElement?.style.setProperty("--popup-height", `${el.offsetHeight}px`);
  }, []);

  if (!details) return null;
  return (
    <div ref={box} className="relative max-h-[calc(100dvh-1.5rem)] overflow-y-auto rounded-2xl border border-border bg-surface text-left shadow-xl">
      <EventCover
        photos={details.photos}
        title={details.title}
        className="aspect-[3/2] w-full rounded-none"
      />
      {details.photos && details.photos.length > 1 ? (
        <div className="grid grid-cols-4 gap-2 px-5 pt-3">
          {details.photos.slice(1, 5).map((photo) => (
            <EventCover
              key={photo.src}
              photos={[photo]}
              title={details.title}
              className="w-full rounded-lg"
            />
          ))}
        </div>
      ) : null}
      <div className="p-5">
        <p className="eyebrow">{details.kind}</p>
        <p className="mt-1 font-display text-xl font-semibold leading-snug text-brown">
          {details.title}
        </p>
        <p className="mt-1 text-sm text-secondary">{details.when}</p>
        {details.where ? <p className="text-sm text-secondary">{details.where}</p> : null}
        {details.lines.map((line) => (
          <p key={line} className="mt-1 whitespace-pre-line text-sm text-charcoal">
            {line}
          </p>
        ))}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {details.signUpUrl ? (
            <a
              href={details.signUpUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-display inline-flex h-11 items-center rounded-full bg-button px-5 text-sm font-semibold text-white hover:bg-button-hover"
            >
              Sign up
            </a>
          ) : null}
          {details.links.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              className="font-display inline-flex h-11 items-center rounded-full border border-border px-4 text-sm font-semibold text-brown"
            >
              {label}
            </Link>
          ))}
          <button
            type="button"
            onClick={close}
            className="font-display h-11 px-2 text-sm text-secondary underline"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

/** One object for good, so the calendar does not draw the pop-up again on every render. */
export const CALENDAR_COMPONENTS = { eventModal: CalendarPopup };
