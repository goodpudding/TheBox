/**
 * A member's name as it may stand in an email to someone else. People type
 * their own names, so one that could carry a link or a message is left out.
 */
export function plainName(name: string): string | null {
  const text = name.replace(/\s+/g, " ").trim();
  return /^[\p{L}\p{M}' ’-]{1,60}$/u.test(text) ? text : null;
}
