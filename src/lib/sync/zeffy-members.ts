import { syncHouseholdPayments } from "@/lib/sync/zeffy-households";
import type { DataProvider } from "@/lib/data/provider";
import type { AuditEvent, User } from "@/lib/data/types";
import { extractBuyerEmail } from "@/lib/zeffy/apply-payment";
import {
  getZeffyCampaign,
  listAllZeffyCampaigns,
  listAllZeffyPayments,
} from "@/lib/zeffy/client";
import { isBoughtMembership } from "@/lib/zeffy/apply-membership";
import { isZeffyConfigured } from "@/lib/zeffy/config";
import {
  inferMembershipTier,
  isMembershipCampaign,
  isMembershipPayment,
} from "@/lib/zeffy/memberships";
import type { ZeffyCampaign, ZeffyPayment, ZeffyPaymentItem } from "@/lib/zeffy/types";

/** Why a membership payment changed nobody. Only ever counted, never tied to a name. */
export type LeftOut =
  | "not_paid"
  | "refunded_or_disputed"
  | "not_bought_online"
  | "free"
  | "add_on_or_gift"
  | "no_email"
  | "end_unknown"
  | "ended"
  | "older_payment"
  | "already_counted"
  | "staff_account"
  | "suspended_or_removed"
  | "changed_since";

export interface MemberSyncCounts {
  status: "checked";
  added: number;
  updated: number;
  failed: number;
  leftOut: Partial<Record<LeftOut, number>>;
}

export type MemberSyncResult =
  | MemberSyncCounts
  | { status: "skipped"; reason: "zeffy_not_configured" };

/** The longest membership Zeffy sells is a year. Two days over covers time zones. */
const PAYMENT_DAYS = 367;

/** Adds months the way a bill does: Jan 31 plus one month is the end of February. */
function addMonths(from: Date, months: number): Date {
  const to = new Date(from);
  to.setUTCDate(1);
  to.setUTCMonth(to.getUTCMonth() + months);
  const lastDay = new Date(
    Date.UTC(to.getUTCFullYear(), to.getUTCMonth() + 1, 0),
  ).getUTCDate();
  to.setUTCDate(Math.min(from.getUTCDate(), lastDay));
  return to;
}

function monthsIn(text: string | null | undefined): number | null {
  const t = (text ?? "").toLowerCase();
  if (/annual|year/.test(t)) return 12;
  if (/month/.test(t)) return 1;
  return null;
}

/**
 * When the time a payment bought runs out, or null when Zeffy does not say.
 *
 * Zeffy gives an end only for a card that renews by itself. Otherwise the
 * length comes from how often it renews, or from the name of the plan
 * ("Maker – Annual"). With two answers the earlier one counts, so a doubt
 * never makes a membership longer.
 */
export function paidUntil(payment: ZeffyPayment, item: ZeffyPaymentItem | null): Date | null {
  if (!payment.created) return null;
  const months =
    monthsIn(payment.recurring?.interval) ??
    monthsIn(item?.recurrence_interval) ??
    monthsIn(item?.rate_title);
  const ends: number[] = [];
  if (months) ends.push(addMonths(new Date(payment.created * 1000), months).getTime());
  if (payment.recurring?.current_period_end) {
    ends.push(payment.recurring.current_period_end * 1000);
  }
  return ends.length > 0 ? new Date(Math.min(...ends)) : null;
}

/** The membership inside a payment: not an add-on, a gift or a donation. */
function membershipItem(
  payment: ZeffyPayment,
  campaign: ZeffyCampaign | undefined,
): ZeffyPaymentItem | null {
  if (/\bgift/i.test(campaign?.title ?? "")) return null;
  const addOns = new Set(
    (campaign?.rates ?? []).filter((rate) => rate.is_add_on).map((rate) => rate.id),
  );
  return (
    (payment.items ?? []).find((item) => {
      if (item.type !== "ticket" || !item.rate_title) return false;
      if (item.rate_id && addOns.has(item.rate_id)) return false;
      if (/\bgift/i.test(item.rate_title)) return false;
      return inferMembershipTier(item.rate_title, item.amount) !== "household_addon";
    }) ?? null
  );
}

export interface RunningMembership {
  email: string;
  /** The payment with only its membership left in it. */
  payment: ZeffyPayment;
}

/** One running membership per email: the newest payment whose time is not up. */
export function runningMemberships(
  payments: ZeffyPayment[],
  campaigns: ZeffyCampaign[],
  now: Date,
): { running: RunningMembership[]; leftOut: MemberSyncCounts["leftOut"] } {
  const byId = new Map(campaigns.map((campaign) => [campaign.id, campaign]));
  const newest = new Map<string, RunningMembership>();
  const leftOut: MemberSyncCounts["leftOut"] = {};
  const leave = (why: LeftOut) => {
    leftOut[why] = (leftOut[why] ?? 0) + 1;
  };

  for (const payment of payments) {
    const campaign = byId.get(payment.campaign_id);
    if (!campaign && !isMembershipPayment(payment)) continue;

    if ((payment.status ?? "").toLowerCase() !== "succeeded") {
      leave("not_paid");
      continue;
    }
    if ((payment.refund_status ?? "none") !== "none" || payment.dispute) {
      leave("refunded_or_disputed");
      continue;
    }
    // Typed in or loaded from a file by staff. Zeffy does not pass on when
    // such a membership ends, and it is dated the day it was entered.
    if ((payment.type ?? "online") !== "online") {
      leave("not_bought_online");
      continue;
    }
    const email = extractBuyerEmail(payment);
    if (!email) {
      leave("no_email");
      continue;
    }
    const item = membershipItem(payment, campaign);
    if (!item) {
      leave("add_on_or_gift");
      continue;
    }
    if (!isBoughtMembership({ ...payment, items: [item] })) {
      leave("free");
      continue;
    }
    const until = paidUntil(payment, item);
    if (!until) {
      leave("end_unknown");
      continue;
    }
    if (until.getTime() <= now.getTime()) {
      leave("ended");
      continue;
    }

    const other = newest.get(email);
    if (other) leave("older_payment");
    if (other && other.payment.created >= payment.created) continue;
    newest.set(email, {
      email,
      payment: {
        ...payment,
        campaign_category: campaign?.category ?? payment.campaign_category,
        items: [item],
      },
    });
  }
  return { running: [...newest.values()], leftOut };
}

function changesMembership(event: AuditEvent): boolean {
  if (event.action === "status_changed") return true;
  if (event.action !== "member_updated") return false;
  const changed = (event.metadata ?? {}) as Record<string, unknown>;
  return "tier" in changed || "shopAccess" in changed || "membershipEndsAt" in changed;
}

/** Why this person's account must stay as it is, or null when the payment counts. */
export function reasonToLeave(
  user: User,
  events: AuditEvent[],
  payment: ZeffyPayment,
): LeftOut | null {
  if (user.deletedAt || user.status === "suspended") return "suspended_or_removed";
  // Staff and admins look after their own accounts, by hand.
  if (user.role !== "member") return "staff_account";
  const paidAt = payment.created * 1000;
  const since = events.filter(
    (e) => e.subjectUserId === user.id && new Date(e.occurredAt).getTime() >= paidAt,
  );
  if (since.some(changesMembership)) return "changed_since";
  // A code used after the payment gave them an end date that still holds.
  if (user.status === "active" && since.some((e) => e.action === "code_redeemed")) {
    return "changed_since";
  }
  return null;
}

export interface MemberSyncDeps {
  listCampaigns(): Promise<ZeffyCampaign[]>;
  getCampaign(id: string): Promise<ZeffyCampaign>;
  listPayments(createdGte: number): Promise<ZeffyPayment[]>;
  /** A provider that starts from the database as it is now and saves to it. */
  openProvider(): Promise<
    Pick<
      DataProvider,
      "adminListMembers" | "adminListAuditEvents" | "applyZeffyMembershipPayment"
    >
  >;
}

/**
 * Gives everyone whose Zeffy membership is running an active account.
 *
 * It only adds and renews. It never ends a membership, never changes a role,
 * touches no class booking and sends no email.
 */
export async function syncZeffyMembersWith(
  deps: MemberSyncDeps,
  now = new Date(),
): Promise<MemberSyncCounts> {
  const campaigns: ZeffyCampaign[] = [];
  for (const campaign of (await deps.listCampaigns()).filter(isMembershipCampaign)) {
    // The list leaves out the rates, and those say which one is an add-on.
    campaigns.push(
      campaign.rates?.length ? campaign : await deps.getCampaign(campaign.id),
    );
  }
  const payments = await deps.listPayments(
    Math.floor(now.getTime() / 1000) - PAYMENT_DAYS * 24 * 60 * 60,
  );
  const { running, leftOut } = runningMemberships(payments, campaigns, now);
  const counts: MemberSyncCounts = {
    status: "checked",
    added: 0,
    updated: 0,
    failed: 0,
    leftOut,
  };
  const leave = (why: LeftOut) => {
    leftOut[why] = (leftOut[why] ?? 0) + 1;
  };

  await syncHouseholdPayments(deps.openProvider, payments, campaigns);

  let provider: Awaited<ReturnType<MemberSyncDeps["openProvider"]>> | null = null;
  for (const { email, payment } of running) {
    try {
      provider ??= await deps.openProvider();
      const events = await provider.adminListAuditEvents();
      const counted = events.some(
        (e) =>
          e.action === "membership_applied_zeffy" &&
          (e.metadata as { paymentId?: string } | undefined)?.paymentId === payment.id,
      );
      if (counted) {
        leave("already_counted");
        continue;
      }
      const user = (await provider.adminListMembers()).find(
        (u) => u.email.toLowerCase() === email,
      );
      const why = user ? reasonToLeave(user, events, payment) : null;
      if (why) {
        leave(why);
        continue;
      }
      const result = await provider.applyZeffyMembershipPayment(payment, undefined, {
        createIfMissing: true,
      });
      if (result.status !== "applied") leave("already_counted");
      else if (result.created) counts.added += 1;
      else counts.updated += 1;
    } catch (err) {
      // One person's trouble must not stop the rest. Start again from the
      // database, because this copy may hold a change that was not saved.
      counts.failed += 1;
      provider = null;
      console.error(
        JSON.stringify({
          zeffyMember: payment.id,
          error: err instanceof Error ? err.name : "unknown",
        }),
      );
    }
  }
  return counts;
}

export async function syncZeffyMembers(now = new Date()): Promise<MemberSyncResult> {
  if (!isZeffyConfigured()) return { status: "skipped", reason: "zeffy_not_configured" };
  return syncZeffyMembersWith(
    {
      listCampaigns: () => listAllZeffyCampaigns(),
      getCampaign: (id) => getZeffyCampaign(id),
      listPayments: (createdGte) => listAllZeffyPayments({ createdGte }),
      async openProvider() {
        // Loaded only when there is someone to look at. The cron always runs
        // against the database, so this never falls back to the demo data.
        const { createPrismaDataProvider } = await import("@/lib/data/prisma-provider");
        return createPrismaDataProvider(null, { fresh: true });
      },
    },
    now,
  );
}
