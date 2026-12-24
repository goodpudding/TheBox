import { describe, expect, it } from "vitest";
import type { ZeffyCampaign, ZeffyPayment, ZeffyRate } from "@/lib/zeffy/types";
import {
  classSeats,
  classSizeFromZeffy,
  countSignups,
  normalizeZeffyClassNumbers,
  seatsText,
  zeffyPriceText,
  zeffySalesClosed,
} from "@/lib/zeffy-class-numbers";

const rate = (id: string, title: string, amount: number, more: Partial<ZeffyRate> = {}): ZeffyRate => ({
  id,
  title,
  amount,
  currency: "usd",
  ...more,
});

const NON_MEMBER = rate("r-non", "Non-member", 2500);
const MEMBER = rate("r-mem", "Member", 2000);
const PAIR = rate("r-pair", "Pair ticket (2 people)", 4000);

function campaign(more: Partial<ZeffyCampaign> = {}): ZeffyCampaign {
  return {
    id: "camp",
    object: "campaign",
    type: "ticketing",
    category: "Event",
    status: "active",
    title: "Tea Light Holders",
    description: "",
    url: null,
    is_archived: false,
    start_date: 1,
    end_date: 2,
    occurrences: [
      { id: "jan3", start: 1, end: 2, is_archived: false },
      { id: "jan10", start: 3, end: 4, is_archived: false },
    ],
    rates: [NON_MEMBER, MEMBER, PAIR],
    ...more,
  };
}

let n = 0;
function payment(
  occurrence: string | null,
  items: Array<[ZeffyRate, number]>,
  more: Partial<ZeffyPayment> = {},
): ZeffyPayment {
  n += 1;
  return {
    id: `p${n}`,
    object: "payment",
    created: 1,
    amount: items.reduce((sum, [, amount]) => sum + amount, 0),
    currency: "usd",
    status: "succeeded",
    campaign_id: "camp",
    campaign_type: "ticketing",
    occurrence_id: occurrence,
    refund_status: "none",
    buyer: { email: null, first_name: null, last_name: null },
    items: items.map(([r, amount], i) => ({
      id: `i${n}-${i}`,
      type: "ticket",
      amount,
      currency: "usd",
      rate_id: r.id,
      rate_title: r.title,
    })),
    ...more,
  };
}

describe("countSignups", () => {
  it("counts every ticket on the date it was bought for, member or not", () => {
    const counts = countSignups(campaign(), [
      payment("jan3", [[NON_MEMBER, 2500], [NON_MEMBER, 2500]]),
      payment("jan3", [[MEMBER, 2000]]),
      payment("jan10", [[NON_MEMBER, 2500]]),
    ]);
    expect(counts).toEqual({ jan3: 3, jan10: 1 });
  });

  it("says nobody when there are no sales", () => {
    expect(countSignups(campaign(), [])).toEqual({ jan3: 0, jan10: 0 });
  });

  it("leaves out refunds, failed payments, donations, add-ons and other events", () => {
    const apron = rate("r-apron", "Apron", 500, { is_add_on: true });
    const counts = countSignups(campaign({ rates: [NON_MEMBER, apron] }), [
      payment("jan3", [[NON_MEMBER, 2500]], { refund_status: "full" }),
      payment("jan3", [[NON_MEMBER, 2500]], { status: "failed" }),
      payment("jan3", [[NON_MEMBER, 2500]], { campaign_id: "other" }),
      payment("jan3", [[NON_MEMBER, 2500], [apron, 500]]),
      payment("jan3", [], {
        items: [{ id: "d", type: "additional_donation", amount: 1000, currency: "usd" }],
      }),
    ]);
    expect(counts.jan3).toBe(1);
  });

  it("counts a pair ticket as two people however Zeffy lists it", () => {
    const one = countSignups(campaign(), [payment("jan3", [[PAIR, 4000]])]);
    const split = countSignups(campaign(), [payment("jan3", [[PAIR, 2000], [PAIR, 2000]])]);
    const two = countSignups(campaign(), [payment("jan3", [[PAIR, 4000], [PAIR, 4000]])]);
    expect([one.jan3, split.jan3, two.jan3]).toEqual([2, 2, 4]);
  });

  it("gives no count when a sale does not say which of several dates it is for", () => {
    expect(countSignups(campaign(), [payment(null, [[MEMBER, 2000]])])).toEqual({
      jan3: null,
      jan10: null,
    });
    const single = campaign({ occurrences: [{ id: "only", start: 1, end: 2, is_archived: false }] });
    expect(countSignups(single, [payment(null, [[MEMBER, 2000]])])).toEqual({ only: 1 });
  });

  it("does not claim a free event is empty until Zeffy has been seen to list free sign-ups", () => {
    const rsvp = rate("r-free", "RSVP", 0);
    const free = campaign({ rates: [rsvp] });
    expect(countSignups(free, [payment("jan3", [[MEMBER, 2000]], { campaign_id: "x" })])).toEqual({
      jan3: null,
      jan10: null,
    });
    expect(countSignups(free, [payment("jan3", [[rsvp, 0]])])).toEqual({ jan3: 1, jan10: 0 });
  });
});

describe("classSizeFromZeffy", () => {
  it("reads the class size written on the Zeffy page", () => {
    expect(classSizeFromZeffy(campaign({ description: "<p>Bring a mug.</p><p><b>Class size:</b> 6</p>" }))).toBe(6);
    expect(classSizeFromZeffy(campaign({ description: "Class size: 12 people" }))).toBe(12);
  });

  it("does not guess from ordinary sentences or from ticket types that share a limit", () => {
    expect(classSizeFromZeffy(campaign({ description: "6 couples each. Ages 8-14." }))).toBeNull();
    expect(
      classSizeFromZeffy(campaign({ rates: [{ ...NON_MEMBER, seats: 6 }, { ...MEMBER, seats: 6 }] })),
    ).toBeNull();
    expect(classSizeFromZeffy(campaign())).toBeNull();
  });

  it("uses the ticket limit when one date has one kind of ticket", () => {
    const one = { occurrences: [{ id: "only", start: 1, end: 2, is_archived: false }] };
    expect(classSizeFromZeffy(campaign({ ...one, rates: [{ ...NON_MEMBER, seats: 20 }] }))).toBe(20);
    expect(classSizeFromZeffy(campaign({ rates: [{ ...NON_MEMBER, seats: 20 }] }))).toBeNull();
  });
});

describe("zeffyPriceText", () => {
  it("shows the public price first and the member price beside it", () => {
    expect(zeffyPriceText([MEMBER, NON_MEMBER, PAIR])).toBe("$25, members $20");
    expect(
      zeffyPriceText([rate("a", "Couple", 12000), rate("b", "Member couple", 10000)]),
    ).toBe("$120, members $100");
  });

  it("handles one price, several, cents, free and pay what you can", () => {
    expect(zeffyPriceText([rate("a", "One class", 3000)])).toBe("$30");
    expect(zeffyPriceText([rate("a", "Kid", 1250), rate("b", "Adult", 3000)])).toBe("$12.50 to $30");
    expect(zeffyPriceText([rate("a", "RSVP", 0)])).toBe("Free");
    expect(zeffyPriceText([rate("a", "Entry", 1000, { is_pay_what_you_can: true })])).toBe("Pay what you can");
    expect(zeffyPriceText([])).toBeNull();
    expect(zeffyPriceText(undefined)).toBeNull();
  });
});

describe("zeffySalesClosed", () => {
  it("is closed when Zeffy lists it differently from the events on sale", () => {
    expect(zeffySalesClosed(campaign(), true)).toBe(false);
    expect(zeffySalesClosed(campaign({ status: "closed" }), true)).toBe(true);
    expect(zeffySalesClosed(campaign({ status: "draft" }), true)).toBe(true);
  });

  it("does not close everything if Zeffy changes the word it uses", () => {
    expect(zeffySalesClosed(campaign({ status: "published" }), false)).toBe(false);
    expect(zeffySalesClosed(campaign({ status: "sales_closed" }), false)).toBe(true);
  });
});

describe("classSeats", () => {
  const zeffyClass = {
    source: "zeffy" as const,
    capacity: 8,
    priceCents: 2000,
    zeffyCampaignId: "camp",
    zeffyOccurrenceId: "jan3",
    staffEditedFields: null as string[] | null,
  };
  const numbers = (date: Partial<{ signedUp: number | null; size: number | null; salesClosed: boolean; price: string | null }>) =>
    normalizeZeffyClassNumbers({
      checkedAt: "2026-12-24T00:00:00.000Z",
      dates: { "camp:jan3": { signedUp: 3, size: null, salesClosed: false, price: "$25, members $20", ...date } },
    });

  it("never shows the site's stand-in of 8 as the class size", () => {
    const seats = classSeats(zeffyClass, [], numbers({}));
    expect(seats).toEqual({
      signedUp: 3,
      size: null,
      spotsRemaining: null,
      salesClosed: false,
      priceText: "$25, members $20",
    });
    expect(seatsText(seats)).toBe("3 signed up");
  });

  it("uses the size from Zeffy, and one staff typed before that", () => {
    expect(classSeats(zeffyClass, [], numbers({ size: 6 })).spotsRemaining).toBe(3);
    const typed = { ...zeffyClass, capacity: 4, staffEditedFields: ["capacity"] };
    const seats = classSeats(typed, [], numbers({ size: 6 }));
    expect(seats.size).toBe(4);
    expect(seatsText(seats)).toBe("3 of 4 signed up");
  });

  it("adds people booked on the site, and does not count a Zeffy buyer twice", () => {
    const seats = classSeats(
      zeffyClass,
      [
        { status: "booked", zeffyPaymentId: "p1" },
        { status: "booked", zeffyPaymentId: null },
        { status: "cancelled", zeffyPaymentId: null },
      ],
      numbers({ size: 6 }),
    );
    expect(seats.signedUp).toBe(4);
  });

  it("says the count is not known when Zeffy has not been read", () => {
    const seats = classSeats(zeffyClass, [], normalizeZeffyClassNumbers(null));
    expect(seats.signedUp).toBeNull();
    expect(seats.priceText).toBe("$20");
    expect(seatsText(seats)).toBe("Sign-ups not known");
  });

  it("leaves a class made on the site as it was", () => {
    const seats = classSeats(
      { ...zeffyClass, source: "admin" },
      [{ status: "booked", zeffyPaymentId: "p1" }],
      numbers({}),
    );
    expect(seats).toMatchObject({ signedUp: 1, size: 8, spotsRemaining: 7, priceText: "$20" });
  });
});
