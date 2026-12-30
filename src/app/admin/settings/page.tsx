"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AdminShell } from "@/components/admin-shell";
import { MachineRatesForm } from "@/components/admin/machine-rates-form";
import { MemberClassCodeForm } from "@/components/admin/member-class-code-form";
import { OpeningHoursForm } from "@/components/admin/opening-hours-form";
import { SiteDetailsForm } from "@/components/admin/site-details-form";
import { useData } from "@/components/providers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ContentPage, OrgSettings, User } from "@/lib/data";

export default function AdminSettingsPage() {
  const { provider, revision, bump } = useData();
  const [settings, setSettings] = useState<OrgSettings | null>(null);
  const [instructors, setInstructors] = useState<User[]>([]);
  const [pages, setPages] = useState<ContentPage[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      // Pages first: the two page pickers are filled when the form appears.
      setPages(await provider.adminListContentMappings());
      setSettings(await provider.getSettings());
      const members = await provider.adminListMembers();
      setInstructors(
        members.filter(
          (member) =>
            member.role === "admin" ||
            member.role === "staff" ||
            member.isTeacher,
        ),
      );
    })();
  }, [provider, revision]);

  async function onSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    setError(null);
    setMessage(null);
    const form = new FormData(e.currentTarget);
    try {
      const updated = await provider.adminUpdateSettings({
        orgName: String(form.get("orgName") ?? ""),
        paymentUrl: String(form.get("paymentUrl") ?? ""),
        donationUrl: String(form.get("donationUrl") ?? ""),
        scholarshipDonationUrl: String(
          form.get("scholarshipDonationUrl") ?? "",
        ),
        contactEmail: String(form.get("contactEmail") ?? ""),
        defaultInstructorId: String(form.get("defaultInstructorId") ?? "") || null,
        defaultClassCapacity: Number(form.get("defaultClassCapacity") ?? 8),
        quizPassThresholdPercent: Number(
          form.get("quizPassThresholdPercent") ?? 0,
        ),
        quizAttemptLimit: Number(form.get("quizAttemptLimit") ?? 0),
        quizQuestionCount: Number(form.get("quizQuestionCount") ?? 0),
        classCancellationCutoffHours: Number(
          form.get("classCancellationCutoffHours") ?? 0,
        ),
        paymentHoldHours: Number(form.get("paymentHoldHours") ?? 0),
        reservationHorizonDays: Number(
          form.get("reservationHorizonDays") ?? 0,
        ),
        maxHoursPerDay: Number(form.get("maxHoursPerDay") ?? 0),
        maxOpenReservations: Number(form.get("maxOpenReservations") ?? 0),
        reservationSlotMinutes: Number(
          form.get("reservationSlotMinutes") ?? 0,
        ),
        communitySeatCap: Number(form.get("communitySeatCap") ?? 0),
        makerMonthlyCents: Number(form.get("makerMonthlyCents") ?? 0),
        patronScholarshipSurchargeCents: Number(
          form.get("patronScholarshipSurchargeCents") ?? 0,
        ),
        scholarshipFundBalanceCents: Number(
          form.get("scholarshipFundBalanceCents") ?? 0,
        ),
        scholarshipSeatsAwarded: Number(
          form.get("scholarshipSeatsAwarded") ?? 0,
        ),
        currentWaiverVersion: String(form.get("currentWaiverVersion") ?? ""),
        showPhase3Tiers: form.get("showPhase3Tiers") === "on",
        requireSafetyCriticalAll: form.get("requireSafetyCriticalAll") === "on",
        hoursContentSlug: String(form.get("hoursContentSlug") ?? ""),
        memberExpectationsPolicySlug: String(
          form.get("memberExpectationsPolicySlug") ?? "",
        ),
      });
      setSettings(updated);
      bump();
      setMessage("Settings saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    } finally {
      setPending(false);
    }
  }

  if (!settings) {
    return (
      <AdminShell title="Settings">
        <p className="text-secondary">Loading…</p>
      </AdminShell>
    );
  }

  return (
    <AdminShell
      title="Org settings"
      description="Checkout links, quiz defaults, reservation limits, and scholarship fund knobs."
    >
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

      <MemberClassCodeForm />

      <form
        key={settings.updatedAt}
        onSubmit={onSave}
        className="max-w-xl space-y-5"
      >
        <Field
          id="orgName"
          label="Org name"
          defaultValue={settings.orgName}
        />
        <Field
          id="paymentUrl"
          label="Payment URL"
          defaultValue={settings.paymentUrl}
        />
        <Field
          id="donationUrl"
          label="Donation URL"
          defaultValue={settings.donationUrl}
        />
        <Field
          id="scholarshipDonationUrl"
          label="Scholarship donation URL"
          defaultValue={settings.scholarshipDonationUrl}
        />
        <label className="block space-y-2">
          <span className="font-display text-sm font-medium text-charcoal">
            Default class instructor
          </span>
          <select
            id="defaultInstructorId"
            name="defaultInstructorId"
            key={`${settings.updatedAt}:${instructors.map((member) => member.id).join(",")}`}
            defaultValue={
              instructors.some((member) => member.id === settings.defaultInstructorId)
                ? (settings.defaultInstructorId ?? "")
                : ""
            }
            className="flex h-11 w-full rounded-full border border-border bg-surface px-4 font-display text-sm text-charcoal"
          >
            <option value="">None</option>
            {instructors.map((member) => (
              <option key={member.id} value={member.id}>
                {member.displayName} · {member.email}
              </option>
            ))}
          </select>
        </label>
        <Field
          id="defaultClassCapacity"
          label="Default class capacity"
          type="number"
          defaultValue={String(settings.defaultClassCapacity ?? 8)}
        />
        <Field
          id="contactEmail"
          label="Contact email"
          type="email"
          defaultValue={settings.contactEmail}
        />
        <Field
          id="currentWaiverVersion"
          label="Current waiver version"
          defaultValue={settings.currentWaiverVersion}
        />

        <p className="pt-4 font-display text-sm font-semibold uppercase tracking-wider text-secondary">
          Quiz defaults
        </p>
        <div className="grid grid-cols-3 gap-4">
          <Field
            id="quizPassThresholdPercent"
            label="Pass %"
            type="number"
            defaultValue={String(settings.quizPassThresholdPercent)}
          />
          <Field
            id="quizAttemptLimit"
            label="Attempt limit"
            type="number"
            defaultValue={String(settings.quizAttemptLimit)}
          />
          <Field
            id="quizQuestionCount"
            label="Question count"
            type="number"
            defaultValue={String(settings.quizQuestionCount)}
          />
        </div>

        <p className="pt-4 font-display text-sm font-semibold uppercase tracking-wider text-secondary">
          Classes & payment
        </p>
        <div className="grid grid-cols-2 gap-4">
          <Field
            id="classCancellationCutoffHours"
            label="Cancel cutoff (hours)"
            type="number"
            defaultValue={String(settings.classCancellationCutoffHours)}
          />
          <Field
            id="paymentHoldHours"
            label="Payment hold (hours)"
            type="number"
            defaultValue={String(settings.paymentHoldHours)}
          />
        </div>

        <p className="pt-4 font-display text-sm font-semibold uppercase tracking-wider text-secondary">
          Reservation limits
        </p>
        <div className="grid grid-cols-2 gap-4">
          <Field
            id="reservationHorizonDays"
            label="Horizon (days)"
            type="number"
            defaultValue={String(settings.reservationHorizonDays)}
          />
          <Field
            id="maxHoursPerDay"
            label="Max hours / day"
            type="number"
            defaultValue={String(settings.maxHoursPerDay)}
          />
          <Field
            id="maxOpenReservations"
            label="Max open reservations"
            type="number"
            defaultValue={String(settings.maxOpenReservations)}
          />
          <Field
            id="reservationSlotMinutes"
            label="Slot minutes"
            type="number"
            defaultValue={String(settings.reservationSlotMinutes)}
          />
        </div>

        <p className="pt-4 font-display text-sm font-semibold uppercase tracking-wider text-secondary">
          Community & scholarship
        </p>
        <div className="grid grid-cols-2 gap-4">
          <Field
            id="communitySeatCap"
            label="Community seat cap"
            type="number"
            defaultValue={String(settings.communitySeatCap)}
          />
          <Field
            id="makerMonthlyCents"
            label="Maker monthly (¢)"
            type="number"
            defaultValue={String(settings.makerMonthlyCents)}
          />
          <Field
            id="patronScholarshipSurchargeCents"
            label="Patron surcharge (¢)"
            type="number"
            defaultValue={String(settings.patronScholarshipSurchargeCents)}
          />
          <Field
            id="scholarshipFundBalanceCents"
            label="Fund balance (¢)"
            type="number"
            defaultValue={String(settings.scholarshipFundBalanceCents)}
          />
          <Field
            id="scholarshipSeatsAwarded"
            label="Seats awarded"
            type="number"
            defaultValue={String(settings.scholarshipSeatsAwarded)}
          />
        </div>

        <label className="flex items-center gap-2 pt-2 font-display text-sm text-brown">
          <input
            type="checkbox"
            name="showPhase3Tiers"
            className="size-4"
            defaultChecked={settings.showPhase3Tiers}
          />
          Show Phase 3 tiers on Join
        </label>

        <label className="flex items-center gap-3 font-display text-sm text-brown">
          <input
            type="checkbox"
            name="requireSafetyCriticalAll"
            className="size-4"
            defaultChecked={settings.requireSafetyCriticalAll}
          />
          A quiz pass needs every safety-critical question right
        </label>

        <div className="space-y-2">
          <Label htmlFor="hoursContentSlug">Page shown under the hours on Join (closures and notes)</Label>
          <select
            id="hoursContentSlug"
            name="hoursContentSlug"
            defaultValue={settings.hoursContentSlug}
            className={pickerClass}
          >
            {pagesFor(pages, settings.hoursContentSlug, ["hours"]).map((p) => (
              <option key={p.slug} value={p.slug}>
                {p.title}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="memberExpectationsPolicySlug">
            Policy new members agree to when they join
          </Label>
          <select
            id="memberExpectationsPolicySlug"
            name="memberExpectationsPolicySlug"
            defaultValue={settings.memberExpectationsPolicySlug}
            className={pickerClass}
          >
            {pagesFor(pages, settings.memberExpectationsPolicySlug, ["policy"]).map(
              (p) => (
                <option key={p.slug} value={p.slug}>
                  {p.title}
                </option>
              ),
            )}
          </select>
          <p className="text-sm text-secondary">
            Edit the pages themselves under Admin → Content.
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-surface/60 px-4 py-4">
          <p className="font-display text-sm font-semibold text-brown">
            Lobby display token
          </p>
          <p className="mt-2 text-sm text-secondary">
            The kiosk token is the DISPLAY_TOKEN secret on the Worker
            (Cloudflare dashboard → Settings → Variables and Secrets). Copy the
            kiosk URL, and manage promos and panel rotation, under Admin →
            Display.
          </p>
        </div>

        <Button type="submit" disabled={pending} className="mt-4">
          {pending ? "Saving…" : "Save settings"}
        </Button>
      </form>
      <OpeningHoursForm />
      <MachineRatesForm />
      <SiteDetailsForm />
    </AdminShell>
  );
}

const pickerClass =
  "flex h-11 w-full rounded-full border border-border bg-surface px-4 font-display text-sm text-charcoal";

/** Published pages of the given types, plus the one chosen now whatever it is. */
function pagesFor(
  pages: ContentPage[],
  current: string,
  categories: ContentPage["category"][],
): { slug: string; title: string }[] {
  const options = pages
    .filter((p) => p.published && categories.includes(p.category))
    .map((p) => ({ slug: p.slug, title: p.title }));
  if (!options.some((p) => p.slug === current)) {
    const chosen = pages.find((p) => p.slug === current);
    options.unshift({ slug: current, title: chosen?.title ?? current });
  }
  return options;
}

function Field({
  id,
  label,
  defaultValue,
  type = "text",
}: {
  id: string;
  label: string;
  defaultValue: string;
  type?: string;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} name={id} type={type} defaultValue={defaultValue} required />
    </div>
  );
}
