import type { WishlistItem } from "./types";

/**
 * The wishlist's money goal: the meter on /wishlist and the Zeffy form people
 * give through. Kept as one site record (`wishlistFundraising:default`).
 *
 * Money only: items people buy and drop off show on the list as received,
 * not on the meter, so nothing is counted twice when donated cash buys an item.
 */
export interface WishlistFundraising {
  /** Goal in cents. 0 means "the core build": every core item, needed or received. */
  goalCents: number;
  /** Cash, checks and other gifts staff add by hand, in cents. */
  offlineCents: number;
  /**
   * The Zeffy donation form people give through: its public page or its edit
   * link from Zeffy's dashboard. Empty uses the site's general donation link.
   */
  donationUrl: string;
  /** The Zeffy campaign behind donationUrl, found by the hourly sync. */
  zeffyCampaignId: string | null;
  /** That campaign's public page on Zeffy, as Zeffy reports it. */
  zeffyPublicUrl: string | null;
  /** Everything given through that form so far, in cents, as of zeffyCheckedAt. */
  zeffyRaisedCents: number;
  zeffyCheckedAt: string | null;
  updatedAt: string | null;
}

/** The equipment donation form made for the wishlist in Zeffy (Dec 13). */
export const WISHLIST_ZEFFY_FORM_URL =
  "https://www.zeffy.com/en-US/o/donations/forms/edit?donationFormId=f2541d1a-9723-472f-bc7e-b01a68a65475";

export const DEFAULT_WISHLIST_FUNDRAISING: WishlistFundraising = {
  goalCents: 0,
  offlineCents: 0,
  donationUrl: WISHLIST_ZEFFY_FORM_URL,
  zeffyCampaignId: null,
  zeffyPublicUrl: null,
  zeffyRaisedCents: 0,
  zeffyCheckedAt: null,
  updatedAt: null,
};

function cents(value: unknown): number {
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** A missing or damaged field takes its default, one field at a time. */
export function normalizeWishlistFundraising(raw: unknown): WishlistFundraising {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    goalCents: cents(r.goalCents),
    offlineCents: cents(r.offlineCents),
    donationUrl: typeof r.donationUrl === "string" ? r.donationUrl.trim() : WISHLIST_ZEFFY_FORM_URL,
    zeffyCampaignId: text(r.zeffyCampaignId) || null,
    zeffyPublicUrl: text(r.zeffyPublicUrl) || null,
    zeffyRaisedCents: cents(r.zeffyRaisedCents),
    zeffyCheckedAt: text(r.zeffyCheckedAt) || null,
    updatedAt: text(r.updatedAt) || null,
  };
}

export interface WishlistFundraisingView {
  goalCents: number;
  /** True when staff set the goal; false when it is the core build total. */
  goalIsCustom: boolean;
  raisedCents: number;
  zeffyRaisedCents: number;
  offlineCents: number;
  /** 0–100, for the meter. */
  percent: number;
  /** Where the Donate button goes, or null when no form is set. */
  donateUrl: string | null;
  zeffyConnected: boolean;
  zeffyCheckedAt: string | null;
}

/** Every core item at full price, needed or received: the whole core build. */
export function coreBuildCents(items: Pick<WishlistItem, "tier" | "priceCents" | "qty">[]): number {
  return items
    .filter((i) => i.tier === "core")
    .reduce((sum, i) => sum + i.priceCents * i.qty, 0);
}

export function fundraisingView(
  fundraising: WishlistFundraising,
  items: Pick<WishlistItem, "tier" | "priceCents" | "qty">[],
  fallbackDonationUrl?: string | null,
): WishlistFundraisingView {
  const goalIsCustom = fundraising.goalCents > 0;
  const goalCents = goalIsCustom ? fundraising.goalCents : coreBuildCents(items);
  const raisedCents = fundraising.zeffyRaisedCents + fundraising.offlineCents;
  const percent =
    goalCents > 0 ? Math.min(100, Math.max(0, (raisedCents / goalCents) * 100)) : 0;
  const donateUrl =
    safeDonationUrl(fundraising.zeffyPublicUrl) ??
    (isZeffyDashboardUrl(fundraising.donationUrl) ? null : safeDonationUrl(fundraising.donationUrl)) ??
    safeDonationUrl(fallbackDonationUrl);
  return {
    goalCents,
    goalIsCustom,
    raisedCents,
    zeffyRaisedCents: fundraising.zeffyRaisedCents,
    offlineCents: fundraising.offlineCents,
    percent,
    donateUrl,
    zeffyConnected: Boolean(fundraising.zeffyCampaignId),
    zeffyCheckedAt: fundraising.zeffyCheckedAt,
  };
}

/** Only an https link; the example links in the starter data never show. */
export function safeDonationUrl(url: string | null | undefined): string | null {
  const u = text(url);
  if (!u || !/^https:\/\/[^\s<>"]+$/i.test(u)) return null;
  if (/example-the-box/i.test(u)) return null;
  return u;
}

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/** A link into Zeffy's staff dashboard (like a form's edit page), which donors can't use. */
export function isZeffyDashboardUrl(url: string | null | undefined): boolean {
  const u = text(url);
  if (!u) return false;
  try {
    const parsed = new URL(u);
    if (!/(^|\.)zeffy\.com$/i.test(parsed.hostname)) return false;
    return /^\/([a-z]{2}(-[a-z]{2})?\/)?o\//i.test(parsed.pathname);
  } catch {
    return false;
  }
}

/** The form id in a Zeffy link: the donationFormId of an edit link, or an id in the path. */
export function zeffyFormIdFromUrl(url: string | null | undefined): string | null {
  const u = text(url);
  if (!u) return null;
  try {
    const parsed = new URL(u);
    for (const key of ["donationFormId", "formId", "campaignId"]) {
      const v = parsed.searchParams.get(key);
      if (v && UUID.test(v)) return v.match(UUID)![0].toLowerCase();
    }
    const inPath = parsed.pathname.match(UUID);
    return inPath ? inPath[0].toLowerCase() : null;
  } catch {
    return null;
  }
}

/** Same page, whatever the language prefix, query or trailing slash. */
export function normalizeZeffyUrl(url: string | null | undefined): string {
  const u = text(url).toLowerCase();
  if (!u) return "";
  try {
    const parsed = new URL(u);
    const path = parsed.pathname
      .replace(/^\/[a-z]{2}(-[a-z]{2})?\//, "/")
      .replace(/\/+$/, "");
    return `${parsed.hostname.replace(/^www\./, "")}${path}`;
  } catch {
    return u.replace(/[?#].*$/, "").replace(/\/+$/, "");
  }
}

/** The campaign whose page is the donation form staff linked. */
export function findDonationCampaign<T extends { id: string; url?: string | null }>(
  campaigns: T[],
  donationUrl: string,
): T | null {
  const formId = zeffyFormIdFromUrl(donationUrl);
  if (formId) {
    const byId = campaigns.find((c) => c.id.toLowerCase() === formId);
    if (byId) return byId;
  }
  if (isZeffyDashboardUrl(donationUrl)) return null;
  const want = normalizeZeffyUrl(donationUrl);
  if (!want) return null;
  return campaigns.find((c) => normalizeZeffyUrl(c.url) === want) ?? null;
}

const SUCCEEDED = new Set(["succeeded", "completed", "paid", "success"]);

/** Total of the payments that went through, in cents. */
export function sumSucceededPayments(
  payments: Array<{ id: string; amount: number; status?: string | null }>,
): number {
  const seen = new Set<string>();
  let total = 0;
  for (const p of payments) {
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    const status = p.status?.trim().toLowerCase() ?? "";
    if (status && !SUCCEEDED.has(status)) continue;
    total += cents(p.amount);
  }
  return total;
}

export interface WishlistFundraisingInput {
  goalCents: number;
  offlineCents: number;
  donationUrl: string;
}

/** Check what staff typed; throws a plain message on the first bad value. */
export function applyFundraisingInput(
  current: WishlistFundraising,
  input: WishlistFundraisingInput,
  now: string,
): WishlistFundraising {
  const goal = Math.round(Number(input.goalCents));
  if (!Number.isFinite(goal) || goal < 0 || goal > 10_000_000_00) {
    throw new Error("Enter a goal of zero or more. Zero uses the core build total.");
  }
  const offline = Math.round(Number(input.offlineCents));
  if (!Number.isFinite(offline) || offline < 0 || offline > 10_000_000_00) {
    throw new Error("Enter the cash and checks given as zero or more.");
  }
  const url = text(input.donationUrl);
  if (url && (url.length > 1000 || !/^https:\/\/[^\s<>"]+$/i.test(url))) {
    throw new Error("The donation link must be a web address that starts with https://");
  }
  const sameForm =
    normalizeZeffyUrl(url) === normalizeZeffyUrl(current.donationUrl) &&
    zeffyFormIdFromUrl(url) === zeffyFormIdFromUrl(current.donationUrl);
  return {
    ...current,
    goalCents: goal,
    offlineCents: offline,
    donationUrl: url,
    // A new form starts its own count at the next sync.
    zeffyCampaignId: sameForm ? current.zeffyCampaignId : null,
    zeffyPublicUrl: sameForm ? current.zeffyPublicUrl : null,
    zeffyRaisedCents: sameForm ? current.zeffyRaisedCents : 0,
    zeffyCheckedAt: sameForm ? current.zeffyCheckedAt : null,
    updatedAt: now,
  };
}
