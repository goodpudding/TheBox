"use client";

import {
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AdminShell } from "@/components/admin-shell";
import { EmailSignInLink } from "@/components/admin/email-sign-in-link";
import { ParentWaiver } from "@/components/admin/parent-waiver";
import { MemberAccessForm } from "@/components/admin/member-access-form";
import { RedeemForMember } from "@/components/admin/redeem-for-member";
import { StatusPill } from "@/components/status-pill";
import { useData } from "@/components/providers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { normalizeBadgeUid } from "@/lib/data/badge-uid";
import { formatDateTime } from "@/lib/format";
import { formatShopPin } from "@/lib/workstation/pin-policy";
import { formatMoneyExact, formatTier } from "@/lib/utils";
import { ledgerKindLabel } from "@/lib/credits";
import type {
  AuditEvent,
  Badge,
  Booking,
  ClassSessionView,
  CreditWallet,
  Machine,
  MembershipStatus,
  Reservation,
  UsageSession,
  User,
  UserCertificationView,
  WaiverSignature,
} from "@/lib/data";

const STATUSES: MembershipStatus[] = [
  "active",
  "lapsed",
  "suspended",
  "pending",
];

const selectClass =
  "flex h-11 w-full rounded-full border border-border bg-surface px-4 font-display text-sm text-charcoal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

function statusTone(
  status: MembershipStatus,
): "ok" | "warn" | "danger" | "info" | "muted" {
  if (status === "active") return "ok";
  if (status === "lapsed") return "warn";
  if (status === "suspended") return "danger";
  if (status === "pending") return "info";
  return "muted";
}

function certTone(
  status: UserCertificationView["status"],
): "ok" | "warn" | "danger" | "info" | "muted" {
  if (status === "certified") return "ok";
  if (status === "knowledge_passed") return "info";
  if (status === "expired") return "warn";
  if (status === "revoked") return "danger";
  return "muted";
}

export default function AdminMemberDetailPage() {
  const params = useParams();
  const id = typeof params.id === "string" ? params.id : "";
  const { provider, currentUser, revision, bump } = useData();

  const [member, setMember] = useState<User | null | undefined>(undefined);
  const [badges, setBadges] = useState<Badge[]>([]);
  const [allBadges, setAllBadges] = useState<Badge[]>([]);
  const [waivers, setWaivers] = useState<WaiverSignature[]>([]);
  const [certs, setCerts] = useState<UserCertificationView[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [classes, setClasses] = useState<ClassSessionView[]>([]);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [machines, setMachines] = useState<Machine[]>([]);
  const [usage, setUsage] = useState<UsageSession[]>([]);
  const [audit, setAudit] = useState<AuditEvent[]>([]);
  const [wallet, setWallet] = useState<CreditWallet | null>(null);
  const [grantAmount, setGrantAmount] = useState("50");
  const [grantNote, setGrantNote] = useState("");
  const [grantPaymentId, setGrantPaymentId] = useState("");

  const [status, setStatus] = useState<MembershipStatus>("pending");
  const [linkBadgeId, setLinkBadgeId] = useState("");
  const [newBadgeLabel, setNewBadgeLabel] = useState("");
  const [linkUid, setLinkUid] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmPinReset, setConfirmPinReset] = useState(false);
  const [temporaryPin, setTemporaryPin] = useState<string | null>(null);
  const [editingCertId, setEditingCertId] = useState<string | null>(null);
  const [revokeReasons, setRevokeReasons] = useState<Record<string, string>>(
    {},
  );

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    void (async () => {
      try {
        const [
          m,
          linked,
          catalog,
          waiverRows,
          certRows,
          bookingRows,
          classRows,
          reservationRows,
          machineRows,
          usageRows,
          auditRows,
          creditWallet,
        ] = await Promise.all([
          provider.getMember(id),
          provider.listBadges(id),
          provider.adminListBadges(),
          provider.listWaiverHistory(id),
          provider.getCertifications(id),
          provider.listBookingsForUser(id),
          provider.listClasses({ upcomingOnly: false }),
          provider.listReservations({ userId: id }),
          provider.listMachines(),
          provider.getUsage(id),
          provider.adminListAuditEvents(id),
          provider.getCreditWallet(id),
        ]);
        if (cancelled) return;
        setMember(m);
        if (m) setStatus(m.status);
        setBadges(linked);
        setAllBadges(catalog);
        setWaivers(waiverRows);
        setCerts(certRows);
        setBookings(bookingRows);
        setClasses(classRows);
        setReservations(reservationRows);
        setMachines(machineRows);
        setUsage(
          [...usageRows]
            .sort(
              (a, b) =>
                new Date(b.startedAt).getTime() -
                new Date(a.startedAt).getTime(),
            )
            .slice(0, 10),
        );
        setAudit(auditRows);
        setWallet(creditWallet);
      } catch (err) {
        if (!cancelled) {
          setMember(null);
          setError(err instanceof Error ? err.message : "Failed to load");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, provider, revision]);

  const unlinkedBadges = useMemo(
    () => allBadges.filter((b) => b.userId == null),
    [allBadges],
  );

  const machineName = useMemo(() => {
    const map = Object.fromEntries(machines.map((m) => [m.id, m.name]));
    return (mid: string) => map[mid] ?? mid;
  }, [machines]);

  const classTitle = useMemo(() => {
    const map = Object.fromEntries(classes.map((c) => [c.id, c.title]));
    return (cid: string) => map[cid] ?? cid;
  }, [classes]);

  async function onSaveProfile(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!member) return;
    setPending(true);
    setError(null);
    setMessage(null);
    const form = new FormData(e.currentTarget);
    try {
      const updated = await provider.updateMemberProfile(member.id, {
        firstName: String(form.get("firstName") ?? ""),
        lastName: String(form.get("lastName") ?? ""),
        phone: String(form.get("phone") ?? ""),
        emergencyContactName: String(form.get("emergencyContactName") ?? ""),
        emergencyContactPhone: String(form.get("emergencyContactPhone") ?? ""),
        emergencyContactRelation: String(
          form.get("emergencyContactRelation") ?? "",
        ),
      });
      setMember(updated);
      bump();
      setMessage("Profile saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save profile");
    } finally {
      setPending(false);
    }
  }

  async function onStatusChange(next: MembershipStatus) {
    if (!member || !currentUser) return;
    setPending(true);
    setError(null);
    setMessage(null);
    try {
      const updated = await provider.adminUpdateMemberStatus(
        member.id,
        next,
        currentUser.id,
      );
      setMember(updated);
      setStatus(updated.status);
      bump();
      setMessage(`Status set to ${next}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update status");
    } finally {
      setPending(false);
    }
  }

  async function onGrantCredits(e: FormEvent) {
    e.preventDefault();
    if (!member || !currentUser) return;
    const dollars = Number.parseFloat(grantAmount);
    if (!Number.isFinite(dollars) || dollars === 0) {
      setError("Enter a non-zero dollar amount (negative is an adjustment).");
      return;
    }
    setPending(true);
    setError(null);
    setMessage(null);
    try {
      const already = new Set((wallet?.entries ?? []).map((entry) => entry.id));
      const entry = await provider.adminGrantCredits({
        userId: member.id,
        amountCents: Math.round(dollars * 100),
        actorId: currentUser.id,
        note: grantNote.trim() || undefined,
        sourcePaymentId: grantPaymentId.trim() || null,
      });
      // A number that was applied before comes back as the old entry, and
      // nothing is added. Say so, in place of "applied".
      if (entry.userId !== member.id) {
        setError("That number was already applied to another member. Nothing was added.");
        return;
      }
      if (already.has(entry.id)) {
        setError(
          `That number was already applied here on ${formatDateTime(entry.occurredAt)}. Nothing was added.`,
        );
        return;
      }
      setGrantNote("");
      setGrantPaymentId("");
      bump();
      setMessage(
        grantPaymentId.trim()
          ? "Applied as credit."
          : "Credit ledger updated.",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not grant credits");
    } finally {
      setPending(false);
    }
  }

  async function onResetShopPin() {
    if (!member || !currentUser) return;
    setPending(true);
    setError(null);
    setMessage(null);
    setTemporaryPin(null);
    try {
      const result = await provider.adminResetMemberKioskPin(
        member.id,
        currentUser.id,
      );
      const res = await fetch(`/api/admin/members/${member.id}/kiosk-pin`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-box-user-id": currentUser.id,
        },
        body: JSON.stringify({ temporaryPin: result.temporaryPin }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(body.error ?? "Could not reset shop PIN");
      }
      setMember(result.user);
      setTemporaryPin(result.temporaryPin);
      setConfirmPinReset(false);
      bump();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reset shop PIN");
    } finally {
      setPending(false);
    }
  }

  async function onToggleTeacher() {
    if (!member || !currentUser) return;
    setPending(true);
    setError(null);
    setMessage(null);
    try {
      const updated = await provider.adminSetMemberTeacher(
        member.id,
        !member.isTeacher,
        currentUser.id,
      );
      setMember(updated);
      bump();
      setMessage(
        updated.isTeacher
          ? "Marked as teacher — can publish interest boards."
          : "Teacher flag removed.",
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not update teacher flag",
      );
    } finally {
      setPending(false);
    }
  }

  async function onCheckoffCert(certificationId: string) {
    if (!member || !currentUser) return;
    setPending(true);
    setError(null);
    setMessage(null);
    try {
      await provider.adminRecordCheckoff({
        userId: member.id,
        certificationId,
        actorId: currentUser.id,
      });
      setEditingCertId(null);
      bump();
      setMessage("Checkoff recorded — member is certified.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not record checkoff",
      );
    } finally {
      setPending(false);
    }
  }

  async function onRevokeCert(certificationId: string) {
    if (!member || !currentUser) return;
    const reason = (revokeReasons[certificationId] ?? "").trim();
    if (!reason) {
      setError("A revoke reason is required.");
      return;
    }
    setPending(true);
    setError(null);
    setMessage(null);
    try {
      await provider.adminRevokeCertification({
        userId: member.id,
        certificationId,
        actorId: currentUser.id,
        reason,
      });
      setRevokeReasons((prev) => {
        const next = { ...prev };
        delete next[certificationId];
        return next;
      });
      setEditingCertId(null);
      bump();
      setMessage("Certification revoked.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not revoke certification",
      );
    } finally {
      setPending(false);
    }
  }

  async function linkBadgeById(badgeId: string) {
    if (!member || !currentUser || !badgeId) return;
    setPending(true);
    setError(null);
    setMessage(null);
    try {
      await provider.adminLinkBadge(badgeId, member.id, currentUser.id);
      setLinkBadgeId("");
      setLinkUid("");
      bump();
      setMessage("Badge linked.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not link badge");
    } finally {
      setPending(false);
    }
  }

  async function onRegisterBadge(e: FormEvent) {
    e.preventDefault();
    if (!member) return;
    const uid = normalizeBadgeUid(linkUid);
    if (!uid) return;
    // A badge already in the catalog with nobody on it is linked, not made twice.
    const match = allBadges.find((b) => normalizeBadgeUid(b.uid) === uid);
    if (match?.userId === member.id) {
      setMessage("Badge already linked to this member.");
      return;
    }
    if (match && match.userId == null) {
      await linkBadgeById(match.id);
      setLinkUid("");
      setNewBadgeLabel("");
      return;
    }
    setPending(true);
    setError(null);
    setMessage(null);
    try {
      await provider.adminRegisterBadge(member.id, {
        uid: linkUid,
        label: newBadgeLabel,
      });
      setLinkUid("");
      setNewBadgeLabel("");
      bump();
      setMessage("Badge registered.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not register the badge");
    } finally {
      setPending(false);
    }
  }

  async function onSetBadgeActive(badgeId: string, active: boolean) {
    setPending(true);
    setError(null);
    setMessage(null);
    try {
      await provider.adminSetBadgeActive(badgeId, active);
      bump();
      setMessage(
        active
          ? "Badge switched on."
          : "Badge switched off. It no longer opens any machine.",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not change the badge");
    } finally {
      setPending(false);
    }
  }

  async function onUnlink(badgeId: string) {
    if (!currentUser) return;
    setPending(true);
    setError(null);
    setMessage(null);
    try {
      await provider.adminUnlinkBadge(badgeId, currentUser.id);
      bump();
      setMessage("Badge unlinked.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not unlink badge");
    } finally {
      setPending(false);
    }
  }

  if (member === undefined) {
    return (
      <AdminShell title="Member">
        <p className="text-secondary">Loading…</p>
      </AdminShell>
    );
  }

  if (!member) {
    return (
      <AdminShell title="Member not found">
        <p className="text-secondary">
          No member with that id.{" "}
          <Link
            href="/admin/members"
            className="font-display font-semibold text-primary-text hover:underline"
          >
            Back to members
          </Link>
        </p>
      </AdminShell>
    );
  }

  return (
    <AdminShell
      title={member.displayName}
      description={`${member.email} · ${formatTier(member.tier)}`}
    >
      <p className="mb-6">
        <Link
          href="/admin/members"
          className="font-display text-sm font-semibold text-primary-text hover:underline"
        >
          ← All members
        </Link>
      </p>

      <div className="flex flex-wrap gap-2">
        <StatusPill tone={statusTone(member.status)}>{member.status}</StatusPill>
        <StatusPill tone="info">{member.role}</StatusPill>
        <StatusPill tone={member.shopAccess ? "ok" : "muted"}>
          {member.shopAccess ? "Shop access" : "No shop access"}
        </StatusPill>
        <StatusPill tone={member.isTeacher ? "ok" : "muted"}>
          {member.isTeacher ? "Teacher" : "Not a teacher"}
        </StatusPill>
      </div>

      {error ? (
        <p className="mt-6 text-sm text-accent" role="alert">
          {error}
        </p>
      ) : null}
      {message ? (
        <p className="mt-6 text-sm text-primary-text">{message}</p>
      ) : null}

      <section className="mt-12 max-w-xl">
        <p className="eyebrow">Membership status</p>
        <div className="mt-3 space-y-2">
          <Label htmlFor="member-status">Status</Label>
          <select
            id="member-status"
            className={selectClass}
            value={status}
            disabled={pending || !currentUser}
            onChange={(e) =>
              void onStatusChange(e.target.value as MembershipStatus)
            }
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <ParentWaiver memberId={id} name={member.firstName} />
        <MemberAccessForm key={member.id} member={member} />
        <EmailSignInLink key={`link-${member.id}`} member={member} />
        <div className="mt-8">
          <RedeemForMember
            key={`redeem-${member.id}`}
            member={member}
            onDone={(text) => {
              setError(null);
              setMessage(text);
              bump();
            }}
          />
        </div>
        {currentUser?.role === "staff" || currentUser?.role === "admin" ? (
          <div className="mt-6 space-y-3">
            <Button
              type="button"
              variant="outline"
              disabled={pending || !currentUser}
              onClick={() => {
                setConfirmPinReset(true);
                setTemporaryPin(null);
              }}
            >
              Reset shop PIN
            </Button>
            {confirmPinReset ? (
              <div className="rounded-2xl border border-border bg-surface p-4">
                <p className="text-sm text-secondary">
                  Replace this member&apos;s shop PIN with a temporary one?
                  Read the new PIN to them. It is shown once.
                </p>
                <div className="mt-3 flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    disabled={pending}
                    onClick={() => void onResetShopPin()}
                  >
                    {pending ? "Resetting…" : "Reset PIN"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={pending}
                    onClick={() => setConfirmPinReset(false)}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            ) : null}
            {temporaryPin ? (
              <div className="flex items-start justify-between gap-3 rounded-2xl border border-primary/40 bg-primary/10 px-4 py-3">
                <p className="text-sm text-brown">
                  Temporary PIN: {formatShopPin(temporaryPin)} — read it to the
                  member; it will not be shown again.
                </p>
                <button
                  type="button"
                  className="font-display text-sm font-semibold text-primary-text"
                  onClick={() => setTemporaryPin(null)}
                >
                  Dismiss
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
        <div className="mt-6">
          <p className="text-sm text-secondary">
            Teacher is a modifier (orthogonal to membership role). Teachers can
            publish class interest boards even without an active member tier.
          </p>
          <Button
            type="button"
            className="mt-3"
            variant="outline"
            disabled={pending || !currentUser}
            onClick={() => void onToggleTeacher()}
          >
            {member.isTeacher ? "Remove teacher flag" : "Mark as teacher"}
          </Button>
        </div>
      </section>

      <section className="mt-12 max-w-2xl">
        <p className="eyebrow">Machine credits</p>
        <p className="mt-2 text-sm text-secondary leading-relaxed">
          In-app ledger only. Zeffy never holds this balance. Negative is
          allowed (they finished a job). The next Membership Plus machine credit
          pays debt first.
          Amount can be negative to adjust.
        </p>
        <p className="mt-4 font-display text-2xl font-semibold text-brown">
          {wallet ? formatMoneyExact(wallet.balanceCents) : "—"}
        </p>
        <form onSubmit={(e) => void onGrantCredits(e)} className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="grant-amount">Amount (USD)</Label>
              <Input
                id="grant-amount"
                value={grantAmount}
                onChange={(e) => setGrantAmount(e.target.value)}
                placeholder="50"
                inputMode="decimal"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="grant-payment">
                Zeffy payment ID or card number (optional)
              </Label>
              <Input
                id="grant-payment"
                value={grantPaymentId}
                onChange={(e) => setGrantPaymentId(e.target.value)}
                placeholder="pay-…"
                aria-describedby="grant-payment-help"
              />
              <p id="grant-payment-help" className="text-sm text-secondary">
                The same number cannot be applied twice, to this member or anyone
                else.
              </p>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="grant-note">Note</Label>
            <Input
              id="grant-note"
              value={grantNote}
              onChange={(e) => setGrantNote(e.target.value)}
              placeholder="Payback at desk, or Membership Plus grant"
            />
          </div>
          <Button type="submit" disabled={pending || !currentUser}>
            Grant / adjust
          </Button>
        </form>
        {wallet && wallet.entries.length > 0 ? (
          <ul className="mt-6 divide-y divide-border border-y border-border">
            {wallet.entries.map((e) => (
              <li
                key={e.id}
                className="flex flex-wrap items-baseline justify-between gap-2 py-3"
              >
                <div>
                  <p className="font-display font-medium text-brown">
                    {e.note?.trim() || ledgerKindLabel(e.kind)}
                  </p>
                  <p className="text-sm text-secondary">
                    {formatDateTime(e.occurredAt)} · {e.kind.replace(/_/g, " ")}
                  </p>
                </div>
                <span className="font-display text-sm font-semibold text-brown">
                  {e.amountCents > 0 ? "+" : ""}
                  {formatMoneyExact(e.amountCents)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 text-secondary">No ledger lines.</p>
        )}
      </section>

      <section className="mt-12 max-w-xl">
        <p className="eyebrow">Profile</p>
        <form onSubmit={onSaveProfile} className="mt-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="firstName">First name</Label>
              <Input
                id="firstName"
                name="firstName"
                required
                defaultValue={member.firstName}
                key={`fn-${member.id}-${revision}`}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="lastName">Last name</Label>
              <Input
                id="lastName"
                name="lastName"
                required
                defaultValue={member.lastName}
                key={`ln-${member.id}-${revision}`}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input id="email" value={member.email} disabled readOnly />
          </div>
          <div className="space-y-2">
            <Label htmlFor="phone">Phone</Label>
            <Input
              id="phone"
              name="phone"
              type="tel"
              defaultValue={member.phone ?? ""}
              key={`ph-${member.id}-${revision}`}
            />
          </div>
          <p className="eyebrow pt-2">Emergency contact</p>
          <div className="space-y-2">
            <Label htmlFor="emergencyContactName">Name</Label>
            <Input
              id="emergencyContactName"
              name="emergencyContactName"
              defaultValue={member.emergencyContactName ?? ""}
              key={`en-${member.id}-${revision}`}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="emergencyContactPhone">Phone</Label>
            <Input
              id="emergencyContactPhone"
              name="emergencyContactPhone"
              type="tel"
              defaultValue={member.emergencyContactPhone ?? ""}
              key={`ep-${member.id}-${revision}`}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="emergencyContactRelation">Relationship</Label>
            <Input
              id="emergencyContactRelation"
              name="emergencyContactRelation"
              defaultValue={member.emergencyContactRelation ?? ""}
              key={`er-${member.id}-${revision}`}
            />
          </div>
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : "Save profile"}
          </Button>
        </form>
      </section>

      <section className="mt-14 max-w-2xl">
        <p className="eyebrow">Badges</p>
        {badges.length > 0 ? (
          <ul className="mt-4 divide-y divide-border border-y border-border">
            {badges.map((b) => (
              <li
                key={b.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div>
                  <p className="font-display font-medium text-brown">
                    {b.label ?? "Badge"}
                  </p>
                  <p className="font-mono text-xs text-secondary">{b.uid}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusPill tone={b.active ? "ok" : "danger"}>
                    {b.active ? "Active" : "Inactive"}
                  </StatusPill>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={pending || !currentUser}
                    aria-label={
                      b.active
                        ? `Switch off ${b.label ?? "badge"} (lost or stolen)`
                        : `Switch on ${b.label ?? "badge"}`
                    }
                    onClick={() => void onSetBadgeActive(b.id, !b.active)}
                  >
                    {b.active ? "Switch off" : "Switch on"}
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={pending || !currentUser}
                    onClick={() => void onUnlink(b.id)}
                  >
                    Unlink
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-secondary">No badges linked.</p>
        )}

        <div className="mt-6 space-y-6">
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              void linkBadgeById(linkBadgeId);
            }}
          >
            <Label htmlFor="link-badge">Link unlinked badge</Label>
            <select
              id="link-badge"
              className={selectClass}
              value={linkBadgeId}
              onChange={(e) => setLinkBadgeId(e.target.value)}
            >
              <option value="">Select a badge…</option>
              {unlinkedBadges.map((b) => (
                <option key={b.id} value={b.id}>
                  {(b.label ?? "Badge") + " · " + b.uid}
                </option>
              ))}
            </select>
            <Button
              type="submit"
              size="sm"
              disabled={pending || !linkBadgeId || !currentUser}
            >
              Link selected
            </Button>
            {unlinkedBadges.length === 0 ? (
              <p className="text-sm text-secondary">No unlinked badges in catalog.</p>
            ) : null}
          </form>

          <form onSubmit={(e) => void onRegisterBadge(e)} className="space-y-3">
            <p className="font-display text-sm font-medium text-brown">
              Register a new badge
            </p>
            <div className="space-y-2">
              <Label htmlFor="link-uid">Badge number</Label>
              <Input
                id="link-uid"
                value={linkUid}
                onChange={(e) => setLinkUid(e.target.value)}
                placeholder="04:AB:9C:12:7F:55:80"
                autoCapitalize="characters"
                autoComplete="off"
                aria-describedby="link-uid-help"
              />
              <p id="link-uid-help" className="text-sm text-secondary">
                The letters and digits printed on the fob, or what a reader shows
                when it is tapped. Colons and capitals do not matter.
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="new-badge-label">Label (optional)</Label>
              <Input
                id="new-badge-label"
                value={newBadgeLabel}
                onChange={(e) => setNewBadgeLabel(e.target.value)}
                placeholder="Blue fob"
              />
            </div>
            <Button
              type="submit"
              size="sm"
              variant="secondary"
              disabled={pending || !normalizeBadgeUid(linkUid) || !currentUser}
            >
              Register badge
            </Button>
          </form>
        </div>
      </section>

      <HistorySection title="Waiver history">
        {waivers.length === 0 ? (
          <p className="text-secondary">No signatures on file.</p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {waivers.map((w) => (
              <li key={w.id} className="py-3">
                <p className="font-display font-medium text-brown">
                  Version {w.version}
                </p>
                <p className="text-sm text-secondary">
                  Signed {formatDateTime(w.signedAt)} as {w.fullNameTyped}
                </p>
              </li>
            ))}
          </ul>
        )}
      </HistorySection>

      <HistorySection title="Certifications">
        <p className="mb-3 text-sm text-secondary">
          Click a certification to record a hands-on checkoff or revoke access.
          Catalog edits live under{" "}
          <Link
            href="/admin/certifications"
            className="text-primary-text hover:underline"
          >
            Admin → Certifications
          </Link>
          .
        </p>
        <ul className="divide-y divide-border border-y border-border">
          {certs.map((c) => {
            const editing = editingCertId === c.certificationId;
            const canRevoke =
              c.status === "certified" ||
              c.status === "knowledge_passed" ||
              c.status === "expired";
            const canCheckoff = c.status !== "certified";
            return (
              <li key={c.certificationId} className="py-3">
                <button
                  type="button"
                  className="flex w-full flex-wrap items-start justify-between gap-2 text-left"
                  onClick={() =>
                    setEditingCertId(editing ? null : c.certificationId)
                  }
                >
                  <div>
                    <p className="font-display font-medium text-brown">
                      {c.certification.name}
                      <span className="ml-2 font-display text-xs font-normal text-primary-text">
                        {editing ? "Close" : "Edit"}
                      </span>
                    </p>
                    <p className="text-sm text-secondary">
                      {c.checkedOffAt
                        ? `Checked off ${formatDateTime(c.checkedOffAt)}`
                        : c.knowledgePassedAt
                          ? `Knowledge ${formatDateTime(c.knowledgePassedAt)}`
                          : "Not started"}
                      {c.expiresAt
                        ? ` · Expires ${formatDateTime(c.expiresAt)}`
                        : ""}
                      {c.certification.knowledgeOnly
                        ? " · knowledge-only"
                        : ""}
                    </p>
                    {c.status === "revoked" && c.revokeReason ? (
                      <p className="mt-1 text-sm text-accent">
                        Revoked: {c.revokeReason}
                      </p>
                    ) : null}
                  </div>
                  <StatusPill tone={certTone(c.status)}>
                    {c.status.replace(/_/g, " ")}
                  </StatusPill>
                </button>

                {editing ? (
                  <div
                    className="mt-4 max-w-xl space-y-4 rounded-2xl border border-border bg-surface/60 p-4"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {(canCheckoff || c.status === "certified") && (
                      <div className="space-y-2">
                        <p className="font-display text-sm font-semibold text-brown">
                          {c.status === "certified"
                            ? "Renew / re-checkoff"
                            : c.certification.knowledgeOnly
                              ? "Mark certified"
                              : "Record hands-on checkoff"}
                        </p>
                        <p className="text-sm text-secondary">
                          Sets status to certified
                          {c.certification.expiryMonths
                            ? ` and expires in ~${c.certification.expiryMonths} months`
                            : " with no expiry"}
                          . Does not replace a quiz for knowledge tracking, but
                          grants machine access for this cert.
                        </p>
                        <Button
                          type="button"
                          size="sm"
                          disabled={pending || !currentUser}
                          onClick={() =>
                            void onCheckoffCert(c.certificationId)
                          }
                        >
                          {c.status === "certified"
                            ? "Renew checkoff"
                            : "Record checkoff"}
                        </Button>
                      </div>
                    )}

                    {canRevoke ? (
                      <div className="space-y-2 border-t border-border pt-4">
                        <p className="font-display text-sm font-semibold text-brown">
                          Revoke
                        </p>
                        <Label htmlFor={`revoke-${c.certificationId}`}>
                          Reason
                        </Label>
                        <Input
                          id={`revoke-${c.certificationId}`}
                          value={
                            revokeReasons[c.certificationId] ?? ""
                          }
                          onChange={(e) =>
                            setRevokeReasons((prev) => ({
                              ...prev,
                              [c.certificationId]: e.target.value,
                            }))
                          }
                          placeholder="Why this cert is being revoked"
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={
                            pending ||
                            !currentUser ||
                            !(revokeReasons[c.certificationId] ?? "").trim()
                          }
                          onClick={() =>
                            void onRevokeCert(c.certificationId)
                          }
                        >
                          Revoke certification
                        </Button>
                      </div>
                    ) : null}

                    {c.status === "not_started" ? (
                      <p className="text-sm text-secondary">
                        Member has no quiz pass or checkoff yet. Record a
                        checkoff to certify them after a hands-on session.
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </HistorySection>

      <HistorySection title="Bookings">
        {bookings.length === 0 ? (
          <p className="text-secondary">No class bookings.</p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {bookings.map((b) => (
              <li
                key={b.id}
                className="flex flex-wrap items-center justify-between gap-2 py-3"
              >
                <p className="font-display font-medium text-brown">
                  {classTitle(b.classSessionId)}
                </p>
                <StatusPill tone="muted">
                  {b.status.replace(/_/g, " ")}
                </StatusPill>
              </li>
            ))}
          </ul>
        )}
      </HistorySection>

      <HistorySection title="Reservations">
        {reservations.length === 0 ? (
          <p className="text-secondary">No machine reservations.</p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {reservations.map((r) => (
              <li key={r.id} className="py-3">
                <p className="font-display font-medium text-brown">
                  {machineName(r.machineId)}
                </p>
                <p className="text-sm text-secondary">
                  {formatDateTime(r.startsAt)} – {formatDateTime(r.endsAt)} ·{" "}
                  {r.status}
                </p>
              </li>
            ))}
          </ul>
        )}
      </HistorySection>

      <HistorySection title="Recent usage">
        {usage.length === 0 ? (
          <p className="text-secondary">No usage sessions.</p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {usage.map((u) => (
              <li key={u.id} className="py-3">
                <p className="font-display font-medium text-brown">
                  {machineName(u.machineId)}
                </p>
                <p className="text-sm text-secondary">
                  {formatDateTime(u.startedAt)}
                  {u.endedAt ? ` – ${formatDateTime(u.endedAt)}` : " · in progress"}
                </p>
              </li>
            ))}
          </ul>
        )}
      </HistorySection>

      <HistorySection title="Audit">
        {audit.length === 0 ? (
          <p className="text-secondary">No audit events for this member.</p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {audit.map((a) => (
              <li key={a.id} className="py-3">
                <p className="font-display font-medium text-brown">
                  {a.action.replace(/_/g, " ")}
                </p>
                <p className="text-sm text-secondary">
                  {formatDateTime(a.occurredAt)} · {a.entityType} {a.entityId}
                </p>
              </li>
            ))}
          </ul>
        )}
      </HistorySection>
    </AdminShell>
  );
}

function HistorySection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="mt-14 max-w-2xl">
      <p className="eyebrow">{title}</p>
      <div className="mt-4">{children}</div>
    </section>
  );
}
