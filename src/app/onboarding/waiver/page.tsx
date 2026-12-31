"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { MemberGate } from "@/components/member-gate";
import { PageHero, PageShell } from "@/components/page-shell";
import { useData } from "@/components/providers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ContentPage } from "@/lib/data";

export default function OnboardingWaiverPage() {
  return (
    <MemberGate requireOnboardingComplete={false}>
      <WaiverForm />
    </MemberGate>
  );
}

function WaiverForm() {
  const { provider, currentUser, revision, bump } = useData();
  const router = useRouter();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [waiver, setWaiver] = useState<ContentPage | null>(null);
  const [scrolledToEnd, setScrolledToEnd] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [fullName, setFullName] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [age, setAge] = useState<"adult" | "minor" | null>(null);
  const [parentSigns, setParentSigns] = useState(false);
  const userId = currentUser?.id;

  useEffect(() => {
    void provider.getWaiver().then(setWaiver);
  }, [provider]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    void provider.getOnboardingState(userId).then((state) => {
      if (!cancelled) setParentSigns(state.parentSigns);
    });
    return () => {
      cancelled = true;
    };
  }, [provider, userId, revision]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !waiver) return;
    // Short content may already fit
    if (el.scrollHeight <= el.clientHeight + 4) setScrolledToEnd(true);
  }, [waiver]);

  if (!currentUser) return null;

  function onScroll() {
    const el = scrollRef.current;
    if (!el) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 12) {
      setScrolledToEnd(true);
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!currentUser) return;
    setError(null);
    if (!scrolledToEnd) {
      setError("Scroll through the full waiver before signing.");
      return;
    }
    if (!agreed) {
      setError("Check the box to confirm you agree.");
      return;
    }
    if (fullName.trim().length < 3) {
      setError("Type your full legal name as your signature.");
      return;
    }
    if (age !== "adult") {
      setError("Tell us whether you're 18 or older.");
      return;
    }
    setPending(true);
    try {
      await provider.signWaiver({
        userId: currentUser.id,
        fullNameTyped: fullName.trim(),
        agreed: true,
        ip: "127.0.0.1",
        userAgent:
          typeof navigator !== "undefined" ? navigator.userAgent : undefined,
      });
      bump();
      const state = await provider.getOnboardingState(currentUser.id);
      router.push(
        state.nextStep ? `/onboarding/${state.nextStep}` : "/dashboard",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign waiver");
    } finally {
      setPending(false);
    }
  }

  async function onUnder18() {
    if (!currentUser) return;
    setPending(true);
    setError(null);
    try {
      await provider.sayParentSigns(currentUser.id);
      setParentSigns(true);
      bump();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    } finally {
      setPending(false);
    }
  }

  if (parentSigns) {
    return (
      <PageShell>
        <PageHero
          eyebrow="Liability waiver"
          title="A parent signs for you"
          description="You're under 18, so your parent or guardian needs to sign your waiver."
        />
        <div className="mt-8 max-w-2xl space-y-4 text-charcoal">
          <p>
            Come to the makerspace with your parent during open hours. They sign a paper waiver, and
            we turn on your shop access then.
          </p>
          <p>Until then you can&apos;t use machines, book classes here or make reservations.</p>
          <p className="text-sm text-secondary">
            If you&apos;re 18 or older and picked this by mistake, tell us at the shop and
            we&apos;ll change it.
          </p>
        </div>
      </PageShell>
    );
  }

  return (
    <PageShell>
      <p className="font-display text-xs font-semibold uppercase tracking-wider text-secondary">
        Step 2 of 3
      </p>
      <PageHero
        eyebrow="Liability waiver"
        title="Read and sign"
        description="You must scroll the full text, type your name, and check the box. A new signature is required whenever the waiver version changes."
      />

      <div
        ref={scrollRef}
        onScroll={onScroll}
        className="mt-8 max-h-[min(55vh,28rem)] overflow-y-auto rounded-2xl border border-border bg-surface p-5 sm:p-6"
      >
        {waiver ? (
          <>
            <p className="font-display text-xs uppercase tracking-wider text-secondary">
              Version {waiver.version}
            </p>
            <h2 className="mt-2 font-display text-xl font-semibold text-brown">
              {waiver.title}
            </h2>
            <div
              className="prose-cms mt-4"
              dangerouslySetInnerHTML={{ __html: waiver.html }}
            />
          </>
        ) : (
          <p className="text-secondary">Loading waiver…</p>
        )}
      </div>
      {!scrolledToEnd ? (
        <p className="mt-3 font-display text-sm text-secondary">
          Keep scrolling to unlock the signature fields.
        </p>
      ) : (
        <p className="mt-3 font-display text-sm text-primary-text">
          Full waiver reviewed — you can sign below.
        </p>
      )}

      <form onSubmit={onSubmit} className="mt-8 max-w-lg space-y-5">
        <fieldset className="space-y-2">
          <legend className="font-display text-sm font-medium text-brown">How old are you?</legend>
          {(
            [
              ["adult", "18 or older"],
              ["minor", "Under 18"],
            ] as const
          ).map(([value, label]) => (
            <label
              key={value}
              className="flex min-h-11 cursor-pointer items-center gap-3 rounded-2xl border border-border bg-surface px-4 py-2 text-charcoal"
            >
              <input
                type="radio"
                name="age"
                className="size-5"
                checked={age === value}
                onChange={() => {
                  setAge(value);
                  setError(null);
                }}
              />
              {label}
            </label>
          ))}
        </fieldset>
        {age === "minor" ? (
          <div className="space-y-4">
            <p className="text-charcoal">
              Your parent or guardian needs to sign a paper waiver at the makerspace. You can&apos;t
              use the shop until they have.
            </p>
            {error ? (
              <p className="text-sm text-accent" role="alert">
                {error}
              </p>
            ) : null}
            <Button type="button" disabled={pending} onClick={() => void onUnder18()}>
              I&apos;m under 18, continue
            </Button>
          </div>
        ) : (
          <>
        <div className="space-y-2">
          <Label htmlFor="fullName">Type your full name</Label>
          <Input
            id="fullName"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            disabled={!scrolledToEnd}
            placeholder={currentUser.displayName}
            required
          />
        </div>
        <label className="flex items-start gap-3 text-sm text-charcoal">
          <input
            type="checkbox"
            className="mt-1 h-4 w-4 rounded border-border accent-[var(--color-button)]"
            checked={agreed}
            disabled={!scrolledToEnd}
            onChange={(e) => setAgreed(e.target.checked)}
          />
          <span>
            I have read this waiver (version {waiver?.version ?? "…"}) and agree
            to its terms. My typed name is my electronic signature.
          </span>
        </label>
        {error ? (
          <p className="text-sm text-accent" role="alert">
            {error}
          </p>
        ) : null}
        <Button type="submit" disabled={pending || !scrolledToEnd}>
          {pending ? "Signing…" : "Sign waiver"}
        </Button>
          </>
        )}
      </form>
    </PageShell>
  );
}
