/**
 * Helpers for the typed "How long?" fields on the reservation page.
 * Members type hours and minutes; any whole number of minutes is allowed.
 */

/** Total minutes from the two fields, or null when nothing usable was typed. */
export function parseDurationMinutes(
  hoursText: string,
  minutesText: string,
): number | null {
  const h = hoursText.trim();
  const m = minutesText.trim();
  if (!h && !m) return null;
  const hours = h ? Number(h) : 0;
  const minutes = m ? Number(m) : 0;
  if (!Number.isFinite(hours) || hours < 0) return null;
  if (!Number.isInteger(minutes) || minutes < 0) return null;
  return Math.round(hours * 60) + minutes;
}

/** "2 hr 30 min", "45 min", "3 hr". */
export function formatMinutes(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h} hr`;
  return `${h} hr ${m} min`;
}

/**
 * Why the typed length can't be booked, or null when it can.
 * `maxMinutes` is the open time after the picked start, already capped at the
 * machine limit (`machineMaxHours`).
 */
export function durationProblem(
  total: number | null,
  maxMinutes: number,
  machineMaxHours: number,
): string | null {
  if (total == null || total <= 0) return "Enter how long you need the machine.";
  if (total <= maxMinutes) return null;
  if (total > machineMaxHours * 60) {
    return `This machine can be booked for up to ${machineMaxHours} hours at a time.`;
  }
  return `Only ${formatMinutes(maxMinutes)} is open from this start time.`;
}

/** The length filled in when a start time is picked: an hour, or less if that's all that's open. */
export function defaultDurationMinutes(maxMinutes: number): number {
  return Math.min(60, maxMinutes);
}

export function splitMinutes(total: number): { hours: string; minutes: string } {
  return {
    hours: String(Math.floor(total / 60)),
    minutes: String(total % 60),
  };
}
