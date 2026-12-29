"use client";

import { useEffect, useState } from "react";
import { useData } from "@/components/providers";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * The class discount code, for an active member. The server decides who gets
 * it. Everyone else, and everyone while staff have set no code, sees nothing.
 */
export function MemberCodeCard({ className }: { className?: string }) {
  const { provider, currentUser, revision } = useData();
  const [loaded, setLoaded] = useState<{ userId: string; code: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const userId = currentUser?.status === "active" ? currentUser.id : null;

  useEffect(() => {
    // Asking while signed out would look like a session that ended.
    if (!userId) return;
    let cancelled = false;
    provider
      .getMemberClassCode()
      .then((code) => {
        if (!cancelled) setLoaded(code ? { userId, code } : null);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [provider, userId, revision]);

  // Not the code of whoever was signed in a moment ago.
  if (!loaded || loaded.userId !== userId) return null;
  const { code } = loaded;

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      // Blocked by the browser: the code is on the page to type.
    }
  }

  return (
    <section
      aria-label="Your member discount code"
      className={cn(
        "rounded-[1.5rem] border border-primary/40 bg-primary/10 px-5 py-5 sm:px-7",
        className,
      )}
    >
      <p className="eyebrow">Your member discount code</p>
      <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-3">
        <p className="break-all font-display text-2xl font-semibold tracking-wide text-brown">
          {code}
        </p>
        <Button type="button" size="sm" variant="outline" onClick={() => void copy()}>
          {copied ? "Copied" : "Copy code"}
        </Button>
      </div>
      <p className="mt-3 max-w-2xl text-sm leading-relaxed text-secondary">
        Signing up for a class? Choose your ticket on Zeffy, enter this code before you pay, and
        press Check. The amount off depends on the class. The code is for members, so please keep it
        to yourself.
      </p>
    </section>
  );
}
