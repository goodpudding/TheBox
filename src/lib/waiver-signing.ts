/**
 * What is kept of each waiver signature besides the signature row itself:
 * the exact text that was on the page, and who signed for whom. Staff can fix
 * a typo in the waiver without a new version, so the version alone does not
 * say what someone agreed to.
 */

export type WaiverSigner = "self" | "parent_online" | "parent_paper";

/** One wording of the waiver that somebody signed. Never changed once kept. */
export interface WaiverText {
  id: string;
  version: string;
  title: string;
  html: string;
  savedAt: string;
}

export interface WaiverSigning {
  /** The id of the WaiverSignature this belongs to. */
  id: string;
  textId: string;
  signer: WaiverSigner;
  /** The three below are filled in when a parent signed. */
  minorName: string | null;
  guardianName: string | null;
  guardianPhone: string | null;
  guardianEmail: string | null;
}

/** What staff see next to a signature. */
export interface WaiverRecord extends WaiverSigning {
  text: WaiverText | null;
}

export async function waiverText(
  page: { version: string; title: string; html: string },
  now: string,
): Promise<WaiverText> {
  const bytes = new TextEncoder().encode(`${page.title}\n${page.html}`);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const hash = [...digest.slice(0, 10)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return {
    id: `${page.version}-${hash}`,
    version: page.version,
    title: page.title,
    html: page.html,
    savedAt: now,
  };
}

/** One signature per member and version, however many times it is sent. */
export function parentSignatureId(userId: string, version: string): string {
  return `ws-parent-${userId}-${version}`;
}

/** The name on a signature a parent gave, as waiver histories show it. */
export function parentSignatureName(guardianName: string, where: "online" | "on paper"): string {
  return `${guardianName} (parent, ${where})`;
}

export const WAIVER_CHANGED =
  "The waiver changed while you were reading. Reload the page to see the new one.";
