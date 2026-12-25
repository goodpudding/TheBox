import type { ClassSessionView } from "@/lib/data";

/**
 * How a class reads to a visitor who may want to sign up. The home page and
 * the Events page share these, so a class says the same thing on both.
 */

const TIME_ZONE = "America/Los_Angeles";

/** Where to buy a ticket, while there are tickets to buy. */
export function registerUrl(
  session: Pick<ClassSessionView, "salesClosed" | "zeffyUrl">,
): string | null {
  return session.salesClosed ? null : (session.zeffyUrl ?? null);
}

/** What the public sees about room in a class. Null when it is not known. */
export function sessionSeatsLabel(
  session: Pick<ClassSessionView, "salesClosed" | "spotsRemaining" | "waitlistCount">,
): string | null {
  if (session.salesClosed) return "Sign-ups closed";
  if (session.spotsRemaining === null) return null;
  if (session.spotsRemaining > 0) {
    return `${session.spotsRemaining} spot${session.spotsRemaining === 1 ? "" : "s"} left`;
  }
  if (session.waitlistCount > 0) {
    return `Full · ${session.waitlistCount} on waitlist`;
  }
  return "Full · join waitlist";
}

/** Pieces of a class day as the shop's calendar has it, wherever the reader is. */
export function shopDayParts(iso: string): { weekday: string; month: string; day: string } {
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Date(iso).toLocaleDateString("en-US", { timeZone: TIME_ZONE, ...options });
  return {
    weekday: part({ weekday: "short" }),
    month: part({ month: "short" }),
    day: part({ day: "numeric" }),
  };
}

/** "Sun, Dec 27". */
export function classDayLabel(iso: string): string {
  const { weekday, month, day } = shopDayParts(iso);
  return `${weekday}, ${month} ${day}`;
}

/** "2:00 – 4:00 PM", "11:00 AM – 2:00 PM", on the shop's clock. */
export function classHoursLabel(startsAt: string, endsAt: string): string {
  const time = (iso: string) =>
    new Date(iso)
      .toLocaleTimeString("en-US", {
        timeZone: TIME_ZONE,
        hour: "numeric",
        minute: "2-digit",
      })
      // Some browsers put a narrow no-break space before AM and PM.
      .replace(/\s/g, " ");
  const start = time(startsAt);
  const end = time(endsAt);
  const sameHalf = start.slice(-2) === end.slice(-2);
  return `${sameHalf ? start.slice(0, -3) : start} – ${end}`;
}

/** "Sun, Dec 27 · 2:00 – 4:00 PM". */
export function classTimeLabel(startsAt: string, endsAt: string): string {
  return `${classDayLabel(startsAt)} · ${classHoursLabel(startsAt, endsAt)}`;
}
