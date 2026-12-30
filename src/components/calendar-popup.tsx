"use client";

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
  signUpUrl: string | null;
  photos: EventPhoto[] | undefined;
}

type Lookup = (id: string) => CalendarPopupDetails | null;

const PopupContext = createContext<Lookup>(() => null);

export const CalendarPopupProvider = PopupContext.Provider;

/** Schedule-X draws this in place of its own pop-up, which cannot hold a picture. */
function CalendarPopup({ calendarEvent }: { calendarEvent?: { id: string | number } }) {
  const lookup = useContext(PopupContext);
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
    <div ref={box} className="overflow-hidden rounded-2xl border border-border bg-surface text-left shadow-xl">
      <EventCover
        photos={details.photos}
        title={details.title}
        className="aspect-[16/9] w-full rounded-none"
      />
      <div className="p-4">
        <p className="eyebrow">{details.kind}</p>
        <p className="mt-1 font-display text-lg font-semibold leading-snug text-brown">
          {details.title}
        </p>
        <p className="mt-1 text-sm text-secondary">{details.when}</p>
        {details.where ? <p className="text-sm text-secondary">{details.where}</p> : null}
        {details.lines.map((line) => (
          <p key={line} className="mt-1 text-sm text-charcoal">
            {line}
          </p>
        ))}
        {details.signUpUrl ? (
          <a
            href={details.signUpUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 inline-block font-display text-sm font-semibold text-primary-text underline"
          >
            Sign up
          </a>
        ) : null}
      </div>
    </div>
  );
}

/** One object for good, so the calendar does not draw the pop-up again on every render. */
export const CALENDAR_COMPONENTS = { eventModal: CalendarPopup };
