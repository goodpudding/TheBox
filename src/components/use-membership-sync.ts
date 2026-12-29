"use client";

import { useEffect, useRef } from "react";
import { useData } from "@/components/providers";
import { isLiveDataMode } from "@/lib/data/mode";

/**
 * Someone who paid on Zeffy can sign in before their payment has reached their
 * account here. Look for it once per visit, so they do not have to open the
 * Account page first to be counted as a member.
 */
export function useMembershipSync(): void {
  const { currentUser, refreshUser } = useData();
  const askedFor = useRef<string | null>(null);
  const userId =
    currentUser?.status === "pending" || currentUser?.status === "lapsed"
      ? currentUser.id
      : null;

  useEffect(() => {
    if (!isLiveDataMode() || !userId || askedFor.current === userId) return;
    askedFor.current = userId;
    void (async () => {
      try {
        const res = await fetch("/api/account/sync-membership", {
          method: "POST",
          cache: "no-store",
        });
        if (!res.ok) return;
        const { applied } = (await res.json()) as { applied?: number };
        if (applied) await refreshUser();
      } catch {
        // The dashboard works without it. The Account page asks again.
      }
    })();
  }, [userId, refreshUser]);
}
