import { Button } from "@/components/ui/button";
import { formatWishlistPrice } from "@/lib/data/wishlist";
import type { WishlistFundraisingView } from "@/lib/data/fundraising";

/**
 * The wishlist's money goal as a thermometer, with the Zeffy Donate button.
 * Counts money given (through Zeffy, plus cash staff add); items people drop
 * off show on the list as received instead.
 */
export function DonationThermometer({
  fundraising,
  contactEmail,
}: {
  fundraising: WishlistFundraisingView;
  contactEmail: string;
}) {
  const { goalCents, raisedCents, percent, donateUrl, equipmentCents, uses } = fundraising;
  const shown = Math.round(percent);
  // Keep a sliver of colour in the tube so an empty meter still reads as one.
  const fill = Math.max(percent, raisedCents > 0 ? 3 : 0);
  const toGoCents = Math.max(0, goalCents - raisedCents);

  return (
    <section
      aria-labelledby="fund-h"
      className="mt-10 rounded-2xl border border-border bg-surface p-6 sm:p-8"
    >
      <div className="flex flex-col gap-8 sm:flex-row sm:items-center">
        <div
          className="mx-auto flex shrink-0 flex-col items-center sm:mx-0"
          role="meter"
          aria-label="Money raised toward the goal"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={shown}
          aria-valuetext={`${formatWishlistPrice(raisedCents)} raised of ${formatWishlistPrice(goalCents)}`}
        >
          <div className="relative h-56 w-9 overflow-hidden rounded-t-full border-2 border-brown/30 bg-brown/5">
            <div
              className="absolute inset-x-0 bottom-0 bg-primary transition-[height] duration-700"
              style={{ height: `${fill}%` }}
            />
            {[25, 50, 75].map((mark) => (
              <span
                key={mark}
                aria-hidden="true"
                className="absolute right-0 h-0.5 w-3 bg-brown/25"
                style={{ bottom: `${mark}%` }}
              />
            ))}
          </div>
          <div className="-mt-1 flex size-16 items-center justify-center rounded-full border-2 border-brown/30 bg-primary font-display text-sm font-semibold text-brown">
            {shown}%
          </div>
        </div>

        <div className="min-w-0">
          <p className="eyebrow">Fundraising goal</p>
          <h2 id="fund-h" className="mt-2 font-display text-2xl font-semibold text-brown">
            {formatWishlistPrice(raisedCents)} raised of{" "}
            {formatWishlistPrice(goalCents)}
          </h2>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-secondary">
            {toGoCents > 0
              ? `${formatWishlistPrice(toGoCents)} to go. Here's where the money goes.`
              : "We reached the goal. Thank you! Gifts now go to the stretch goals."}
          </p>
          <ul aria-label="Where the money goes" className="mt-4 max-w-xl divide-y divide-border text-sm">
            {equipmentCents > 0 ? (
              <li className="flex items-baseline justify-between gap-4 py-2">
                <span>
                  <span className="font-medium text-brown">Equipment for the shop</span>
                  <span className="block text-secondary">
                    Core items still needed on the list below.
                  </span>
                </span>
                <span className="shrink-0 font-medium text-brown">
                  {formatWishlistPrice(equipmentCents)}
                </span>
              </li>
            ) : null}
            {uses.map((u) => (
              <li key={u.id} className="flex items-baseline justify-between gap-4 py-2">
                <span>
                  <span className="font-medium text-brown">
                    {u.qty > 1 ? `${u.qty} ` : ""}
                    {u.title}
                  </span>
                  {u.detail ? (
                    <span className="block text-secondary">
                      {u.detail}
                      {u.qty > 1 ? ` ${formatWishlistPrice(u.unitCents)} each.` : ""}
                    </span>
                  ) : null}
                </span>
                <span className="shrink-0 font-medium text-brown">
                  {formatWishlistPrice(u.totalCents)}
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            {donateUrl ? (
              <Button asChild>
                <a href={donateUrl} target="_blank" rel="noopener noreferrer">
                  Donate on Zeffy
                </a>
              </Button>
            ) : (
              <p className="text-sm text-secondary">
                To give money, email{" "}
                <a className="text-primary-text underline" href={`mailto:${contactEmail}`}>
                  {contactEmail}
                </a>
                .
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
