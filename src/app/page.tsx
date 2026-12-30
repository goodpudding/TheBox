"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { HomePromotionCards } from "@/components/home-promotions";
import { PageShell } from "@/components/page-shell";
import { useData } from "@/components/providers";
import { TextBlock } from "@/components/text-block";
import { Button } from "@/components/ui/button";
import { UpcomingEvents } from "@/components/upcoming-events";
import { useEventPhotos } from "@/components/use-event-photos";
import type { CalendarNotice } from "@/lib/calendar-notices";
import type { ClassSessionView } from "@/lib/data";
import { isStaffRole } from "@/lib/data/access";
import { showingPromotions, type HomePromotion } from "@/lib/home-promotions";
import { upcomingByStart } from "@/lib/time-window";
import { useNow } from "@/lib/use-now";

/** Classes listed before "See all". */
const CLASSES_SHOWN = 6;

/**
 * What a visitor sees first: the featured cards, then the next classes with a
 * button to sign up. Signed-in members go on to their dashboard, and staff
 * who never onboarded go to the admin pages.
 */
export default function HomePage() {
  const { provider, currentUser, revision } = useData();
  const router = useRouter();

  useEffect(() => {
    if (!currentUser) return;
    void (async () => {
      const state = await provider.getOnboardingState(currentUser.id);
      if (!state.complete && state.nextStep) {
        // An account an admin made for someone who helps run the shop.
        if (isStaffRole(currentUser)) {
          router.replace("/admin/members");
          return;
        }
        router.replace(`/onboarding/${state.nextStep}`);
        return;
      }
      router.replace("/dashboard");
    })();
  }, [currentUser, provider, revision, router]);

  if (currentUser) {
    return (
      <PageShell>
        <p className="text-secondary">Loading…</p>
      </PageShell>
    );
  }
  return <VisitorHome />;
}

function VisitorHome() {
  const { provider, revision } = useData();
  const [classes, setClasses] = useState<ClassSessionView[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [promotions, setPromotions] = useState<HomePromotion[]>([]);
  const [notices, setNotices] = useState<CalendarNotice[]>([]);
  const now = useNow();
  const photos = useEventPhotos();

  useEffect(() => {
    let cancelled = false;
    provider
      .listClasses({ upcomingOnly: true })
      .then((rows) => {
        if (cancelled) return;
        setClasses(rows);
        setFailed(false);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    // On their own, so the classes still show if these cannot be read.
    provider
      .listHomePromotions()
      .then((rows) => {
        if (!cancelled) setPromotions(rows);
      })
      .catch(() => undefined);
    provider
      .listCalendarNotices()
      .then((rows) => {
        if (!cancelled) setNotices(rows);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [provider, revision]);

  const next = upcomingByStart(classes ?? [], now).slice(0, CLASSES_SHOWN);
  // Class cards wait for the classes, so none flashes up and goes again.
  const featured = classes || failed ? showingPromotions(promotions, classes ?? [], notices, now) : [];

  return (
    <PageShell className="pt-7 sm:pt-12">
      <h1 className="font-display text-3xl font-semibold tracking-tight text-brown sm:text-4xl">
        Make something at the makerspace
      </h1>
      <TextBlock
        slug="home-intro"
        className="mt-2 max-w-2xl leading-relaxed text-secondary sm:text-lg"
      />

      {featured.length > 0 ? (
        <div className="mt-6 sm:mt-8">
          <HomePromotionCards rows={featured} photos={photos} />
        </div>
      ) : null}

      <section className="mt-10 sm:mt-14">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
          <h2 className="font-display text-2xl font-semibold text-brown">Coming up next</h2>
          <Link
            href="/events"
            className="font-display text-sm font-semibold text-primary-text underline"
          >
            All classes and events
          </Link>
        </div>
        <div className="mt-4">
          {failed ? (
            <p className="text-secondary">
              The classes did not load. Refresh the page, or open the full calendar.
            </p>
          ) : classes === null || now === null ? (
            <p className="min-h-96 text-secondary">Loading classes…</p>
          ) : next.length === 0 ? (
            <p className="text-secondary">Nothing is on the calendar yet. Check back soon.</p>
          ) : (
            <UpcomingEvents sessions={next} photos={photos} />
          )}
        </div>
        <Button asChild size="lg" variant="outline" className="mt-6">
          <Link href="/events">See all classes and events</Link>
        </Button>
      </section>

      <div className="mt-14 grid gap-4 sm:grid-cols-2 sm:gap-6">
        <section className="rounded-[1.5rem] border border-primary/30 bg-primary/10 p-6">
          <h2 className="font-display text-xl font-semibold text-brown">Use the shop yourself</h2>
          <p className="mt-2 leading-relaxed text-secondary">
            Members get shop access, machine certifications and lower class prices.
          </p>
          <Button asChild className="mt-5" variant="secondary">
            <Link href="/join">See memberships</Link>
          </Button>
        </section>
        <section className="rounded-[1.5rem] border border-border bg-surface p-6">
          <h2 className="font-display text-xl font-semibold text-brown">
            Orange doors off SW 153rd
          </h2>
          <TextBlock slug="join-directions" className="mt-2 leading-relaxed text-secondary" />
        </section>
      </div>
    </PageShell>
  );
}
