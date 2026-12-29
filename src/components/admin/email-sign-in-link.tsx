"use client";

import { useState, type FormEvent } from "react";
import { AdminNotice } from "@/components/admin/admin-notice";
import { useData } from "@/components/providers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatDateTime } from "@/lib/format";
import { isStaffRole } from "@/lib/data/access";
import type { User } from "@/lib/data";
import {
  SIGN_IN_LINK_DAYS,
  SIGN_IN_LINK_MESSAGE_MAX,
  SIGN_IN_LINK_SUBJECT_MAX,
  signInLinkEmailDraft,
} from "@/lib/sign-in-link";

/**
 * Email this person a link that signs them in, for someone an admin added
 * who should not have to ask for one. The admin reads and can change the
 * words first. The link itself is never shown here.
 */
export function EmailSignInLink({ member }: { member: User }) {
  const { currentUser, bump } = useData();
  const [open, setOpen] = useState(false);
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (currentUser?.role !== "admin") return null;

  function onOpen() {
    const draft = signInLinkEmailDraft({
      firstName: member.firstName,
      fromName: currentUser?.firstName ?? "",
      staff: isStaffRole(member),
    });
    setSubject(draft.subject);
    setMessage(draft.message);
    setDone(null);
    setError(null);
    setOpen(true);
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!currentUser) return;
    setPending(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/members/${member.id}/sign-in-link`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-box-user-id": currentUser.id },
        body: JSON.stringify({ subject, message }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string; expires?: string };
      if (!res.ok || !body.expires) throw new Error(body.error ?? "The email could not be sent.");
      setDone(`Sent to ${member.email}. The link works once, until ${formatDateTime(body.expires)}.`);
      setOpen(false);
      bump();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The email could not be sent.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mt-8">
      <AdminNotice message={done} error={error} />
      {!open ? (
        <>
          <Button
            type="button"
            variant="outline"
            disabled={member.status !== "active"}
            onClick={onOpen}
          >
            Email a sign-in link
          </Button>
          <p className="mt-2 text-sm text-secondary">
            {member.status === "active"
              ? "They press one button in the email and are signed in. You see the words before it goes."
              : "Set their status to active first."}
          </p>
        </>
      ) : (
        <form
          onSubmit={(e) => void onSubmit(e)}
          aria-label="Email a sign-in link"
          className="space-y-5 rounded-2xl border border-border bg-surface/60 p-5"
        >
          <p className="text-charcoal">
            To <span className="font-semibold">{member.email}</span>
          </p>
          <div className="space-y-2">
            <Label htmlFor="link-subject">Subject</Label>
            <Input
              id="link-subject"
              required
              maxLength={SIGN_IN_LINK_SUBJECT_MAX}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="link-message">Message</Label>
            <Textarea
              id="link-message"
              required
              rows={12}
              maxLength={SIGN_IN_LINK_MESSAGE_MAX}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              aria-describedby="link-message-help"
            />
            <p id="link-message-help" className="text-sm text-secondary">
              A Sign in button goes under your message. It works once, for{" "}
              {SIGN_IN_LINK_DAYS} days, and signs in whoever has the email, so check the
              address above.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button type="submit" disabled={pending}>
              {pending ? "Sending…" : "Send the email"}
            </Button>
            <Button type="button" variant="ghost" disabled={pending} onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
