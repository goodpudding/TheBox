"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { AdminNotice } from "@/components/admin/admin-notice";
import { ROLE_LABEL } from "@/components/admin/member-access-form";
import { useData } from "@/components/providers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { User, UserRole } from "@/lib/data";

const selectClass =
  "h-11 w-full rounded-full border border-border bg-surface px-4 text-charcoal";

/**
 * Add someone who has never signed in, with an account that is already
 * active. They sign in later with the same email. For admins only: the
 * provider refuses anyone else.
 */
export function AddPersonForm() {
  const { provider, bump } = useData();
  const [open, setOpen] = useState(false);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<UserRole>("member");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<User | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    setAdded(null);
    try {
      const created = await provider.adminCreateMember({
        firstName,
        lastName,
        email,
        role,
        status: "active",
      });
      setAdded(created);
      setFirstName("");
      setLastName("");
      setEmail("");
      setRole("member");
      bump();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add this person.");
    } finally {
      setPending(false);
    }
  }

  if (!open) {
    return (
      <div className="mb-10">
        <Button type="button" variant="outline" onClick={() => setOpen(true)}>
          Add a person
        </Button>
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => void onSubmit(e)}
      aria-label="Add a person"
      className="mb-10 max-w-xl space-y-5 rounded-2xl border border-border bg-surface/60 p-5"
    >
      <div>
        <h2 className="font-display text-lg font-semibold text-brown">Add a person</h2>
        <p className="mt-1 text-sm text-secondary leading-relaxed">
          Their account is ready as soon as you add them. No email is sent, so tell
          them to sign in with this address.
        </p>
      </div>
      <AdminNotice message={null} error={error} />
      {added ? (
        <p
          role="status"
          className="rounded-2xl border border-primary/40 bg-primary/15 px-4 py-3 text-brown"
        >
          Added {added.displayName} ({added.role}).{" "}
          <Link href={`/admin/members/${added.id}`} className="font-semibold underline">
            Open their page
          </Link>
        </p>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="add-first">First name</Label>
          <Input
            id="add-first"
            required
            autoComplete="off"
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="add-last">Last name</Label>
          <Input
            id="add-last"
            autoComplete="off"
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
          />
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="add-email">Email</Label>
        <Input
          id="add-email"
          type="email"
          required
          autoComplete="off"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="add-role">Role</Label>
        <select
          id="add-role"
          value={role}
          onChange={(e) => setRole(e.target.value as UserRole)}
          className={selectClass}
          aria-describedby="add-role-help"
        >
          {(Object.keys(ROLE_LABEL) as UserRole[]).map((r) => (
            <option key={r} value={r}>
              {ROLE_LABEL[r]}
            </option>
          ))}
        </select>
        <p id="add-role-help" className="text-sm text-secondary">
          {role === "member"
            ? "Set their membership and shop access on their page. They sign the waiver when they first sign in."
            : "They go straight to the admin screens, and can see every member’s details."}
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Adding…" : "Add person"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            setOpen(false);
            setError(null);
            setAdded(null);
          }}
        >
          Close
        </Button>
      </div>
    </form>
  );
}
