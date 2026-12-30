"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { PageHero, PageShell } from "@/components/page-shell";
import { Button } from "@/components/ui/button";
import { signInLinkCallback } from "@/lib/sign-in-link";

export default function SignInLinkPage() {
  return (
    <Suspense>
      <SignInLink />
    </Suspense>
  );
}

/**
 * Where a link an admin emailed lands. Opening the page uses nothing up; the
 * button does. It is a button and not a link, so a mail scanner that follows
 * the links it finds stops here.
 */
function SignInLink() {
  const params = useSearchParams();
  const [opening, setOpening] = useState(false);
  const callback = signInLinkCallback(params);

  if (!callback) {
    return (
      <PageShell className="max-w-lg">
        <PageHero
          eyebrow="Sign in"
          title="This link is not complete"
          description="Open it again from the email, or ask the makerspace for a new one."
        />
      </PageShell>
    );
  }
  return (
    <PageShell className="max-w-lg">
      <PageHero
        eyebrow="Welcome"
        title="Your account is ready"
        description={`Press the button to sign in as ${params.get("email")}.`}
      />
      <Button
        className="mt-8"
        size="lg"
        type="button"
        disabled={opening}
        onClick={() => {
          setOpening(true);
          window.location.assign(callback);
        }}
      >
        {opening ? "Signing in…" : "Sign in"}
      </Button>
    </PageShell>
  );
}
