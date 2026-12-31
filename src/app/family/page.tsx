"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { MemberGate } from "@/components/member-gate";
import { PageHero, PageShell } from "@/components/page-shell";
import { useData } from "@/components/providers";
import { StatusPill } from "@/components/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { MembershipProduct } from "@/lib/data";
import { isLiveDataMode } from "@/lib/data/mode";
import {
  HOUSEHOLD_MAX,
  HOUSEHOLD_RATES,
  householdPayPlan,
  type HouseholdPersonView,
  type HouseholdRate,
  type HouseholdView,
} from "@/lib/household";
import { formatMoney } from "@/lib/utils";

const RATES: { rate: HouseholdRate; note: string }[] = [
  { rate: "adult", note: "18 or older" },
  { rate: "community", note: "18 or older, for a senior, a student or anyone the full price would keep out" },
];

export default function FamilyPage() {
  return (
    <MemberGate>
      <FamilyBody />
    </MemberGate>
  );
}

const messageOf = (err: unknown, fallback: string) =>
  err instanceof Error ? err.message : fallback;

async function emailInvite(personId: string): Promise<void> {
  if (!isLiveDataMode()) return;
  const res = await fetch("/api/account/household/invite", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ personId }),
  });
  if (res.ok) return;
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  throw new Error(body.error ?? "The email could not be sent.");
}

function FamilyBody() {
  const { provider, currentUser, revision, bump } = useData();
  const [view, setView] = useState<HouseholdView | null>(null);
  const [products, setProducts] = useState<MembershipProduct[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const userId = currentUser?.id ?? null;

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    void (async () => {
      try {
        const next = await provider.getHousehold(userId);
        if (!cancelled) setView(next);
      } catch (err) {
        if (!cancelled) setError(messageOf(err, "Could not load your family."));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [provider, userId, revision]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      let list = await provider.listMembershipProducts();
      try {
        const res = await fetch("/api/memberships");
        const catalog = (await res.json()) as { source?: string; products?: MembershipProduct[] };
        if (catalog.source === "zeffy" && catalog.products?.length) list = catalog.products;
      } catch {
        // Keep the site's own list when Zeffy cannot be reached.
      }
      if (!cancelled) setProducts(list);
    })();
    return () => {
      cancelled = true;
    };
  }, [provider]);

  if (!currentUser || !userId) return null;

  /** Runs one change, then shows what it came to. */
  async function run(work: () => Promise<string>, fallback: string): Promise<boolean> {
    setPending(true);
    setError(null);
    setNotice(null);
    try {
      setNotice(await work());
      return true;
    } catch (err) {
      setError(messageOf(err, fallback));
      return false;
    } finally {
      setPending(false);
      bump();
    }
  }

  async function onAdd(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const firstName = String(data.get("firstName") ?? "").trim();
    const email = String(data.get("email") ?? "").trim();
    const added = await run(async () => {
      const { personId } = await provider.addHouseholdPerson(userId!, {
        firstName,
        lastName: String(data.get("lastName") ?? ""),
        email,
        rate: data.get("rate") === "community" ? "community" : "adult",
        isAdult: data.get("isAdult") === "on",
      });
      try {
        await emailInvite(personId);
      } catch (err) {
        return `${firstName} is on your list, but the email did not go out. ${messageOf(err, "")} Press "Email the link again" to retry.`;
      }
      return `${firstName} is on your list. We emailed a sign-in link to ${email}.`;
    }, "Could not add them.");
    if (added) form.reset();
  }

  const onRemove = (person: HouseholdPersonView) => {
    if (
      !window.confirm(
        `Take ${person.firstName} off your family? Their shop access ends now. This does not change your payment on Zeffy.`,
      )
    ) {
      return;
    }
    void run(async () => {
      await provider.removeHouseholdPerson(userId, person.id);
      return `${person.firstName} is off your list.`;
    }, "Could not take them off.");
  };

  const onResend = (person: HouseholdPersonView) =>
    void run(async () => {
      await emailInvite(person.id);
      return `We emailed ${person.firstName} a new sign-in link.`;
    }, "The email could not be sent.");

  const onCheck = () =>
    void run(async () => {
      const res = await fetch("/api/account/sync-membership", { method: "POST", cache: "no-store" });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? "Could not check Zeffy. Try again later.");
      }
      const next = await provider.getHousehold(userId);
      return next.owedCents === 0
        ? "Paid. Everyone on your list is covered."
        : "We don't see the full amount yet. It can take a few minutes, and we also check every hour.";
    }, "Could not check Zeffy. Try again later.");

  return (
    <PageShell>
      <PageHero
        eyebrow="Your membership"
        title="Family"
        description={`Add the people you live with. Each adult is ${formatMoney(HOUSEHOLD_RATES.adult.priceCents)} a month, or ${formatMoney(HOUSEHOLD_RATES.community.priceCents)} at the Community Rate. Everyone gets their own sign-in and signs their own waiver.`}
      />

      {notice ? (
        <p
          role="status"
          className="mt-8 max-w-2xl rounded-2xl border border-primary/40 bg-primary/15 px-4 py-3 text-brown"
        >
          {notice}
        </p>
      ) : null}
      {error ? (
        <p
          role="alert"
          className="mt-8 max-w-2xl rounded-2xl border border-accent/40 bg-accent/15 px-4 py-3 text-brown"
        >
          {error}
        </p>
      ) : null}

      {!view ? <p className="mt-10 text-secondary">Loading…</p> : null}

      {view?.role === "person" ? (
        <p className="mt-10 max-w-2xl text-charcoal">
          You&apos;re on {view.primaryName ?? "a member"}&apos;s family membership. They look after
          the list and the payment.
        </p>
      ) : null}

      {view?.role === "none" ? (
        <div className="mt-10 max-w-2xl text-charcoal">
          <p>
            {view.people.length > 0
              ? "Your own membership isn't running, so your family's access is paused. It comes back when yours does."
              : "You need a running membership of your own first. If someone you live with is a member, ask them to add you here."}
          </p>
          <Button asChild className="mt-4">
            <Link href="/join">See memberships</Link>
          </Button>
        </div>
      ) : null}

      {view && view.people.length > 0 ? (
        <section className="mt-10 max-w-2xl">
          <h2 className="font-display text-xl font-semibold text-brown">Your family</h2>
          <ul className="mt-4 space-y-3">
            {view.people.map((person) => (
              <li key={person.id} className="rounded-2xl border border-border bg-surface px-5 py-4">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                  <p className="font-display text-lg font-semibold text-brown">
                    {person.firstName} {person.lastName}
                  </p>
                  <p className="text-charcoal">
                    {HOUSEHOLD_RATES[person.rate].label} · {formatMoney(person.priceCents)} a month
                  </p>
                </div>
                <p className="text-sm break-all text-secondary">{person.email}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <StatusPill tone={person.paid ? "ok" : "warn"}>
                    {person.paid ? "Paid" : "Not paid yet"}
                  </StatusPill>
                  <StatusPill tone={person.waiverSigned ? "ok" : "warn"}>
                    {person.waiverSigned ? "Waiver signed" : "Needs to sign the waiver"}
                  </StatusPill>
                </div>
                <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 font-display text-sm">
                  {!person.waiverSigned && view.role === "primary" ? (
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => onResend(person)}
                      className="min-h-11 text-primary-text underline-offset-2 hover:underline"
                    >
                      Email the link again
                    </button>
                  ) : null}
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => onRemove(person)}
                    className="min-h-11 text-primary-text underline-offset-2 hover:underline"
                    aria-label={`Take ${person.firstName} off`}
                  >
                    Take off
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {view?.role === "primary" && view.people.length > 0 ? (
        <PayPanel
          view={view}
          products={products}
          email={currentUser.email}
          pending={pending}
          onCheck={onCheck}
        />
      ) : null}

      {view?.role === "primary" && view.people.length < HOUSEHOLD_MAX ? (
        <form onSubmit={(e) => void onAdd(e)} className="mt-12 max-w-2xl space-y-5">
          <h2 className="font-display text-xl font-semibold text-brown">
            {view.people.length > 0 ? "Add someone else" : "Add someone"}
          </h2>
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="family-first">First name</Label>
              <Input id="family-first" name="firstName" required maxLength={80} autoComplete="off" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="family-last">Last name</Label>
              <Input id="family-last" name="lastName" required maxLength={80} autoComplete="off" />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="family-email">Their own email</Label>
            <Input
              id="family-email"
              name="email"
              type="email"
              required
              autoComplete="off"
              aria-describedby="family-email-help"
            />
            <p id="family-email-help" className="text-sm text-secondary">
              We send them a link to sign in. Two people can&apos;t share one email.
            </p>
          </div>
          <fieldset className="space-y-2">
            <legend className="font-display text-sm font-medium text-brown">Price</legend>
            {RATES.map(({ rate, note }) => (
              <label
                key={rate}
                className="flex min-h-11 cursor-pointer items-start gap-3 rounded-2xl border border-border bg-surface px-4 py-3"
              >
                <input
                  type="radio"
                  name="rate"
                  value={rate}
                  defaultChecked={rate === "adult"}
                  className="mt-1 size-5"
                />
                <span>
                  <span className="font-display font-semibold text-brown">
                    {HOUSEHOLD_RATES[rate].label}, {formatMoney(HOUSEHOLD_RATES[rate].priceCents)} a
                    month
                  </span>
                  <span className="block text-sm text-secondary">{note}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <label className="flex min-h-11 cursor-pointer items-start gap-3">
            <input type="checkbox" name="isAdult" required className="mt-1 size-5" />
            <span className="text-charcoal">They live with me and are 18 or older.</span>
          </label>
          <Button type="submit" disabled={pending}>
            {pending ? "Working…" : "Add to my family"}
          </Button>
        </form>
      ) : null}

      <p className="mt-8 max-w-2xl text-sm text-secondary">
        Anyone under 18 joins at the shop with a parent.
      </p>
    </PageShell>
  );
}

function PayPanel({
  view,
  products,
  email,
  pending,
  onCheck,
}: {
  view: HouseholdView;
  products: MembershipProduct[];
  email: string;
  pending: boolean;
  onCheck: () => void;
}) {
  const { totalCents, paidCents, owedCents } = view;
  const box = "mt-6 max-w-2xl rounded-2xl border border-primary/30 bg-primary/10 px-5 py-5 text-brown";

  if (owedCents === 0) {
    return (
      <section className={box}>
        <h2 className="font-display text-lg font-semibold">
          Paid: {formatMoney(totalCents)} a month for your family
        </h2>
        {paidCents > totalCents ? (
          <p className="mt-2">
            You&apos;re paying {formatMoney(paidCents)} a month, which is{" "}
            {formatMoney(paidCents - totalCents)} more than your list costs. You can add someone, or
            cancel a payment in your Zeffy account and set up a smaller one.
          </p>
        ) : (
          <p className="mt-2">
            It renews on Zeffy each month, on top of your own membership.
          </p>
        )}
      </section>
    );
  }

  const plan = householdPayPlan(view.people.filter((p) => !p.paid), owedCents, products);
  return (
    <section className={box} aria-labelledby="family-pay">
      <h2 id="family-pay" className="font-display text-lg font-semibold">
        {paidCents > 0
          ? `${formatMoney(owedCents)} more a month to pay`
          : `${formatMoney(owedCents)} a month to pay`}
      </h2>
      <p className="mt-2">
        {paidCents > 0
          ? `Your family comes to ${formatMoney(totalCents)} a month and ${formatMoney(paidCents)} is paid. New people get shop access when the rest is paid. Keep the payment you have, and add this one.`
          : "This is on top of your own membership. Your family gets shop access when the full amount is paid."}
      </p>
      {plan.kind === "ask" ? (
        <p className="mt-4">
          You can&apos;t pay this amount online yet. Ask us at the shop and we&apos;ll set it up.
        </p>
      ) : (
        <>
          <ol className="mt-4 list-decimal space-y-2 pl-5">
            {plan.kind === "typed" ? (
              <li>
                On Zeffy, choose <strong>{plan.name}</strong> and type{" "}
                <strong>{formatMoney(plan.amountCents)}</strong>.
              </li>
            ) : (
              plan.payments.map((p) => (
                <li key={p.name}>
                  On Zeffy, buy <strong>{p.name}</strong> ({formatMoney(p.priceCents)} a month)
                  {p.count === 1 ? " once." : ` ${p.count} times, once for each person.`}
                </li>
              ))
            )}
            <li>
              Use your own email there: <strong className="break-words">{email}</strong>. That&apos;s how
              we match it.
            </li>
            <li>Come back here and check.</li>
          </ol>
          <div className="mt-5 flex flex-wrap gap-3">
            <Button asChild>
              <a href={plan.url} target="_blank" rel="noopener noreferrer">
                Pay {formatMoney(owedCents)} a month on Zeffy
              </a>
            </Button>
            <Button type="button" variant="outline" disabled={pending} onClick={onCheck}>
              I&apos;ve paid, check now
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
