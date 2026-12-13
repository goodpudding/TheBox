"use client";

import { useMemo, useState, type FormEvent } from "react";
import { AdminNotice } from "@/components/admin/admin-notice";
import { useData } from "@/components/providers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatWishlistPrice, hasWishlistPrice } from "@/lib/data/wishlist";
import { formatDateTime } from "@/lib/format";
import type { WishlistItem, WishlistItemView, WishlistZone } from "@/lib/data";

type Draft = {
  id?: string;
  zoneId: string;
  name: string;
  model: string;
  qty: string;
  price: string;
  estimated: boolean;
  url: string;
  note: string;
};

function draftFrom(item: WishlistItem): Draft {
  return {
    id: item.id,
    zoneId: item.zoneId,
    name: item.name,
    model: item.model,
    qty: String(item.qty),
    price: (item.priceCents / 100).toFixed(2),
    estimated: item.estimated,
    url: item.url ?? "",
    note: item.note ?? "",
  };
}

type StatusFilter = "all" | "needed" | "fulfilled";

/**
 * Every wishlist item in one list: add, edit, mark purchased or remove,
 * the same way for all of them.
 */
export function WishlistItemEditor({
  zones,
  items,
}: {
  zones: WishlistZone[];
  items: WishlistItemView[];
}) {
  const { provider, currentUser, bump } = useData();
  const [zoneId, setZoneId] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const zoneOrder = useMemo(
    () => new Map(zones.map((z) => [z.id, z.sortOrder])),
    [zones],
  );
  const shown = useMemo(
    () =>
      items
        .filter((i) => zoneId === "all" || i.zoneId === zoneId)
        .filter((i) => statusFilter === "all" || i.status === statusFilter)
        .sort(
          (a, b) =>
            (zoneOrder.get(a.zoneId) ?? 0) - (zoneOrder.get(b.zoneId) ?? 0) ||
            a.sortOrder - b.sortOrder,
        ),
    [items, zoneId, statusFilter, zoneOrder],
  );
  const neededCount = items.filter((i) => i.status === "needed").length;
  const newItemZone = zoneId !== "all" ? zoneId : zones[0]?.id ?? "";

  async function onMark(item: WishlistItem) {
    if (!currentUser) return;
    setError(null);
    setMessage(null);
    try {
      await provider.adminMarkWishlistPurchased(item.id, currentUser.id);
      setMessage(`Marked ${item.name} purchased. It is off the public list.`);
      bump();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update.");
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!draft) return;
    setPending(true);
    setError(null);
    setMessage(null);
    try {
      const saved = await provider.adminSaveWishlistItem({
        id: draft.id,
        zoneId: draft.zoneId,
        name: draft.name,
        model: draft.model,
        qty: Number(draft.qty),
        priceCents: Math.round(Number(draft.price) * 100),
        estimated: draft.estimated,
        url: draft.url.trim() || null,
        note: draft.note.trim() || null,
      });
      setMessage(`Saved ${saved.name}.`);
      setZoneId(saved.zoneId);
      setDraft(null);
      bump();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save.");
    } finally {
      setPending(false);
    }
  }

  async function onDelete(item: WishlistItem) {
    if (!window.confirm(`Take ${item.name} off the wishlist?`)) return;
    setError(null);
    setMessage(null);
    try {
      await provider.adminDeleteWishlistItem(item.id);
      setMessage(`Removed ${item.name}.`);
      bump();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove.");
    }
  }

  return (
    <section className="mt-14 border-t border-border pt-10">
      <p className="eyebrow">Items</p>
      <h2 className="mt-2 font-display text-xl font-semibold text-brown">
        Everything on the wishlist
      </h2>
      <p className="mt-2 max-w-2xl text-sm text-secondary">
        {neededCount} still needed, {items.length - neededCount} purchased. Mark
        an item purchased when someone bought it in the shop or emailed you;
        it leaves the public list.
      </p>
      <div className="mt-4">
        <AdminNotice message={message} error={error} />
      </div>

      {draft ? (
        <form onSubmit={(e) => void onSubmit(e)} className="max-w-xl space-y-5">
          <h3 className="font-display text-lg font-semibold text-brown">
            {draft.id ? "Edit item" : "Add an item"}
          </h3>
          <div className="space-y-2">
            <Label htmlFor="wl-zone">Zone</Label>
            <select
              id="wl-zone"
              value={draft.zoneId}
              onChange={(e) => setDraft({ ...draft, zoneId: e.target.value })}
              className="h-11 w-full rounded-full border border-border bg-surface px-4 text-charcoal"
            >
              {zones.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="wl-name">Item</Label>
            <Input
              id="wl-name"
              required
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="wl-model">Exact model</Label>
            <Input
              id="wl-model"
              value={draft.model}
              onChange={(e) => setDraft({ ...draft, model: e.target.value })}
            />
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="wl-price">Price each ($)</Label>
              <Input
                id="wl-price"
                required
                inputMode="decimal"
                value={draft.price}
                onChange={(e) => setDraft({ ...draft, price: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="wl-qty">How many</Label>
              <Input
                id="wl-qty"
                required
                inputMode="numeric"
                value={draft.qty}
                onChange={(e) => setDraft({ ...draft, qty: e.target.value })}
              />
            </div>
          </div>
          <label className="flex items-center gap-3 text-charcoal">
            <input
              type="checkbox"
              className="size-5"
              checked={draft.estimated}
              onChange={(e) => setDraft({ ...draft, estimated: e.target.checked })}
            />
            The price is an estimate
          </label>
          <div className="space-y-2">
            <Label htmlFor="wl-url">Link to buy it (optional)</Label>
            <Input
              id="wl-url"
              type="url"
              placeholder="https://"
              value={draft.url}
              onChange={(e) => setDraft({ ...draft, url: e.target.value })}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="wl-note">Note (optional)</Label>
            <Input
              id="wl-note"
              value={draft.note}
              onChange={(e) => setDraft({ ...draft, note: e.target.value })}
            />
          </div>
          <div className="flex flex-wrap gap-3">
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save item"}
            </Button>
            <Button type="button" variant="outline" onClick={() => setDraft(null)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <>
          <div className="mt-6 flex flex-wrap items-end gap-3">
            <div className="space-y-2">
              <Label htmlFor="wl-filter">Zone</Label>
              <select
                id="wl-filter"
                value={zoneId}
                onChange={(e) => setZoneId(e.target.value)}
                className="h-11 rounded-full border border-border bg-surface px-4 text-charcoal"
              >
                <option value="all">All zones</option>
                {zones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="wl-status">Show</Label>
              <select
                id="wl-status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                className="h-11 rounded-full border border-border bg-surface px-4 text-charcoal"
              >
                <option value="all">All items</option>
                <option value="needed">Still needed</option>
                <option value="fulfilled">Purchased</option>
              </select>
            </div>
            <Button
              type="button"
              disabled={!newItemZone}
              onClick={() => {
                setMessage(null);
                setError(null);
                setDraft({
                  zoneId: newItemZone,
                  name: "",
                  model: "",
                  qty: "1",
                  price: "",
                  estimated: false,
                  url: "",
                  note: "",
                });
              }}
            >
              Add an item
            </Button>
          </div>
          <ul className="mt-6 divide-y divide-border border-y border-border">
            {shown.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="min-w-0">
                  <p className="font-display font-semibold text-brown">{item.name}</p>
                  <p className="text-sm text-secondary">
                    {[
                      item.zoneName,
                      item.model || null,
                      hasWishlistPrice(item)
                        ? `${formatWishlistPrice(item.priceCents, item.estimated)}${item.qty > 1 ? ` × ${item.qty}` : ""}`
                        : `Any brand${item.qty > 1 ? ` × ${item.qty}` : ""}`,
                      item.tier === "stretch" ? "stretch goal" : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  <p className="text-sm">
                    {item.status === "fulfilled" ? (
                      <span className="text-primary-text">
                        Purchased
                        {item.fulfilledAt ? ` ${formatDateTime(item.fulfilledAt)}` : ""}
                        {item.fulfilledBy === "zeffy" ? " · paid on Zeffy" : ""}
                      </span>
                    ) : (
                      <span className="text-secondary">
                        Still needed
                        {item.pendingReportCount > 0
                          ? ` · ${item.pendingReportCount} report${item.pendingReportCount === 1 ? "" : "s"} waiting above`
                          : ""}
                      </span>
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    aria-label={`Edit ${item.name}`}
                    onClick={() => {
                      setMessage(null);
                      setError(null);
                      setDraft(draftFrom(item));
                    }}
                  >
                    Edit
                  </Button>
                  {item.status === "needed" ? (
                    <Button
                      type="button"
                      variant="outline"
                      aria-label={`Mark ${item.name} purchased`}
                      onClick={() => void onMark(item)}
                    >
                      Mark purchased
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="ghost"
                    aria-label={`Remove ${item.name}`}
                    onClick={() => void onDelete(item)}
                  >
                    Remove
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          {shown.length === 0 ? (
            <p className="mt-4 text-secondary">Nothing matches these filters.</p>
          ) : null}
        </>
      )}
    </section>
  );
}
