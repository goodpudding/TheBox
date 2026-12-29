"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { AdminNotice } from "@/components/admin/admin-notice";
import { useData } from "@/components/providers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDateTime } from "@/lib/format";
import type { MemberClassCode } from "@/lib/member-class-code";

/** The code members see on their dashboard and type at Zeffy checkout. */
export function MemberClassCodeForm() {
  const { provider, revision, bump } = useData();
  const [saved, setSaved] = useState<MemberClassCode | null>(null);
  const [code, setCode] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    provider
      .adminGetMemberClassCode()
      .then((next) => {
        if (cancelled) return;
        setSaved(next);
        setCode(next.code);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load the code.");
      });
    return () => {
      cancelled = true;
    };
  }, [provider, revision]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    setMessage(null);
    try {
      const next = await provider.adminSaveMemberClassCode(code);
      setSaved(next);
      setCode(next.code);
      setMessage(
        next.code
          ? `Saved. Active members now see ${next.code}.`
          : "Saved. Members are not shown a code.",
      );
      bump();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section id="member-class-code" className="mb-12 max-w-xl border-b border-border pb-10">
      <h2 className="font-display text-xl font-semibold text-brown">
        Member class discount code
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-secondary">
        Members with an active membership see this when they sign in, and enter it on Zeffy to get
        the member price. Visitors, day passes and lapsed members never see it. One-time gift codes
        are separate, under{" "}
        <Link href="/admin/codes" className="text-primary-text underline">
          Codes
        </Link>
        .
      </p>
      <form onSubmit={(e) => void onSubmit(e)} className="mt-6 space-y-5">
        <AdminNotice message={message} error={error} />
        <div className="space-y-2">
          <Label htmlFor="member-class-code-input">Code</Label>
          <Input
            id="member-class-code-input"
            value={code}
            disabled={!saved}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            aria-describedby="member-class-code-help"
            onChange={(e) => setCode(e.target.value)}
          />
          <p id="member-class-code-help" className="text-sm text-secondary">
            Changing it here does not change Zeffy, so make the same code there first. Leave it
            empty to show no code.
            {saved?.updatedAt ? ` Last changed ${formatDateTime(saved.updatedAt)}.` : ""}
          </p>
        </div>
        <Button type="submit" disabled={pending || !saved}>
          {pending ? "Saving…" : "Save member code"}
        </Button>
      </form>
    </section>
  );
}
