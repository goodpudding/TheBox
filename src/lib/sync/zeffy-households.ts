import { isHouseholdItem } from "@/lib/zeffy/household-payment";
import type { DataProvider } from "@/lib/data/provider";
import type { ZeffyCampaign, ZeffyPayment } from "@/lib/zeffy/types";

/**
 * Passes every payment for family on to the household it belongs to. The
 * provider keeps each one once, and drops one that was refunded. A payment
 * from someone who is on nobody's list yet is looked at again next hour.
 */
export async function syncHouseholdPayments(
  openProvider: () => Promise<Pick<DataProvider, "applyZeffyMembershipPayment">>,
  payments: ZeffyPayment[],
  campaigns: ZeffyCampaign[],
): Promise<void> {
  const byId = new Map(campaigns.map((campaign) => [campaign.id, campaign]));
  let provider: Pick<DataProvider, "applyZeffyMembershipPayment"> | null = null;
  // Oldest first, so a renewal finds the household its first payment made.
  for (const payment of [...payments].sort((a, b) => a.created - b.created)) {
    const items = (payment.items ?? []).filter(isHouseholdItem);
    const campaign = byId.get(payment.campaign_id);
    if (items.length === 0 || !campaign) continue;
    try {
      provider ??= await openProvider();
      await provider.applyZeffyMembershipPayment({
        ...payment,
        campaign_category: campaign.category ?? payment.campaign_category,
        items,
      });
    } catch (err) {
      provider = null;
      console.error(
        JSON.stringify({
          zeffyHousehold: payment.id,
          error: err instanceof Error ? err.name : "unknown",
        }),
      );
    }
  }
}
