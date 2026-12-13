import { prisma } from "@/lib/db";
import { listAllZeffyCampaigns, listAllZeffyPayments } from "@/lib/zeffy/client";
import { isZeffyConfigured } from "@/lib/zeffy/config";
import {
  findDonationCampaign,
  normalizeWishlistFundraising,
  safeDonationUrl,
  sumSucceededPayments,
  type WishlistFundraising,
} from "@/lib/data/fundraising";

const RECORD_ID = "wishlistFundraising:default";
const COLLECTION = "wishlistFundraising";

export interface WishlistDonationSyncDeps {
  load(): Promise<{ fundraising: WishlistFundraising; fallbackUrl: string | null }>;
  save(next: WishlistFundraising): Promise<void>;
  listCampaigns(): Promise<Array<{ id: string; url?: string | null }>>;
  listPayments(campaignId: string): Promise<
    Array<{ id: string; amount: number; status?: string | null }>
  >;
}

export type WishlistDonationSyncResult =
  | { status: "counted"; campaignId: string; raisedCents: number }
  | { status: "skipped"; reason: "no_form" | "form_not_found" | "zeffy_not_configured" };

/**
 * Count what has come in through the wishlist's Zeffy donation form, so the
 * meter on /wishlist fills on its own. Runs with the hourly class sync.
 */
export async function syncWishlistDonationsWith(
  deps: WishlistDonationSyncDeps,
  now = new Date(),
): Promise<WishlistDonationSyncResult> {
  const { fundraising, fallbackUrl } = await deps.load();
  const formUrl = safeDonationUrl(fundraising.donationUrl) ?? safeDonationUrl(fallbackUrl);
  if (!formUrl) return { status: "skipped", reason: "no_form" };

  // Look the form up every run, so its public page stays current.
  const campaigns = await deps.listCampaigns();
  const campaign =
    (fundraising.zeffyCampaignId
      ? campaigns.find((c) => c.id === fundraising.zeffyCampaignId)
      : null) ?? findDonationCampaign(campaigns, formUrl);
  const campaignId = campaign?.id ?? fundraising.zeffyCampaignId;
  if (!campaignId) {
    return { status: "skipped", reason: "form_not_found" };
  }
  const raisedCents = sumSucceededPayments(await deps.listPayments(campaignId));
  await deps.save({
    ...fundraising,
    zeffyCampaignId: campaignId,
    zeffyPublicUrl: safeDonationUrl(campaign?.url) ?? fundraising.zeffyPublicUrl,
    zeffyRaisedCents: raisedCents,
    zeffyCheckedAt: now.toISOString(),
  });
  return { status: "counted", campaignId, raisedCents };
}

export async function syncWishlistDonations(
  now = new Date(),
): Promise<WishlistDonationSyncResult> {
  if (!isZeffyConfigured()) {
    return { status: "skipped", reason: "zeffy_not_configured" };
  }
  return syncWishlistDonationsWith(
    {
      async load() {
        const row = await prisma.siteRecord.findUnique({ where: { id: RECORD_ID } });
        let raw: unknown = null;
        try {
          raw = row ? JSON.parse(row.data) : null;
        } catch {
          raw = null;
        }
        const settings = await prisma.orgSettings.findUnique({ where: { id: "default" } });
        return {
          fundraising: normalizeWishlistFundraising(raw),
          fallbackUrl: settings?.donationUrl ?? null,
        };
      },
      async save(next) {
        await prisma.siteRecord.upsert({
          where: { id: RECORD_ID },
          create: { id: RECORD_ID, collection: COLLECTION, data: JSON.stringify(next) },
          update: { data: JSON.stringify(next) },
        });
      },
      listCampaigns: () => listAllZeffyCampaigns(),
      listPayments: (campaignId) => listAllZeffyPayments({ campaignId }),
    },
    now,
  );
}
