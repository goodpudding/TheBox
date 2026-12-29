"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AdminShell } from "@/components/admin-shell";
import { AddPersonForm } from "@/components/admin/add-person-form";
import { PendingCheckoffQueue } from "@/components/pending-checkoff-queue";
import { StatusPill } from "@/components/status-pill";
import { useData } from "@/components/providers";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatTier } from "@/lib/utils";
import type { MembershipStatus, User } from "@/lib/data";

function statusTone(
  status: MembershipStatus,
): "ok" | "warn" | "danger" | "info" | "muted" {
  if (status === "active") return "ok";
  if (status === "lapsed") return "warn";
  if (status === "suspended") return "danger";
  if (status === "pending") return "info";
  return "muted";
}

export default function AdminMembersPage() {
  const { provider, revision, currentUser } = useData();
  const [query, setQuery] = useState("");
  const [loaded, setLoaded] = useState<{
    query: string;
    revision: number;
    rows: User[];
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void provider.adminListMembers(query).then((rows) => {
      if (!cancelled) setLoaded({ query, revision, rows });
    });
    return () => {
      cancelled = true;
    };
  }, [provider, revision, query]);

  // Rows that answer an earlier search are not shown: it is loading until the
  // list for what is in the box now arrives.
  const current =
    loaded?.query === query && loaded.revision === revision ? loaded : null;
  const loading = current === null;
  const members = current?.rows ?? [];

  return (
    <AdminShell
      title="Members"
      description="Search members, open a profile, and manage status, badges, and certifications."
    >
      <section className="mb-10">
        <h2 className="font-display text-lg font-semibold text-brown">
          Ready for checkoff
        </h2>
        <p className="mt-1 max-w-xl text-sm text-secondary leading-relaxed">
          Members who passed a knowledge quiz and still need hands-on checkoff.
          Tool champions can also clear these from their dashboard for machines
          they steward.
        </p>
        <PendingCheckoffQueue
          className="mt-4"
          memberHref={(id) => `/admin/members/${id}`}
          allowInlineCheckoff
        />
      </section>

      {currentUser?.role === "admin" ? <AddPersonForm /> : null}

      <div className="max-w-md space-y-2">
        <Label htmlFor="member-search">Search</Label>
        <Input
          id="member-search"
          type="search"
          placeholder="Name or email"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <div className="mt-8 overflow-x-auto">
        {loading ? (
          <p className="text-secondary">Loading…</p>
        ) : members.length === 0 ? (
          <p className="text-secondary">No members match that search.</p>
        ) : (
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead>
              <tr className="border-b border-border font-display text-xs uppercase tracking-wider text-secondary">
                <th className="py-3 pr-4 font-semibold">Name</th>
                <th className="py-3 pr-4 font-semibold">Email</th>
                <th className="py-3 pr-4 font-semibold">Role</th>
                <th className="py-3 pr-4 font-semibold">Status</th>
                <th className="py-3 font-semibold">Tier</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {members.map((m) => (
                <tr key={m.id}>
                  <td className="py-3 pr-4">
                    <Link
                      href={`/admin/members/${m.id}`}
                      className="font-display font-semibold text-brown hover:underline"
                    >
                      {m.displayName}
                    </Link>
                  </td>
                  <td className="py-3 pr-4 text-secondary">{m.email}</td>
                  <td className="py-3 pr-4 capitalize text-charcoal">{m.role}</td>
                  <td className="py-3 pr-4">
                    <StatusPill tone={statusTone(m.status)}>{m.status}</StatusPill>
                  </td>
                  <td className="py-3 text-charcoal">{formatTier(m.tier)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </AdminShell>
  );
}
