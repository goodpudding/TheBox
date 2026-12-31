import type { MockFixtureBundle } from "./types";
import { billingFor, inferCreditGrantCents } from "../credits";
import { FIRST_CALENDAR_NOTICES } from "../calendar-notices";
import { FIRST_HOME_PROMOTIONS } from "@/lib/home-promotions";
import { NO_MEMBER_CLASS_CODE } from "../member-class-code";
import { DEFAULT_OPENING_HOURS } from "../opening-hours";
import { normalizeZeffyClassNumbers } from "../zeffy-class-numbers";
import { DEFAULT_RATE_CARD } from "../rate-card";
import { DEFAULT_PROJECTS, DEFAULT_SITE_INFO } from "./site-info";

import users from "../../../data/mock/users.json";
import badges from "../../../data/mock/badges.json";
import certifications from "../../../data/mock/certifications.json";
import userCertifications from "../../../data/mock/user-certifications.json";
import machines from "../../../data/mock/machines.json";
import reservations from "../../../data/mock/reservations.json";
import maintenanceBlocks from "../../../data/mock/maintenance-blocks.json";
import toolChampionTerms from "../../../data/mock/tool-champion-terms.json";
import usageSessions from "../../../data/mock/usage-sessions.json";
import accessLogs from "../../../data/mock/access-logs.json";
import classSessions from "../../../data/mock/class-sessions.json";
import bookings from "../../../data/mock/bookings.json";
import classInterestBoards from "../../../data/mock/class-interest-boards.json";
import classInterestSignups from "../../../data/mock/class-interest-signups.json";
import learningModules from "../../../data/mock/learning-modules.json";
import lessons from "../../../data/mock/lessons.json";
import lessonVideos from "../../../data/mock/lesson-videos.json";
import questions from "../../../data/mock/questions.json";
import lessonProgress from "../../../data/mock/lesson-progress.json";
import videoWatches from "../../../data/mock/video-watches.json";
import quizAttempts from "../../../data/mock/quiz-attempts.json";
import volunteerRoles from "../../../data/mock/volunteer-roles.json";
import volunteerInterests from "../../../data/mock/volunteer-interests.json";
import people from "../../../data/mock/people.json";
import bounties from "../../../data/mock/bounties.json";
import wishlistZones from "../../../data/mock/wishlist-zones.json";
import { DEFAULT_WISHLIST_FUNDRAISING } from "./fundraising";
import wishlistItems from "../../../data/mock/wishlist-items.json";
import wishlistPurchaseReports from "../../../data/mock/wishlist-purchase-reports.json";
import contentPages from "../../../data/mock/content-pages.json";
import waiverSignatures from "../../../data/mock/waiver-signatures.json";
import policyAcknowledgements from "../../../data/mock/policy-acknowledgements.json";
import auditEvents from "../../../data/mock/audit-events.json";
import membershipProducts from "../../../data/mock/membership-products.json";
import creditLedger from "../../../data/mock/credit-ledger.json";
import inventoryAreas from "../../../data/mock/inventory-areas.json";
import areaStewards from "../../../data/mock/area-stewards.json";
import inventoryItems from "../../../data/mock/inventory-items.json";
import itemPhotos from "../../../data/mock/item-photos.json";
import itemEvents from "../../../data/mock/item-events.json";
import settings from "../../../data/mock/settings.json";
import promoSlides from "../../../data/mock/promos.json";
import displayConfig from "../../../data/mock/display-config.json";
import displayPhotos from "../../../data/mock/display-photos.json";

function isoOffset(msFromNow: number): string {
  return new Date(Date.now() + msFromNow).toISOString();
}

/** Live sessions/blocks/classes so the lobby display always has demo content. */
function withDisplayLiveOverlays(
  bundle: MockFixtureBundle,
): MockFixtureBundle {
  const hour = 3600_000;
  const liveUsage = [
    {
      id: "us-live-prusa",
      userId: "u-maya",
      machineId: "m-prusa-mk4",
      badgeId: "badge-maya",
      startedAt: isoOffset(-45 * 60_000),
      endedAt: null,
      reservationId: null,
      endedBy: "reader" as const,
      createdAt: isoOffset(-45 * 60_000),
      updatedAt: isoOffset(-45 * 60_000),
    },
    {
      id: "us-live-sewing",
      userId: "u-sam",
      machineId: "m-sewing-1",
      badgeId: "badge-sam",
      startedAt: isoOffset(-20 * 60_000),
      endedAt: null,
      reservationId: null,
      endedBy: "reader" as const,
      createdAt: isoOffset(-20 * 60_000),
      updatedAt: isoOffset(-20 * 60_000),
    },
    {
      id: "us-live-heatpress",
      userId: "u-jordan",
      machineId: "m-vinyl-cutter",
      badgeId: "badge-jordan",
      startedAt: isoOffset(-10 * 60_000),
      endedAt: null,
      reservationId: null,
      endedBy: "reader" as const,
      createdAt: isoOffset(-10 * 60_000),
      updatedAt: isoOffset(-10 * 60_000),
    },
  ];

  const liveMaint = {
    id: "maint-live-bandsaw",
    machineId: "m-band-saw",
    startsAt: isoOffset(-2 * hour),
    endsAt: isoOffset(6 * hour),
    reason: "Blade tracking adjustment",
    createdById: "u-staff",
    createdAt: isoOffset(-2 * hour),
    updatedAt: isoOffset(-2 * hour),
  };

  const liveRes = {
    id: "res-live-laser",
    userId: "u-quinn",
    machineId: "m-laser-co2",
    startsAt: isoOffset(90 * 60_000),
    endsAt: isoOffset(150 * 60_000),
    status: "booked" as const,
    createdById: "u-quinn",
    cancelledAt: null,
    cancelReason: null,
    createdAt: isoOffset(-hour),
    updatedAt: isoOffset(-hour),
  };

  const liveClassToday = {
    id: "class-live-today-orient",
    title: "Shop Orientation",
    slug: "shop-orientation-live-today",
    descriptionSlug: "class-shop-orientation",
    category: "orientation" as const,
    instructorId: "u-staff",
    startsAt: isoOffset(2 * hour),
    endsAt: isoOffset(3.5 * hour),
    capacity: 12,
    priceCents: 0,
    zeffyUrl: null,
    prerequisiteCertificationIds: [] as string[],
    location: "Discover Burien Makerspace — Main Floor",
    cancellationCutoffHours: 24,
    published: true,
    createdAt: isoOffset(-24 * hour),
    updatedAt: isoOffset(-hour),
  };

  const liveCheckoff = {
    id: "class-live-checkoff-laser",
    title: "Laser Cutter Checkoff",
    slug: "laser-checkoff-live",
    descriptionSlug: "class-laser-basics",
    category: "certification_checkoff" as const,
    instructorId: "u-admin",
    startsAt: isoOffset(26 * hour),
    endsAt: isoOffset(28 * hour),
    capacity: 4,
    priceCents: 0,
    zeffyUrl: null,
    prerequisiteCertificationIds: ["cert-shop-orientation"],
    location: "Laser room",
    cancellationCutoffHours: 24,
    published: true,
    createdAt: isoOffset(-24 * hour),
    updatedAt: isoOffset(-hour),
  };

  const liveWorkshop = {
    id: "class-live-workshop-3d",
    title: "Intro to 3D Printing",
    slug: "3d-printing-live-weekend",
    descriptionSlug: "class-3d-printing-intro",
    category: "workshop" as const,
    instructorId: "u-staff",
    startsAt: isoOffset(50 * hour),
    endsAt: isoOffset(52 * hour),
    capacity: 8,
    priceCents: 3500,
    zeffyUrl: "https://www.zeffy.com/en-US/donation-form/example-the-box",
    prerequisiteCertificationIds: ["cert-shop-orientation"],
    location: "Discover Burien Makerspace — 3D Corner",
    cancellationCutoffHours: 24,
    published: true,
    createdAt: isoOffset(-24 * hour),
    updatedAt: isoOffset(-hour),
  };

  return {
    ...bundle,
    usageSessions: [...bundle.usageSessions, ...liveUsage],
    maintenanceBlocks: [...bundle.maintenanceBlocks, liveMaint],
    reservations: [...bundle.reservations, liveRes],
    classSessions: [
      ...bundle.classSessions,
      liveClassToday,
      liveCheckoff,
      liveWorkshop,
    ],
  };
}

/** Load the static mock fixture bundle (module-level imports; do not mutate). */
export function loadFixtures(): MockFixtureBundle {
  const base: MockFixtureBundle = {
    users: (users as MockFixtureBundle["users"]).map((u) => ({
      ...u,
      isTeacher: Boolean(u.isTeacher),
      shopAccess: u.shopAccess ?? true,
    })),
    badges: badges as MockFixtureBundle["badges"],
    certifications: certifications as MockFixtureBundle["certifications"],
    userCertifications:
      userCertifications as MockFixtureBundle["userCertifications"],
    machines: (machines as Array<Record<string, unknown>>).map((m) => {
      const area = String(m.area) as MockFixtureBundle["machines"][number]["area"];
      const id = String(m.id);
      const name = String(m.name);
      const billed = billingFor({
        id,
        name,
        area,
        hourlyRateCents:
          m.hourlyRateCents == null ? null : Number(m.hourlyRateCents),
      });
      return {
        ...m,
        reservationRequired: m.reservationRequired ?? false,
        attendedOperationRequired: m.attendedOperationRequired ?? false,
        locationLabel: m.locationLabel ?? "",
        gettingStartedVideoUrl: m.gettingStartedVideoUrl ?? null,
        maxReservationHours:
          m.maxReservationHours == null ? null : Number(m.maxReservationHours),
        hourlyRateCents: billed.hourlyRateCents,
      };
    }) as MockFixtureBundle["machines"],
    reservations: reservations as MockFixtureBundle["reservations"],
    maintenanceBlocks:
      maintenanceBlocks as MockFixtureBundle["maintenanceBlocks"],
    toolChampionTerms:
      toolChampionTerms as MockFixtureBundle["toolChampionTerms"],
    usageSessions: usageSessions as MockFixtureBundle["usageSessions"],
    accessLogs: accessLogs as MockFixtureBundle["accessLogs"],
    classSessions: classSessions as MockFixtureBundle["classSessions"],
    bookings: bookings as MockFixtureBundle["bookings"],
    classInterestBoards: (
      classInterestBoards as MockFixtureBundle["classInterestBoards"]
    ).map((b) => ({
      ...b,
      threshold: b.threshold ?? 8,
    })),
    classInterestSignups:
      classInterestSignups as MockFixtureBundle["classInterestSignups"],
    learningModules: (
      learningModules as Array<Record<string, unknown>>
    ).map((m) => ({
      ...m,
      equipmentStatus: m.equipmentStatus ?? "confirmed",
    })) as MockFixtureBundle["learningModules"],
    lessons: (lessons as Array<Record<string, unknown>>).map((l) => ({
      ...l,
      gap: l.gap ?? false,
    })) as MockFixtureBundle["lessons"],
    lessonVideos: lessonVideos as MockFixtureBundle["lessonVideos"],
    questions: (questions as Array<Record<string, unknown>>).map((q) => {
      const correctIndex = (q.correctIndex as number) ?? 0;
      const correctIndexes =
        (q.correctIndexes as number[] | undefined) ?? [correctIndex];
      return {
        ...q,
        correctIndex,
        correctIndexes,
        safetyCritical: q.safetyCritical ?? false,
        source: q.source ?? "video",
        sourceVideoId: q.sourceVideoId ?? null,
        verifyAgainstVideo: q.verifyAgainstVideo ?? true,
        answerPending: q.answerPending ?? false,
      };
    }) as MockFixtureBundle["questions"],
    lessonProgress: lessonProgress as MockFixtureBundle["lessonProgress"],
    videoWatches: videoWatches as MockFixtureBundle["videoWatches"],
    quizAttempts: quizAttempts as MockFixtureBundle["quizAttempts"],
    volunteerRoles: volunteerRoles as MockFixtureBundle["volunteerRoles"],
    volunteerInterests:
      volunteerInterests as MockFixtureBundle["volunteerInterests"],
    people: people as MockFixtureBundle["people"],
    projects: DEFAULT_PROJECTS.map((p) => ({ ...p })),
    calendarNotices: FIRST_CALENDAR_NOTICES.map((n) => ({ ...n })),
    homePromotions: FIRST_HOME_PROMOTIONS.map((p) => ({ ...p, classKeys: [...p.classKeys] })),
    eventPhotos: [],
    // Skye is on Nova's membership, and paid for.
    householdPeople: [
      {
        id: "household-u-skye",
        userId: "u-skye",
        primaryUserId: "u-nova",
        firstName: "Skye",
        lastName: "Park",
        rate: "adult",
        addedAt: "2026-08-01T17:00:00.000Z",
        removedAt: null,
        activeUntil: "2099-01-01T00:00:00.000Z",
      },
    ],
    parentWaivers: [],
    waiverTexts: [],
    waiverSignings: [],
    householdPayments: [
      {
        id: "pay-fixture-nova",
        primaryUserId: "u-nova",
        subscriptionId: "sub-fixture-nova",
        monthlyCents: 2000,
        paidAt: "2026-08-01T17:05:00.000Z",
        paidUntil: "2099-01-01T00:00:00.000Z",
        renews: false,
        voidedAt: null,
      },
    ],
    siteInfo: { ...DEFAULT_SITE_INFO },
    rateCard: { ...DEFAULT_RATE_CARD },
    openingHours: DEFAULT_OPENING_HOURS.map((day) => (day ? { ...day } : null)),
    memberClassCode: { ...NO_MEMBER_CLASS_CODE },
    bounties: bounties as MockFixtureBundle["bounties"],
    wishlistZones: wishlistZones as MockFixtureBundle["wishlistZones"],
    wishlistItems: wishlistItems as MockFixtureBundle["wishlistItems"],
    wishlistPurchaseReports:
      wishlistPurchaseReports as MockFixtureBundle["wishlistPurchaseReports"],
    wishlistFundraising: { ...DEFAULT_WISHLIST_FUNDRAISING },
    zeffyClassNumbers: normalizeZeffyClassNumbers(null),
    zeffyPhotos: { pages: {} },
    contentPages: contentPages as MockFixtureBundle["contentPages"],
    waiverSignatures:
      waiverSignatures as MockFixtureBundle["waiverSignatures"],
    policyAcknowledgements:
      policyAcknowledgements as MockFixtureBundle["policyAcknowledgements"],
    auditEvents: auditEvents as MockFixtureBundle["auditEvents"],
    membershipProducts: (
      membershipProducts as MockFixtureBundle["membershipProducts"]
    ).map((p) => ({
      ...p,
      creditGrantCents:
        typeof p.creditGrantCents === "number"
          ? p.creditGrantCents
          : inferCreditGrantCents({
              name: p.name,
              summary: p.summary,
              priceCents: p.priceCents,
              tier: p.tier,
            }),
    })),
    creditLedgerEntries:
      creditLedger as MockFixtureBundle["creditLedgerEntries"],
    redemptionCodes: [],
    inventoryAreas: inventoryAreas as MockFixtureBundle["inventoryAreas"],
    areaStewards: areaStewards as MockFixtureBundle["areaStewards"],
    // Items are listed on the public Equipment page unless a row says otherwise.
    inventoryItems: (
      inventoryItems as Array<
        Omit<MockFixtureBundle["inventoryItems"][number], "showPublicly"> & {
          showPublicly?: boolean;
        }
      >
    ).map((item) => ({ ...item, showPublicly: item.showPublicly ?? true })),
    itemPhotos: itemPhotos as MockFixtureBundle["itemPhotos"],
    itemEvents: itemEvents as MockFixtureBundle["itemEvents"],
    settings: {
      ...(settings as MockFixtureBundle["settings"]),
      requireSafetyCriticalAll:
        (settings as { requireSafetyCriticalAll?: boolean })
          .requireSafetyCriticalAll ?? true,
    },
    promoSlides: promoSlides as MockFixtureBundle["promoSlides"],
    displayConfig: displayConfig as MockFixtureBundle["displayConfig"],
    displayPhotos: displayPhotos as MockFixtureBundle["displayPhotos"],
  };
  return withDisplayLiveOverlays(base);
}

/** Deep-clone fixtures for mutable provider state. */
export function cloneFixtures(bundle: MockFixtureBundle): MockFixtureBundle {
  return structuredClone(bundle);
}
