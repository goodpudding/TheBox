"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AdminShell } from "@/components/admin-shell";
import { WishlistFundraisingForm } from "@/components/admin/wishlist-fundraising-form";
import { WishlistItemEditor } from "@/components/admin/wishlist-item-editor";
import { StatusPill } from "@/components/status-pill";
import { useData } from "@/components/providers";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/format";
import type { WishlistCatalog, WishlistPurchaseReportView } from "@/lib/data";

export default function AdminWishlistPage() {
  const { provider, currentUser, revision, bump } = useData();
  const [catalog, setCatalog] = useState<WishlistCatalog | null>(null);
  const [reports, setReports] = useState<WishlistPurchaseReportView[]>([]);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      setCatalog(await provider.getWishlistCatalog());
      setReports(await provider.adminListWishlistPurchaseReports());
    })();
  }, [provider, revision]);

  const pendingReports = useMemo(
    () => reports.filter((r) => r.status === "pending"),
    [reports],
  );
  async function run(label: string, fn: () => Promise<unknown>) {
    if (!currentUser) return;
    setPendingId(label);
    setError(null);
    setMessage(null);
    try {
      await fn();
      bump();
      setMessage("Updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update");
    } finally {
      setPendingId(null);
    }
  }

  return (
    <AdminShell
      title="Wishlist"
      description="Every item in one list: add, edit, mark purchased or remove. Guest “I bought this” reports wait at the top until you say they landed."
    >
      <p className="mb-8 text-sm text-secondary">
        Public page:{" "}
        <Link href="/wishlist" className="text-primary-text underline">
          /wishlist
        </Link>
        . This site never takes card payments itself: money goes through the
        Zeffy donation form, and store links stay on an item until it is
        marked purchased.
      </p>

      {error ? (
        <p className="mb-4 rounded-2xl border border-accent/40 bg-accent/15 px-4 py-3 text-brown">
          {error}
        </p>
      ) : null}
      {message ? (
        <p className="mb-4 rounded-2xl border border-primary/30 bg-primary/10 px-4 py-3 text-brown">
          {message}
        </p>
      ) : null}

      <section>
        <p className="eyebrow">Inbox</p>
        <h2 className="mt-2 font-display text-xl font-semibold text-brown">
          Purchase reports
        </h2>
        {pendingReports.length === 0 ? (
          <p className="mt-4 text-secondary">No pending reports.</p>
        ) : (
          <ul className="mt-6 space-y-6">
            {pendingReports.map((row) => (
              <li
                key={row.id}
                className="border-b border-border pb-6 last:border-0"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-display text-lg font-semibold text-brown">
                      {row.itemName}
                    </p>
                    <p className="mt-1 text-sm text-secondary">
                      {row.itemModel} · {row.name} · {row.email}
                    </p>
                    <p className="mt-1 text-sm text-secondary">
                      Reported {formatDateTime(row.createdAt)}
                    </p>
                    {row.note ? (
                      <p className="mt-2 text-sm text-charcoal">{row.note}</p>
                    ) : null}
                  </div>
                  <StatusPill tone="warn">Pending</StatusPill>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    disabled={pendingId !== null}
                    onClick={() =>
                      void run(`confirm-${row.id}`, () =>
                        provider.adminConfirmWishlistPurchase(
                          row.id,
                          currentUser!.id,
                        ),
                      )
                    }
                  >
                    Confirm — mark purchased
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={pendingId !== null}
                    onClick={() =>
                      void run(`dismiss-${row.id}`, () =>
                        provider.adminDismissWishlistPurchase(
                          row.id,
                          currentUser!.id,
                        ),
                      )
                    }
                  >
                    Dismiss
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {catalog ? (
        <WishlistFundraisingForm view={catalog.fundraising} />
      ) : null}
      {catalog ? (
        <WishlistItemEditor zones={catalog.zones} items={catalog.items} />
      ) : null}
    </AdminShell>
  );
}
