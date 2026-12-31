import { isMembershipPayment } from "@/lib/zeffy/memberships";
import type { ZeffyPayment, ZeffyPaymentItem } from "@/lib/zeffy/types";

/** The part of a payment that is for family on a member's own membership. */
export interface HouseholdPart {
  monthlyCents: number;
  /** Null when Zeffy does not say how long it lasts. */
  paidUntil: string | null;
  renews: boolean;
  subscriptionId: string | null;
  /** Bought online, paid, and not refunded or disputed. */
  counts: boolean;
}

export function isHouseholdItem(item: ZeffyPaymentItem): boolean {
  return (
    item.type === "ticket" &&
    /\bhousehold\b/i.test(item.rate_title ?? "") &&
    !/\bgift/i.test(item.rate_title ?? "")
  );
}

/**
 * Splits a membership payment into what is for family and the rest. `rest` is
 * null when there is nothing else in it. Someone who buys only the household
 * add-on must never have their own plan changed by it.
 */
export function splitHouseholdPayment(payment: ZeffyPayment): {
  household: HouseholdPart | null;
  rest: ZeffyPayment | null;
} {
  const items = payment.items ?? [];
  const mine = items.filter(isHouseholdItem);
  if (mine.length === 0 || !isMembershipPayment(payment)) return { household: null, rest: payment };

  const interval =
    `${payment.recurring?.interval ?? mine[0]!.recurrence_interval ?? mine[0]!.rate_title ?? ""}`.toLowerCase();
  const yearly = /annual|year/.test(interval);
  const ends: number[] = [];
  if (payment.created && (yearly || /month/.test(interval))) {
    const end = new Date(payment.created * 1000);
    end.setUTCMonth(end.getUTCMonth() + (yearly ? 12 : 1));
    ends.push(end.getTime());
  }
  if (payment.recurring?.current_period_end) {
    ends.push(payment.recurring.current_period_end * 1000);
  }
  const amount = mine.reduce((sum, item) => sum + item.amount, 0);
  const others = items.filter((item) => item.type === "ticket" && !isHouseholdItem(item));
  return {
    household: {
      monthlyCents: yearly ? Math.floor(amount / 10) : amount,
      paidUntil: ends.length > 0 ? new Date(Math.min(...ends)).toISOString() : null,
      renews: Boolean(payment.recurring?.is_recurring),
      subscriptionId: payment.recurring?.subscription_id || null,
      counts:
        amount > 0 &&
        (payment.type ?? "online") === "online" &&
        (payment.refund_status ?? "none") === "none" &&
        !payment.dispute &&
        (!payment.status || /succeed|complete|paid|success/i.test(payment.status)),
    },
    rest:
      others.length > 0
        ? { ...payment, items: items.filter((item) => !isHouseholdItem(item)) }
        : null,
  };
}
