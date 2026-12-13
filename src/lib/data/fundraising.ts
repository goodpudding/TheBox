import type { WishlistItem } from "./types";

/**
 * The wishlist's money goal: the meter on /wishlist and the Zeffy form people
 * give through. Kept as one site record (`wishlistFundraising:default`).
 *
 * Money only: items people buy and drop off show on the list as received,
 * not on the meter, so nothing is counted twice when donated cash buys an item.
 */
/**
 * One thing donated money pays for besides the equipment list, like a
 * sponsored membership for a local artist. Shown under the meter.
 */
export interface FundUse {
  id: string;
  title: string;
  /** One line on what each one covers, e.g. "One year of Unlimited for one artist." */
  detail: string;
  qty: number;
  /** Price of one, in cents. */
  unitCents: number;
}

export const MAX_FUND_USES = 20;

/**
 * Starter sponsorships (Dec 13): 5 Unlimited and 10 Maker memberships for local
 * artists, six months each, at the monthly /join rates that day (Unlimited $120,
 * Maker $40). Matches the Zeffy equipment form. Staff edit or remove these in Admin.
 */
export const DEFAULT_FUND_USES: FundUse[] = [
  {
    id: "unlimited-artists",
    title: "Unlimited memberships for local artists",
    detail: "Six months of Unlimited membership for one artist.",
    qty: 5,
    unitCents: 120_00 * 6,
  },
  {
    id: "maker-artists",
    title: "Maker memberships for local artists",
    detail: "Six months of Maker membership for one artist.",
    qty: 10,
    unitCents: 40_00 * 6,
  },
];

export interface WishlistFundraising {
  /**
   * Goal in cents. 0 means the core items still needed plus everything under
   * "where the money goes".
   */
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
  /** What the money pays for besides equipment. */
  uses: FundUse[];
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
  uses: DEFAULT_FUND_USES.map((u) => ({ ...u })),
};

function cents(value: unknown): number {
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function normalizeFundUses(raw: unknown): FundUse[] {
  if (!Array.isArray(raw)) return DEFAULT_FUND_USES.map((u) => ({ ...u }));
  const out: FundUse[] = [];
  for (const item of raw.slice(0, MAX_FUND_USES)) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const title = text(r.title);
    const qty = Math.round(Number(r.qty));
    if (!title || !Number.isFinite(qty) || qty < 1) continue;
    out.push({
      id: text(r.id) || `use-${out.length + 1}`,
      title,
      detail: text(r.detail),
      qty,
      unitCents: cents(r.unitCents),
    });
  }
  return out;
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
    uses: normalizeFundUses(r.uses),
  };
}

export interface FundUseView extends FundUse {
  totalCents: number;
}

export interface WishlistFundraisingView {
  goalCents: number;
  /** True when staff set the goal; false when it is the full list's total. */
  goalIsCustom: boolean;
  /** The core build: the core items still needed. */
  equipmentCents: number;
  /** What the money pays for besides equipment, with each line's total. */
  uses: FundUseView[];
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

/**
 * The core items still needed, at full price: the same "core build" figure the
 * wish list shows at the top. An item without a status counts as needed.
 */
export function coreBuildCents(
  items: Array<Pick<WishlistItem, "tier" | "priceCents" | "qty"> & { status?: WishlistItem["status"] }>,
): number {
  return items
    .filter((i) => i.tier === "core" && (i.status ?? "needed") === "needed")
    .reduce((sum, i) => sum + i.priceCents * i.qty, 0);
}

export function fundraisingView(
  fundraising: WishlistFundraising,
  items: Array<Pick<WishlistItem, "tier" | "priceCents" | "qty"> & { status?: WishlistItem["status"] }>,
  fallbackDonationUrl?: string | null,
): WishlistFundraisingView {
  const goalIsCustom = fundraising.goalCents > 0;
  const equipmentCents = coreBuildCents(items);
  const uses = fundraising.uses.map((u) => ({ ...u, totalCents: u.unitCents * u.qty }));
  const usesCents = uses.reduce((sum, u) => sum + u.totalCents, 0);
  const goalCents = goalIsCustom ? fundraising.goalCents : equipmentCents + usesCents;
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
    equipmentCents,
    uses,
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
  /** Leave out to keep the current list. */
  uses?: Array<Omit<FundUse, "id"> & { id?: string }>;
}

function checkFundUses(input: NonNullable<WishlistFundraisingInput["uses"]>): FundUse[] {
  if (input.length > MAX_FUND_USES) {
    throw new Error(`Keep "where the money goes" to ${MAX_FUND_USES} lines or fewer.`);
  }
  const used = new Set<string>();
  return input.map((u, i) => {
    const title = text(u.title);
    if (!title || title.length > 120) {
      throw new Error(`Line ${i + 1} needs a name of 120 characters or fewer.`);
    }
    const detail = text(u.detail);
    if (detail.length > 300) {
      throw new Error(`Keep the note on line ${i + 1} to 300 characters or fewer.`);
    }
    const qty = Math.round(Number(u.qty));
    if (!Number.isFinite(qty) || qty < 1 || qty > 999) {
      throw new Error(`Line ${i + 1} needs a quantity from 1 to 999.`);
    }
    const unit = Math.round(Number(u.unitCents));
    if (!Number.isFinite(unit) || unit < 0 || unit > 10_000_000_00) {
      throw new Error(`Line ${i + 1} needs a price of zero or more.`);
    }
    let id = text(u.id) || `use-${i + 1}`;
    while (used.has(id)) id = `${id}-${i + 1}`;
    used.add(id);
    return { id, title, detail, qty, unitCents: unit };
  });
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
  const uses = input.uses ? checkFundUses(input.uses) : current.uses;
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
    uses,
    updatedAt: now,
  };
}
