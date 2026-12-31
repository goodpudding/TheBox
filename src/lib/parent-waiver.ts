/**
 * A member who said they are under 18 at the waiver step. They cannot sign
 * for themselves: a parent signs the paper waiver at the makerspace, and
 * staff record that. Only then does the member have a current waiver, which
 * every machine, desk, booking and reservation already asks for.
 *
 * No age or birth date is kept, only that a parent has to sign.
 */
export interface ParentWaiverRow {
  /** The member's id: one row each. */
  id: string;
  saidAt: string;
  /** Set when staff find they are 18 or older after all. They then sign for themselves. */
  clearedAt: string | null;
}

/** Whether a parent has to sign for this member. */
export function needsParentToSign(rows: ParentWaiverRow[], userId: string): boolean {
  return rows.some((row) => row.id === userId && !row.clearedAt);
}
