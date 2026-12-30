"use client";

import Link from "next/link";
import { EventCover } from "@/components/event-photos";
import { Button } from "@/components/ui/button";
import {
  classHoursLabel,
  classTimeLabel,
  registerUrl,
  sessionSeatsLabel,
  shopDayParts,
} from "@/lib/class-signup";
import type { ClassSessionView } from "@/lib/data";
import { classPhotoKey, type EventPhotoMap } from "@/lib/event-photos";

/** The next few classes, each with its own way to sign up. */
export function UpcomingEvents({
  sessions,
  photos,
}: {
  sessions: ClassSessionView[];
  photos: EventPhotoMap;
}) {
  return (
    <ul className="divide-y divide-border border-y border-border">
      {sessions.map((session) => {
        const { weekday, month, day } = shopDayParts(session.startsAt);
        const url = registerUrl(session);
        const full = session.spotsRemaining === 0;
        const name = `${session.title}, ${classTimeLabel(session.startsAt, session.endsAt)}`;
        return (
          <li
            key={session.id}
            className="grid grid-cols-[3.25rem_1fr] items-center gap-x-4 gap-y-3 py-4 sm:grid-cols-[4rem_1fr_auto] sm:gap-x-6"
          >
            <div className="self-start text-center font-display sm:self-center">
              <p className="text-xs font-semibold uppercase tracking-wider text-primary-text">
                {weekday}
              </p>
              <p className="text-2xl font-semibold leading-tight text-brown">{day}</p>
              <p className="text-xs font-medium text-secondary">{month}</p>
            </div>
            <div className="min-w-0 sm:flex sm:items-center sm:gap-5">
              <EventCover
                photos={photos.get(classPhotoKey(session))}
                title={session.title}
                className="mb-3 w-full max-w-72 sm:mb-0 sm:w-36 sm:shrink-0"
              />
              <div className="min-w-0">
              <h3 className="font-display text-lg font-semibold leading-snug text-brown">
                {session.title}
              </h3>
              <p className="mt-1 font-display text-sm text-secondary">
                {[
                  classHoursLabel(session.startsAt, session.endsAt),
                  session.priceText,
                  sessionSeatsLabel(session),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              </div>
            </div>
            {session.salesClosed ? null : (
              <div className="col-start-2 sm:col-start-3">
                {url && !full ? (
                  <Button asChild>
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Sign up for ${name}`}
                    >
                      Sign up
                    </a>
                  </Button>
                ) : (
                  <Button asChild variant="outline">
                    <Link href="/login" aria-label={`Sign in to book ${name}`}>
                      {full ? "Join waitlist" : "Sign in to book"}
                    </Link>
                  </Button>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
