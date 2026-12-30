import type { User } from "@/lib/data/types";
import { isStillAhead } from "@/lib/time-window";

/**
 * The discount code members type at Zeffy checkout to get the member price on
 * a class. Everyone shares one code. Staff make it on Zeffy, then type it
 * under Admin → Settings. It is one SiteRecord row (`memberClassCode:default`).
 *
 * This repository is public. The real code lives only in the database: never
 * put it in code, fixtures, tests or a migration.
 *
 * Not to be confused with redemption codes (src/lib/redemption-code.ts), the
 * one-time gift codes staff make under Admin → Codes.
 */
export interface MemberClassCode {
  /** Empty when there is none: members are then shown nothing. */
  code: string;
  updatedAt: string | null;
}

export const NO_MEMBER_CLASS_CODE: MemberClassCode = { code: "", updatedAt: null };

const CODE_MAX = 40;

/** What is stored, or no code when the row is missing or damaged. */
export function normalizeMemberClassCode(raw: unknown): MemberClassCode {
  if (!raw || typeof raw !== "object") return { ...NO_MEMBER_CLASS_CODE };
  const { code, updatedAt } = raw as Record<string, unknown>;
  return {
    code: typeof code === "string" ? code : "",
    updatedAt: typeof updatedAt === "string" ? updatedAt : null,
  };
}

/** What staff typed, checked. Empty means no code. Throws a sentence staff can act on. */
export function checkedMemberClassCode(input: unknown): string {
  const code = typeof input === "string" ? input.trim() : "";
  if (!code) return "";
  if (code.length > CODE_MAX) {
    throw new Error(`The code is too long (${CODE_MAX} characters at most).`);
  }
  if (!/^[A-Za-z0-9_-]+$/.test(code)) {
    throw new Error("Use only letters, numbers and dashes in the code, with no spaces.");
  }
  return code;
}

/**
 * Who may be given the code: an active membership that has not run out. A day
 * pass also makes an account active, with no end date, but it is not a
 * membership.
 */
export function mayHaveMemberClassCode(user: User | null, now: number): boolean {
  if (!user || user.deletedAt || user.status !== "active") return false;
  if (user.tier === "day") return false;
  // The hourly job marks an ended membership lapsed. Do not wait for it.
  return !user.membershipEndsAt || isStillAhead(user.membershipEndsAt, now);
}
