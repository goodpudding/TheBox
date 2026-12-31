/**
 * A member who said they are under 18 at the waiver step. They cannot sign
 * for themselves. A parent signs, either from a link the member has emailed
 * to them or on paper at the makerspace, where staff record it. Only then
 * does the member have a current waiver, which every machine, desk, booking
 * and reservation already asks for.
 *
 * No age or birth date is kept, only that a parent has to sign.
 */
export interface ParentWaiverRow {
  /** The member's id: one row each. */
  id: string;
  saidAt: string;
  /** Set when staff find they are 18 or older after all. They then sign for themselves. */
  clearedAt: string | null;
  /** The latest link emailed to a parent. A new one replaces it. */
  ask?: ParentAsk | null;
}

export interface ParentAsk {
  email: string;
  /** SHA-256 of the token. The token itself is only in the email. */
  tokenHash: string;
  sentAt: string;
  expiresAt: string;
  /** How many have been emailed for this member. */
  sent: number;
}

export const PARENT_LINK_DAYS = 14;
/** After this many, the parent signs at the makerspace. It keeps the form from flooding anyone. */
export const PARENT_LINKS_MAX = 6;

/** Whether a parent has to sign for this member. */
export function needsParentToSign(rows: ParentWaiverRow[], userId: string): boolean {
  return rows.some((row) => row.id === userId && !row.clearedAt);
}

/** Where the emailed link points. */
export function parentWaiverPath(memberId: string, token: string): string {
  return `/parent-waiver?${new URLSearchParams({ m: memberId, token })}`;
}
