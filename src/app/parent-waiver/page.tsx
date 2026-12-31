"use client";

import { Suspense, useCallback, useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { PageHero, PageShell } from "@/components/page-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { WaiverBox } from "@/components/waiver-box";
import { formatDateTime } from "@/lib/format";

interface View {
  minorName: string;
  waiver: { version: string; title: string; html: string };
  signed: { name: string; at: string } | null;
}

export default function ParentWaiverPage() {
  return (
    <Suspense>
      <ParentWaiver />
    </Suspense>
  );
}

/** Where the emailed link lands. A parent needs no account, only the link. */
function ParentWaiver() {
  const params = useSearchParams();
  const memberId = params.get("m") ?? "";
  const token = params.get("token") ?? "";
  const [view, setView] = useState<View | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [read, setRead] = useState(false);

  const send = useCallback(
    async (sign?: Record<string, unknown>): Promise<View> => {
      const res = await fetch("/api/parent-waiver", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memberId, token, sign }),
      });
      const body = (await res.json().catch(() => ({}))) as View & { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Something went wrong. Please try again.");
      return body;
    },
    [memberId, token],
  );

  useEffect(() => {
    let cancelled = false;
    send()
      .then((next) => {
        if (!cancelled) setView(next);
      })
      .catch((err: Error) => {
        if (!cancelled) setProblem(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [send]);

  if (problem) {
    return (
      <PageShell className="max-w-lg">
        <PageHero eyebrow="Release form" title="We can't open the form" description={problem} />
      </PageShell>
    );
  }
  if (!view) {
    return (
      <PageShell>
        <p className="text-secondary">Loading the form…</p>
      </PageShell>
    );
  }

  if (view.signed) {
    return (
      <PageShell>
        <PageHero
          eyebrow="Release form"
          title="Signed, thank you"
          description={`The form for ${view.minorName} is on file at Discover Burien Makerspace.`}
        />
        <p className="mt-6 text-charcoal">
          Signed {formatDateTime(view.signed.at)} as {view.signed.name}.
        </p>
        <p className="mt-3 max-w-2xl text-charcoal print:hidden">
          {view.minorName} can sign in and finish setting up their account now.
        </p>
        <Button className="mt-6 print:hidden" variant="secondary" onClick={() => window.print()}>
          Print or save a copy
        </Button>
        <article className="mt-10 max-w-2xl">
          <p className="font-display text-xs uppercase tracking-wider text-secondary">
            Version {view.waiver.version}
          </p>
          <h2 className="mt-2 font-display text-xl font-semibold text-brown">
            {view.waiver.title}
          </h2>
          <div className="prose-cms mt-4" dangerouslySetInnerHTML={{ __html: view.waiver.html }} />
        </article>
      </PageShell>
    );
  }

  const { minorName, waiver } = view;

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setPending(true);
    setError(null);
    try {
      setView(
        await send({
          name: String(form.get("name") ?? ""),
          phone: String(form.get("phone") ?? ""),
          guardian: form.get("guardian") === "on",
          agreed: form.get("agreed") === "on",
          version: waiver.version,
        }),
      );
      window.scrollTo(0, 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <PageShell>
      <PageHero
        eyebrow="Release form"
        title={`Sign for ${minorName}`}
        description={`${minorName} is under 18, so a parent or legal guardian signs before they can use Discover Burien Makerspace.`}
      />
      <WaiverBox waiver={waiver} read={read} onRead={() => setRead(true)} />
      <form onSubmit={onSubmit} className="mt-8 max-w-lg space-y-5">
        <dl className="rounded-2xl border border-border bg-surface px-4 py-3">
          <dt className="text-sm text-secondary">Name of individual under 18</dt>
          <dd className="font-display font-medium text-brown">{minorName}</dd>
        </dl>
        <label className="flex items-start gap-3 text-sm text-charcoal">
          <input
            type="checkbox"
            name="guardian"
            required
            disabled={!read}
            className="mt-1 h-4 w-4 rounded border-border accent-[var(--color-button)]"
          />
          <span>I am {minorName}&apos;s parent or legal guardian.</span>
        </label>
        <div className="space-y-2">
          <Label htmlFor="phone">Your phone number</Label>
          <Input id="phone" name="phone" type="tel" autoComplete="tel" required disabled={!read} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="name">Type your full name</Label>
          <Input id="name" name="name" autoComplete="off" minLength={3} required disabled={!read} />
          <p className="text-sm text-secondary">
            Your typed name is your signature. Today&apos;s date is saved with it.
          </p>
        </div>
        <label className="flex items-start gap-3 text-sm text-charcoal">
          <input
            type="checkbox"
            name="agreed"
            required
            disabled={!read}
            className="mt-1 h-4 w-4 rounded border-border accent-[var(--color-button)]"
          />
          <span>
            I have read this form (version {waiver.version}) and agree to its terms for {minorName}.
            My typed name is my electronic signature.
          </span>
        </label>
        {error ? (
          <p className="text-sm text-accent" role="alert">
            {error}
          </p>
        ) : null}
        <Button type="submit" disabled={pending || !read}>
          {pending ? "Signing…" : "Sign"}
        </Button>
      </form>
    </PageShell>
  );
}
