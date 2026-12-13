"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AdminNotice } from "@/components/admin/admin-notice";
import { useData } from "@/components/providers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatWishlistPrice } from "@/lib/data/wishlist";
import { formatDateTime } from "@/lib/format";
import type { WishlistFundraising, WishlistFundraisingView } from "@/lib/data";

function dollars(cents: number): string {
  return cents > 0 ? (cents / 100).toFixed(2) : "";
}

function toCents(value: string): number {
  const n = Number(value.replace(/[$,\s]/g, "") || "0");
  return Math.round(n * 100);
}

/** The money goal on /wishlist and the Zeffy form behind its Donate button. */
export function WishlistFundraisingForm({ view }: { view: WishlistFundraisingView }) {
  const { provider, revision, bump } = useData();
  const [stored, setStored] = useState<WishlistFundraising | null>(null);
  const [goal, setGoal] = useState("");
  const [offline, setOffline] = useState("");
  const [url, setUrl] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const row = await provider.adminGetWishlistFundraising();
      setStored(row);
      setGoal(dollars(row.goalCents));
      setOffline(dollars(row.offlineCents));
      setUrl(row.donationUrl);
    })();
  }, [provider, revision]);

  async function onSave(e: FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    setMessage(null);
    try {
      await provider.adminSaveWishlistFundraising({
        goalCents: toCents(goal),
        offlineCents: toCents(offline),
        donationUrl: url,
      });
      setMessage("Saved. The meter on /wishlist shows the new numbers.");
      bump();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="mt-14 border-t border-border pt-10">
      <p className="eyebrow">Fundraising</p>
      <h2 className="mt-2 font-display text-xl font-semibold text-brown">
        Donation meter
      </h2>
      <p className="mt-2 max-w-2xl text-sm text-secondary">
        The public page shows {formatWishlistPrice(view.raisedCents)} raised of{" "}
        {formatWishlistPrice(view.goalCents)}
        {view.goalIsCustom ? "" : " (the core build total)"}. Money given
        through the Zeffy form is counted every hour; add cash and checks
        yourself.
      </p>
      <div className="mt-4">
        <AdminNotice message={message} error={error} />
      </div>
      <form onSubmit={(e) => void onSave(e)} className="max-w-xl space-y-5">
        <div className="space-y-2">
          <Label htmlFor="fund-url">Zeffy donation form link</Label>
          <Input
            id="fund-url"
            type="url"
            placeholder="https://www.zeffy.com/en-US/donation-form/..."
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
          <p className="text-xs text-secondary">
            {view.zeffyConnected
              ? `Connected. ${formatWishlistPrice(view.zeffyRaisedCents)} given on Zeffy${view.zeffyCheckedAt ? `, checked ${formatDateTime(view.zeffyCheckedAt)}` : ""}.`
              : stored?.donationUrl
                ? "Not matched to a Zeffy form yet. The next hourly sync looks it up, and the Donate button goes to the form's public page once it's found."
                : "Paste the form's page or its edit link from Zeffy. Leave it empty to use the general donation link from Settings."}
          </p>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="fund-goal">Goal ($)</Label>
            <Input
              id="fund-goal"
              inputMode="decimal"
              placeholder={(view.goalIsCustom ? 0 : view.goalCents / 100).toFixed(2)}
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
            />
            <p className="text-xs text-secondary">Empty uses the core build total.</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="fund-offline">Cash and checks given ($)</Label>
            <Input
              id="fund-offline"
              inputMode="decimal"
              placeholder="0.00"
              value={offline}
              onChange={(e) => setOffline(e.target.value)}
            />
          </div>
        </div>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save meter"}
        </Button>
      </form>
    </section>
  );
}
