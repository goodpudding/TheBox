"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AdminNotice } from "@/components/admin/admin-notice";
import { useData } from "@/components/providers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { OnboardingState } from "@/lib/data";
import { formatDate } from "@/lib/format";

/** Shown only for a member who said they are under 18. */
export function ParentWaiver({ memberId, name }: { memberId: string; name: string }) {
  const { provider, revision, bump } = useData();
  const [state, setState] = useState<OnboardingState | null>(null);
  const [parent, setParent] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void provider
      .getOnboardingState(memberId)
      .then((next) => {
        if (!cancelled) setState(next);
      })
      .catch(() => {
        if (!cancelled) setError("Could not load the waiver.");
      });
    return () => {
      cancelled = true;
    };
  }, [provider, memberId, revision]);

  async function run(work: () => Promise<unknown>) {
    setPending(true);
    setError(null);
    try {
      await work();
      bump();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save.");
    } finally {
      setPending(false);
    }
  }

  if (!state?.parentSigns) return null;
  const received = state.waiverSignedCurrent;

  return (
    <section className="mt-8 max-w-xl rounded-2xl border border-primary/40 bg-primary/10 px-5 py-5">
      <h2 className="font-display text-xl font-semibold text-brown">Under 18</h2>
      <p className="mt-2 text-charcoal">
        {received
          ? `A parent has signed the release form, so ${name}'s waiver is on file.`
          : `${name} can't use machines, book or reserve until a parent has signed the release form, online or on paper.`}
      </p>
      {!received && state.parentAsked ? (
        <p className="mt-2 text-sm text-secondary">
          Emailed to {state.parentAsked.email} on {formatDate(state.parentAsked.sentAt)}. Not signed
          yet.
        </p>
      ) : null}
      <AdminNotice message={null} error={error} />
      {received ? null : (
        <form
          className="mt-4 space-y-4"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            void run(() => provider.adminRecordParentWaiver(memberId, parent));
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="parent-name">Parent&apos;s name, as signed on paper</Label>
            <Input
              id="parent-name"
              required
              value={parent}
              autoComplete="off"
              onChange={(e) => setParent(e.target.value)}
            />
          </div>
          <Button type="submit" disabled={pending}>
            Paper form received
          </Button>
        </form>
      )}
      <button
        type="button"
        disabled={pending}
        onClick={() => void run(() => provider.adminParentNotNeeded(memberId))}
        className="mt-4 min-h-11 font-display text-sm text-primary-text underline-offset-2 hover:underline"
      >
        They&apos;re 18 or older
      </button>
    </section>
  );
}
