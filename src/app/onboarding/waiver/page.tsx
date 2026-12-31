"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { MemberGate } from "@/components/member-gate";
import { PageHero, PageShell } from "@/components/page-shell";
import { useData } from "@/components/providers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { WaiverBox } from "@/components/waiver-box";
import type { ContentPage, OnboardingState } from "@/lib/data";
import { formatDate } from "@/lib/format";

export default function OnboardingWaiverPage() {
  return (
    <MemberGate requireOnboardingComplete={false}>
      <WaiverStep />
    </MemberGate>
  );
}

/** Ask the site to email the form to a parent. The answer is the error, or null. */
async function emailParent(userId: string, email: string): Promise<string | null> {
  try {
    const res = await fetch("/api/account/parent-waiver", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-box-user-id": userId },
      body: JSON.stringify({ email }),
    });
    if (res.ok) return null;
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    return body.error ?? "The email could not be sent. Try again in a few minutes.";
  } catch {
    return "The email could not be sent. Try again in a few minutes.";
  }
}

function WaiverStep() {
  const { provider, currentUser, revision, bump } = useData();
  const [state, setState] = useState<OnboardingState | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [minor, setMinor] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const userId = currentUser?.id;

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    void provider.getOnboardingState(userId).then((next) => {
      if (!cancelled) setState(next);
    });
    return () => {
      cancelled = true;
    };
  }, [provider, userId, revision]);

  if (!currentUser) return null;

  async function onUnder18(email: string | null) {
    if (!userId) return;
    await provider.sayParentSigns(userId);
    const error = email ? await emailParent(userId, email) : null;
    setSendError(error);
    if (email && !error) setSentTo(email);
    setMinor(true);
    bump();
  }

  if (minor || state?.parentSigns) {
    return (
      <ParentSigns
        key={sendError ?? ""}
        asked={sentTo ? { email: sentTo, sentAt: null } : (state?.parentAsked ?? null)}
        signed={state?.waiverSignedCurrent ?? false}
        firstError={sendError}
        onSend={async (email) => {
          const error = await emailParent(currentUser.id, email);
          if (!error) {
            setSendError(null);
            setSentTo(email);
            bump();
          }
          return error;
        }}
      />
    );
  }
  return <WaiverForm onUnder18={onUnder18} />;
}

function EmailParentForm({
  button,
  onSend,
  firstError = null,
}: {
  button: string;
  onSend: (email: string) => Promise<string | null>;
  firstError?: string | null;
}) {
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(firstError);
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        setPending(true);
        setError(null);
        void onSend(email.trim())
          .then((problem) => {
            setError(problem);
            if (!problem) setEmail("");
          })
          .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not save"))
          .finally(() => setPending(false));
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="parentEmail">Your parent or guardian&apos;s email</Label>
        <Input
          id="parentEmail"
          type="email"
          required
          autoComplete="off"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>
      {error ? (
        <p className="text-sm text-accent" role="alert">
          {error}
        </p>
      ) : null}
      <Button type="submit" disabled={pending}>
        {pending ? "Sending…" : button}
      </Button>
    </form>
  );
}

/** What someone under 18 sees until their parent has signed. */
function ParentSigns({
  asked,
  signed,
  firstError,
  onSend,
}: {
  asked: { email: string; sentAt: string | null } | null;
  signed: boolean;
  firstError: string | null;
  onSend: (email: string) => Promise<string | null>;
}) {
  const router = useRouter();
  if (signed) {
    return (
      <PageShell>
        <PageHero
          eyebrow="Release form"
          title="Your parent has signed"
          description="One short step is left before you can use the shop."
        />
        <Button className="mt-8" onClick={() => router.push("/onboarding/expectations")}>
          Continue
        </Button>
      </PageShell>
    );
  }
  return (
    <PageShell>
      <PageHero
        eyebrow="Release form"
        title="A parent signs for you"
        description="You're under 18, so a parent or legal guardian has to sign before you can use machines, book or make reservations."
      />
      <div className="mt-8 max-w-lg space-y-8">
        {asked ? (
          <p
            role="status"
            className="rounded-2xl border border-primary/40 bg-primary/15 px-4 py-3 text-brown"
          >
            We emailed the form to {asked.email}
            {asked.sentAt ? ` on ${formatDate(asked.sentAt)}` : ""}. Come back here once they&apos;ve
            signed. If they can&apos;t find it, ask them to check their spam folder.
          </p>
        ) : null}
        <section>
          <h2 className="mb-4 font-display text-xl font-semibold text-brown">
            {asked ? "Send it again" : "Sign online"}
          </h2>
          <EmailParentForm button="Email my parent" onSend={onSend} firstError={firstError} />
        </section>
        <section>
          <h2 className="font-display text-xl font-semibold text-brown">Or sign on paper</h2>
          <p className="mt-2 text-charcoal">
            Come to the makerspace with your parent during open hours. They sign there, and we turn
            on your shop access.
          </p>
        </section>
        <p className="text-sm text-secondary">
          If you&apos;re 18 or older and picked this by mistake, tell us at the makerspace and
          we&apos;ll change it.
        </p>
      </div>
    </PageShell>
  );
}

function WaiverForm({ onUnder18 }: { onUnder18: (email: string | null) => Promise<void> }) {
  const { provider, currentUser, bump } = useData();
  const router = useRouter();
  const [waiver, setWaiver] = useState<ContentPage | null>(null);
  const [read, setRead] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [fullName, setFullName] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [age, setAge] = useState<"adult" | "minor" | null>(null);

  useEffect(() => {
    void provider.getWaiver().then(setWaiver);
  }, [provider]);

  if (!currentUser) return null;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!currentUser || !waiver) return;
    setError(null);
    if (!read) {
      setError("Scroll to the end of the form before signing.");
      return;
    }
    if (fullName.trim().length < 3) {
      setError("Type your full legal name as your signature.");
      return;
    }
    if (!agreed) {
      setError("Check the box to confirm you agree.");
      return;
    }
    setPending(true);
    try {
      await provider.signWaiver({
        userId: currentUser.id,
        fullNameTyped: fullName.trim(),
        agreed: true,
        version: waiver.version,
        ip: "127.0.0.1",
        userAgent: typeof navigator !== "undefined" ? navigator.userAgent : undefined,
      });
      bump();
      const state = await provider.getOnboardingState(currentUser.id);
      router.push(state.nextStep ? `/onboarding/${state.nextStep}` : "/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign the form");
    } finally {
      setPending(false);
    }
  }

  async function onPaper() {
    setPending(true);
    setError(null);
    try {
      await onUnder18(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
      setPending(false);
    }
  }

  return (
    <PageShell>
      <p className="font-display text-xs font-semibold uppercase tracking-wider text-secondary">
        Step 2 of 3
      </p>
      <PageHero
        eyebrow="Release form"
        title="Read and sign"
        description="Everyone signs this before using the makerspace. If the form changes, we'll ask you to sign the new one."
      />

      <fieldset className="mt-8 max-w-lg space-y-2">
        <legend className="mb-2 font-display text-sm font-medium text-brown">
          How old are you?
        </legend>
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
        <div className="mt-8 max-w-lg space-y-6">
          <p className="text-charcoal">
            A parent or legal guardian signs for you. We&apos;ll email them the form. You can&apos;t
            use the shop until they&apos;ve signed.
          </p>
          <EmailParentForm
            button="Email my parent"
            onSend={async (email) => {
              await onUnder18(email);
              return null;
            }}
          />
          <div>
            <p className="text-sm text-secondary">
              They can also sign on paper at the makerspace, during open hours.
            </p>
            <Button
              className="mt-3"
              type="button"
              variant="secondary"
              disabled={pending}
              onClick={() => void onPaper()}
            >
              We&apos;ll sign on paper
            </Button>
          </div>
          {error ? (
            <p className="text-sm text-accent" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      ) : null}

      {age === "adult" ? (
        <>
          <WaiverBox waiver={waiver} read={read} onRead={() => setRead(true)} />
          <form onSubmit={onSubmit} className="mt-8 max-w-lg space-y-5">
            <div className="space-y-2">
              <Label htmlFor="fullName">Type your full name</Label>
              <Input
                id="fullName"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                disabled={!read}
                autoComplete="off"
                required
              />
              <p className="text-sm text-secondary">
                Your typed name is your signature. Today&apos;s date is saved with it.
              </p>
            </div>
            <label className="flex items-start gap-3 text-sm text-charcoal">
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 rounded border-border accent-[var(--color-button)]"
                checked={agreed}
                disabled={!read}
                onChange={(e) => setAgreed(e.target.checked)}
              />
              <span>
                I am 18 or older. I have read this form (version {waiver?.version ?? "…"}) and agree
                to its terms. My typed name is my electronic signature.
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
        </>
      ) : null}
    </PageShell>
  );
}
