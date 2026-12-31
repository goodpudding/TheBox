import type { ZeffyClassNumbers } from "@/lib/zeffy-class-numbers";
import type { ZeffyPhotos } from "@/lib/zeffy-photos";
import type { WishlistFundraising } from "./fundraising";
import type { CalendarNotice } from "@/lib/calendar-notices";
import type { ParentWaiverRow } from "@/lib/parent-waiver";
import type { WaiverSigning, WaiverText } from "@/lib/waiver-signing";
import type { HouseholdPayment, HouseholdPerson } from "@/lib/household";
import type { EventPhotoSet } from "@/lib/event-photos";
import type { HomePromotion } from "@/lib/home-promotions";
import type { MemberClassCode } from "@/lib/member-class-code";
import type { OpeningHours } from "@/lib/opening-hours";
import type { RateCard } from "@/lib/rate-card";

/** Shared domain types for the Discover Burien Makerspace portal. Fixtures and Prisma mirror these. */

export type ISODateTime = string;
export type ISODate = string;

export type Role = "member" | "staff" | "admin";
export type MembershipStatus = "active" | "lapsed" | "suspended" | "pending";

export type UserRole = "member" | "staff" | "admin";

/** Product ladder — base Maker rates unchanged; new tiers sit beside them. */
export type MembershipTier =
  | "day"
  | "community"
  | "maker"
  | "household_addon"
  | "patron"
  | "friend"
  | "scholarship"
  | "maker_pro"
  | "unlimited"
  | "team"
  | "shop_steward";

export type BillingInterval = "daily" | "monthly" | "annual" | "none";

/** When a catalog product becomes joinable / visible. */
export type MembershipPhase = 1 | 2 | 3;

export type CertificationStatus =
  | "not_started"
  | "knowledge_passed"
  | "certified"
  | "expired"
  | "revoked";

export type ReservationStatus = "booked" | "cancelled" | "completed" | "no_show";

export type BookingStatus =
  | "awaiting_payment"
  | "booked"
  | "waitlisted"
  | "cancelled"
  | "expired"
  | "attended"
  | "no_show";

export type ClassCategory =
  | "orientation"
  | "certification_checkoff"
  | "workshop"
  | "open_studio";

export type MachineArea =
  | "3d_printing"
  | "laser"
  | "woodshop"
  | "textiles_vinyl"
  | "sublimation"
  | "cnc_plasma"
  | "hand_tools";

export type VideoProvider = "youtube";
export type VideoRole = "primary" | "supporting" | "conditional";
export type EquipmentStatus = "confirmed" | "unconfirmed";
export type QuestionSource = "video" | "shop-policy";

export type PublishBlocker =
  | "answerPending"
  | "primaryVideoUnreviewed"
  | "equipmentUnconfirmed"
  | "gapLesson";

export type VolunteerInterestStatus =
  | "new"
  | "contacted"
  | "accepted"
  | "declined"
  | "archived";

/** Member-fulfillable request from a neighbor or local business. */
export type BountyStatus = "open" | "claimed" | "completed";

/** Public shop ask — only staff (or a succeeded Zeffy match) can mark fulfilled. */
export type WishlistItemStatus = "needed" | "fulfilled";
export type WishlistItemTier = "core" | "stretch";
export type WishlistFulfilledBy = "staff" | "zeffy";
export type WishlistPurchaseReportStatus = "pending" | "confirmed" | "dismissed";

export type AccessDenyReason =
  | "user_inactive"
  | "waiver_unsigned"
  | "waiver_outdated"
  | "badge_inactive"
  | "badge_unlinked"
  | "cert_missing"
  | "cert_expired"
  | "cert_revoked"
  | "machine_inactive"
  | "unknown_badge"
  | "unknown_reader"
  | "no_shop_access"
  | "reservation_required";

export type AuditAction =
  | "member_created"
  | "rate_card_changed"
  | "opening_hours_changed"
  | "member_class_code_changed"
  | "volunteer_role_saved"
  | "badge_registered"
  | "badge_deactivated"
  | "badge_reactivated"
  | "bounty_edited_by_staff"
  | "bounty_hidden"
  | "bounty_unhidden"
  | "bounty_reopened"
  | "bounty_removed"
  | "maintenance_updated"
  | "maintenance_removed"
  | "area_stewards_changed"
  | "learning_lesson_removed"
  | "learning_video_removed"
  | "learning_question_removed"
  | "class_cancelled"
  | "class_restored"
  | "booking_added_by_staff"
  | "booking_cancelled_by_staff"
  | "member_role_changed"
  | "sign_in_link_emailed"
  | "member_updated"
  | "codes_created"
  | "code_voided"
  | "code_redeemed"
  | "membership_lapsed"
  | "content_page_created"
  | "content_page_updated"
  | "waiver_signed"
  | "policy_acknowledged"
  | "cert_knowledge_passed"
  | "cert_checked_off"
  | "cert_revoked"
  | "cert_expired"
  | "status_changed"
  | "badge_linked"
  | "badge_unlinked"
  | "booking_marked_paid"
  | "booking_paid_zeffy"
  | "booking_created_zeffy"
  | "membership_applied_zeffy"
  | "household_person_added"
  | "household_person_removed"
  | "household_person_on"
  | "household_paid"
  | "parent_waiver_needed"
  | "parent_waiver_received"
  | "parent_waiver_emailed"
  | "parent_waiver_signed"
  | "parent_waiver_not_needed"
  | "credits_granted"
  | "credits_class_paid"
  | "reservation_overridden"
  | "maintenance_created"
  | "tool_champion_requested"
  | "tool_champion_activated"
  | "tool_champion_completed"
  | "wishlist_purchase_reported"
  | "wishlist_item_fulfilled"
  | "wishlist_purchase_dismissed"
  | "wishlist_fundraising_changed"
  | "member.pin_reset"
  | "workstation.pin_failed";

/** 2-month machine maintain + train commitment. */
export type ToolChampionStatus =
  | "pending"
  | "active"
  | "completed"
  | "withdrawn"
  | "declined";

/** Demand board before a ClassSession exists. */
export type ClassInterestStatus =
  | "pending"
  | "open"
  | "ready"
  | "expired"
  | "scheduled"
  | "cancelled";

export interface Timestamps {
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  deletedAt?: ISODateTime | null;
}

export interface User extends Timestamps {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  displayName: string;
  phone?: string;
  role: Role;
  status: MembershipStatus;
  tier: MembershipTier | null;
  billingInterval?: BillingInterval | null;
  /** Set on household add-on members — shares primary’s plan / address. */
  householdPrimaryUserId?: string | null;
  /** Friend (and similar) have no machine access even when status is active. */
  shopAccess: boolean;
  /**
   * Orthogonal to role/status — shop instructors can publish interest boards
   * even without an active membership.
   */
  isTeacher: boolean;
  /** Day-pass credit toward first month if joining within this window. */
  dayPassCreditExpiresAt?: ISODateTime | null;
  scholarshipExpiresAt?: ISODateTime | null;
  /**
   * When a membership that came from a redemption code ends. Empty for a
   * member who pays through Zeffy, whose payments are what keep them active.
   */
  membershipEndsAt?: ISODateTime | null;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  emergencyContactRelation?: string;
  profileComplete: boolean;
  /** True once a shop PIN hash exists. The hash itself is never on this object. */
  kioskPinSet?: boolean;
  /** Staff issued a temporary PIN; the member must choose their own. */
  kioskPinMustChange?: boolean;
  /** Fixture annotation only; ignored by runtime */
  _notes?: string;
}

export interface MembershipProduct extends Timestamps {
  id: string;
  tier: MembershipTier;
  name: string;
  summary: string;
  priceCents: number;
  billingInterval: BillingInterval;
  /** Alternate annual price shown on the same card when applicable */
  annualPriceCents?: number | null;
  shopAccess: boolean;
  phase: MembershipPhase;
  /** Shown on /join now (Phase 3 products may be coming-soon). */
  visibleOnJoin: boolean;
  joinable: boolean;
  highlight?: boolean;
  sortOrder: number;
  /** e.g. household is an add-on, not a standalone primary */
  isAddOn?: boolean;
  cappedSeats?: number | null;
  /** Zeffy campaign this product was synced from (membership catalog). */
  zeffyCampaignId?: string | null;
  /** Zeffy rate (membership type) id. */
  zeffyRateId?: string | null;
  /** Public Zeffy checkout URL for this membership type. */
  zeffyUrl?: string | null;
  /** Cents granted on each succeeded membership payment. Plus = 5000; others 0. */
  creditGrantCents?: number;
}

export interface Badge extends Timestamps {
  id: string;
  uid: string;
  label?: string;
  userId: string | null;
  active: boolean;
}

export interface WaiverSignature extends Timestamps {
  id: string;
  userId: string;
  version: string;
  signedAt: ISODateTime;
  fullNameTyped: string;
  ip: string;
  userAgent?: string;
}

export interface PolicyAcknowledgement extends Timestamps {
  id: string;
  userId: string;
  policySlug: string;
  version: string;
  acknowledgedAt: ISODateTime;
}

export interface Certification extends Timestamps {
  id: string;
  slug: string;
  name: string;
  description: string;
  knowledgeOnly: boolean;
  requiresCertificationIds: string[];
  expiryMonths: number | null;
  sortOrder: number;
  active: boolean;
}

export interface UserCertification extends Timestamps {
  id: string;
  userId: string;
  certificationId: string;
  status: CertificationStatus;
  knowledgePassedAt?: ISODateTime | null;
  checkedOffAt?: ISODateTime | null;
  checkedOffById?: string | null;
  expiresAt?: ISODateTime | null;
  revokedAt?: ISODateTime | null;
  revokedById?: string | null;
  revokeReason?: string | null;
}

export interface Machine extends Timestamps {
  id: string;
  name: string;
  area: MachineArea;
  requiredCertificationIds: string[];
  readerKey: string;
  active: boolean;
  /** Soft advisory — start still allowed without a reservation. */
  reservationRecommended: boolean;
  /** Hard gate — badge start denied without an overlapping booked reservation. */
  reservationRequired: boolean;
  /**
   * Heat/blade machines must be watched every second they run.
   * Printers may run unattended. Drives /reserve + lobby badges and
   * blocks attended machines from booking past closing.
   */
  attendedOperationRequired: boolean;
  /** Physical place in the shop, e.g. "Woodshop · Bay A". */
  locationLabel: string;
  /** External getting-started video (YouTube/Vimeo/etc.), if any. */
  gettingStartedVideoUrl: string | null;
  /**
   * Max length of a single reservation in hours (e.g. 5 for FDM printers).
   * Falls back to OrgSettings.maxHoursPerDay when null.
   */
  maxReservationHours: number | null;
  sortOrder: number;
  /**
   * Optional hourly override. When omitted, Trey’s fixture rates in
   * `src/lib/credits.ts` apply (woodshop free, plasma setup+$20/hr, 3D grams TBD…).
   */
  hourlyRateCents?: number | null;
}

export interface Reservation extends Timestamps {
  id: string;
  userId: string;
  machineId: string;
  startsAt: ISODateTime;
  endsAt: ISODateTime;
  status: ReservationStatus;
  createdById: string;
  cancelledAt?: ISODateTime | null;
  cancelReason?: string | null;
}

export interface MaintenanceBlock extends Timestamps {
  id: string;
  machineId: string;
  startsAt: ISODateTime;
  endsAt: ISODateTime;
  reason: string;
  createdById: string;
}

/**
 * Someone who maintains a machine and helps train others on it for a
 * fixed term (default two months). Completing three unlocks the Shop lead track.
 */
export interface ToolChampionTerm extends Timestamps {
  id: string;
  userId: string;
  machineId: string;
  status: ToolChampionStatus;
  startsAt: ISODateTime | null;
  endsAt: ISODateTime | null;
  notes?: string | null;
}

export interface UsageSession extends Timestamps {
  id: string;
  userId: string;
  machineId: string;
  badgeId: string;
  startedAt: ISODateTime;
  endedAt?: ISODateTime | null;
  reservationId?: string | null;
  endedBy: "reader" | "timeout" | "staff" | "system";
}

export interface AccessLog extends Timestamps {
  id: string;
  readerKey: string;
  machineId?: string | null;
  badgeUid: string;
  userId?: string | null;
  allow: boolean;
  reason?: AccessDenyReason | "ok" | null;
  reservationNotice?: string | null;
  sessionId?: string | null;
  requestedAt: ISODateTime;
}

export type ClassSource = "zeffy" | "csv" | "admin";

export interface ClassSession extends Timestamps {
  id: string;
  title: string;
  slug: string;
  descriptionSlug: string;
  category: ClassCategory;
  instructorId: string;
  startsAt: ISODateTime;
  endsAt: ISODateTime;
  capacity: number;
  priceCents: number;
  zeffyUrl?: string | null;
  /** Zeffy campaign UUID — links calendar Register + payment webhooks. */
  zeffyCampaignId?: string | null;
  zeffyOccurrenceId?: string | null;
  source?: ClassSource;
  googleEventId?: string | null;
  googleCalendarId?: string | null;
  syncedAt?: ISODateTime | null;
  cancelledAt?: ISODateTime | null;
  /** Field names a staff edit owns. Zeffy sync skips these. */
  staffEditedFields?: string[] | null;
  prerequisiteCertificationIds: string[];
  location: string;
  cancellationCutoffHours: number | null;
  published: boolean;
}

export type CreditLedgerKind =
  | "membership_grant"
  | "staff_grant"
  | "zeffy_payment"
  | "machine"
  | "machine_refund"
  | "class"
  | "class_refund"
  | "gift_code";

/**
 * One in-app wallet. Zeffy never holds the balance. Signed cents:
 * grants are positive, spend is negative. Sum may go negative (overage).
 */
export interface CreditLedgerEntry extends Timestamps {
  id: string;
  userId: string;
  kind: CreditLedgerKind;
  amountCents: number;
  sourcePaymentId?: string | null;
  usageSessionId?: string | null;
  workstationSessionId?: string | null;
  equipmentJobId?: string | null;
  bookingId?: string | null;
  actorId?: string | null;
  note?: string | null;
  occurredAt: ISODateTime;
}

export type RedemptionCodeKind = "credit" | "membership" | "class";

/**
 * A code staff create and one person redeems, once: a gift card, a prize, a
 * promo. What it gives depends on its kind.
 */
export interface RedemptionCode extends Timestamps {
  id: string;
  /** Fifteen characters, stored without dashes. See src/lib/redemption-code.ts. */
  code: string;
  kind: RedemptionCodeKind;
  /** credit: how much shop credit. */
  amountCents?: number | null;
  /** membership: which tier, and for how many months. */
  tier?: MembershipTier | null;
  months?: number | null;
  /** class: this class only, or any one class up to a price. One of the two. */
  classSessionId?: string | null;
  maxPriceCents?: number | null;
  /** For staff: who bought it, a card number. Never shown to the redeemer. */
  note?: string | null;
  zeffyPaymentId?: string | null;
  expiresAt?: ISODateTime | null;
  createdById?: string | null;
  redeemedAt?: ISODateTime | null;
  redeemedByUserId?: string | null;
  /** What it turned into, for the staff list: "$25.00 shop credit". */
  redeemedSummary?: string | null;
  voidedAt?: ISODateTime | null;
  voidedById?: string | null;
  /** The short number on a printed gift card: 14 for "014". Unique when set. */
  cardNumber?: number | null;
  /** The staff member who redeemed it for someone at the desk. */
  redeemedByStaffId?: string | null;
}

export interface CreditWallet {
  userId: string;
  balanceCents: number;
  entries: CreditLedgerEntry[];
  /** The Maker+ credit of the family they are on, which they may spend too. */
  shared?: { ownerId: string; ownerName: string; balanceCents: number } | null;
}

export interface Booking extends Timestamps {
  id: string;
  classSessionId: string;
  userId: string;
  status: BookingStatus;
  waitlistPosition?: number | null;
  paidAt?: ISODateTime | null;
  paidMarkedById?: string | null;
  /** Zeffy payment id — idempotency key for webhook/sync. */
  zeffyPaymentId?: string | null;
  paymentHoldExpiresAt?: ISODateTime | null;
  cancelledAt?: ISODateTime | null;
  attendedAt?: ISODateTime | null;
}

/** Community demand board — becomes a ClassSession after staff schedules. */
export interface ClassInterestBoard extends Timestamps {
  id: string;
  title: string;
  summary: string;
  category: ClassCategory;
  status: ClassInterestStatus;
  threshold: number;
  /** Null for guest / email-form suggestions. */
  proposedByUserId?: string | null;
  contactName: string;
  contactEmail: string;
  /** Teacher who may instruct once scheduled. */
  instructorHintUserId?: string | null;
  opensAt?: ISODateTime | null;
  closesAt?: ISODateTime | null;
  scheduledClassSessionId?: string | null;
  /** After schedule: only interest list may book until this time. */
  priorityBookingEndsAt?: ISODateTime | null;
  resuggestedFromId?: string | null;
  reviewedById?: string | null;
  reviewedAt?: ISODateTime | null;
  staffNotes?: string | null;
}

export interface ClassInterestSignup extends Timestamps {
  id: string;
  boardId: string;
  userId?: string | null;
  email: string;
  displayName: string;
}

export interface LearningModule extends Timestamps {
  id: string;
  slug: string;
  title: string;
  summary: string;
  certificationId: string;
  knowledgeOnly: boolean;
  published: boolean;
  /** Confirmed shop equipment vs placeholder certs (embroidery/sublimation). */
  equipmentStatus: EquipmentStatus;
  passThresholdPercent: number;
  attemptLimit: number;
  sortOrder: number;
}

export interface Lesson extends Timestamps {
  id: string;
  moduleId: string;
  slug: string;
  title: string;
  contentSlug: string;
  sortOrder: number;
  estimatedMinutes: number;
  /** Empty placeholder lesson — blocks publish until staff write content. */
  gap?: boolean;
}

export interface LessonVideo extends Timestamps {
  id: string;
  lessonId: string;
  order: number;
  provider: VideoProvider;
  youtubeId: string;
  url: string;
  title: string;
  channel: string;
  role: VideoRole;
  condition?: string | null;
  durationSeconds?: number | null;
  verifiedAt?: ISODateTime | null;
  staffReviewed: boolean;
  notes?: string | null;
}

export interface Question extends Timestamps {
  id: string;
  moduleId: string;
  prompt: string;
  choices: string[];
  correctIndex: number;
  /** Multi-select correct indexes when type is multi; otherwise [correctIndex]. */
  correctIndexes?: number[];
  explanation?: string;
  active: boolean;
  safetyCritical: boolean;
  source: QuestionSource;
  sourceVideoId?: string | null;
  verifyAgainstVideo: boolean;
  answerPending: boolean;
}

export interface LessonProgress extends Timestamps {
  id: string;
  userId: string;
  lessonId: string;
  completedAt: ISODateTime;
}

/** Honor-system watch mark — unlocks quiz when all primary videos are watched. */
export interface VideoWatch extends Timestamps {
  id: string;
  userId: string;
  videoId: string;
  watchedAt: ISODateTime;
}

export interface QuizAttempt extends Timestamps {
  id: string;
  userId: string;
  moduleId: string;
  questionIds: string[];
  answers: (number | number[] | null)[];
  scorePercent: number;
  passed: boolean;
  thresholdMet?: boolean;
  safetyCriticalMissedIds?: string[];
  startedAt: ISODateTime;
  submittedAt: ISODateTime;
}

export type ContentCategory =
  | "policy"
  | "waiver"
  | "lesson"
  | "class"
  | "volunteer"
  | "hours"
  | "faq"
  /** A piece of text on a page. The slug is one of TEXT_BLOCKS. */
  | "block"
  | "other";

export interface ContentPage extends Timestamps {
  id: string;
  /** Legacy Notion page id (Notion CMS is deprecated; kept for fixture compatibility). */
  notionId?: string | null;
  /** Google Drive file id when the page is synced from the Drive CMS. */
  googleFileId?: string | null;
  slug: string;
  title: string;
  html: string;
  markdownPath?: string;
  category: ContentCategory;
  version: string;
  syncedAt?: ISODateTime | null;
  published: boolean;
}

export interface VolunteerRole extends Timestamps {
  id: string;
  slug: string;
  title: string;
  contentSlug: string;
  active: boolean;
  sortOrder: number;
}

/** Public staff / instructor directory — not the same as User.role. */
export type PersonKind = "staff" | "instructor";

export interface Person extends Timestamps {
  id: string;
  slug: string;
  name: string;
  roleTitle: string;
  kind: PersonKind;
  bio: string;
  sortOrder: number;
  published: boolean;
}

/** One picture in the "Made at the makerspace" gallery. */
export interface Project extends Timestamps {
  id: string;
  title: string;
  maker: string;
  /** Free text: "Laser", "Woodshop". */
  area: string;
  caption: string;
  /** A path on this site (an uploaded photo, or a file under /images) or an https address. */
  imageSrc: string;
  imageAlt: string;
  sortOrder: number;
  published: boolean;
}

/** Facts about the shop shown in the footer and wherever social links appear. */
export interface SiteInfo {
  orgName: string;
  addressLine: string;
  blurb: string;
  facebookUrl: string;
  instagramUrl: string;
}

export interface VolunteerInterest extends Timestamps {
  id: string;
  name: string;
  email: string;
  phone?: string;
  roleId?: string | null;
  message: string;
  status: VolunteerInterestStatus;
  userId?: string | null;
  reviewedById?: string | null;
  reviewedAt?: ISODateTime | null;
  notes?: string | null;
}

/** Shop-area grouping on the public wishlist. Catalog is fixture-backed. */
export interface WishlistZone {
  id: string;
  name: string;
  why: string;
  sortOrder: number;
}

/** One ask on the public wishlist. External buy links until a Zeffy campaign is attached. */
export interface WishlistItem extends Timestamps {
  id: string;
  zoneId: string;
  name: string;
  model: string;
  qty: number;
  priceCents: number;
  estimated: boolean;
  url: string | null;
  /** Optional Zeffy campaign — a succeeded payment with this id fulfills the item. */
  zeffyCampaignId?: string | null;
  zeffyPaymentId?: string | null;
  note?: string | null;
  tier: WishlistItemTier;
  status: WishlistItemStatus;
  fulfilledAt?: ISODateTime | null;
  fulfilledBy?: WishlistFulfilledBy | null;
  sortOrder: number;
}

/** Guest/member “I bought this” — stays pending until staff confirms. Never hides the item. */
export interface WishlistPurchaseReport extends Timestamps {
  id: string;
  itemId: string;
  name: string;
  email: string;
  note?: string | null;
  userId?: string | null;
  status: WishlistPurchaseReportStatus;
  reviewedById?: string | null;
  reviewedAt?: ISODateTime | null;
}

/** Public request to have something made in the shop. */
export interface Bounty extends Timestamps {
  id: string;
  title: string;
  description: string;
  requesterName: string;
  requesterEmail: string;
  businessName?: string | null;
  /** Signed-in user who submitted, if any. */
  userId?: string | null;
  status: BountyStatus;
  claimedByUserId?: string | null;
  claimedAt?: ISODateTime | null;
  completedAt?: ISODateTime | null;
}

export interface OrgSettings {
  orgName: string;
  paymentUrl: string;
  /** General / membership checkout (Zeffy). */
  donationUrl: string;
  scholarshipDonationUrl: string;
  contactEmail: string;
  hoursContentSlug: string;
  currentWaiverVersion: string;
  memberExpectationsPolicySlug: string;
  quizPassThresholdPercent: number;
  quizAttemptLimit: number;
  quizQuestionCount: number;
  /** When true, pass requires every safetyCritical question correct. */
  requireSafetyCriticalAll: boolean;
  classCancellationCutoffHours: number;
  paymentHoldHours: number;
  reservationHorizonDays: number;
  maxHoursPerDay: number;
  maxOpenReservations: number;
  reservationSlotMinutes: number;
  /** Self-selected Community rate seat cap (honor system). */
  communitySeatCap: number;
  /** Maker monthly dues — scholarship seats = fund ÷ this. */
  makerMonthlyCents: number;
  /** Portion of Patron dues that funds scholarships ($20 of $60). */
  patronScholarshipSurchargeCents: number;
  /** Ledger balance for scholarship funding (Patron surcharges + earmarked gifts). */
  scholarshipFundBalanceCents: number;
  /** Currently awarded scholarship seats (6-month awards). */
  scholarshipSeatsAwarded: number;
  /** Show Phase 3 tiers on Join as coming soon. */
  showPhase3Tiers: boolean;
  defaultInstructorId?: string | null;
  defaultClassCapacity?: number;
  updatedAt: ISODateTime;
}

export interface ScholarshipFundSummary {
  fundBalanceCents: number;
  makerMonthlyCents: number;
  seatsFundable: number;
  seatsAwarded: number;
  seatsAvailable: number;
  patronSurchargeCents: number;
  communitySeatCap: number;
  communitySeatsUsed: number;
}

export interface AuditEvent extends Timestamps {
  id: string;
  action: AuditAction;
  actorId: string | null;
  subjectUserId?: string | null;
  entityType: string;
  entityId: string;
  metadata?: Record<string, unknown>;
  occurredAt: ISODateTime;
}

export type DisplayPanelId =
  | "today"
  | "machines"
  | "upcoming"
  | "certs"
  | "bounties"
  | "promos"
  | "membership"
  | "findus"
  | "spotlight"
  | "community";

export type NameDisplayMode = "none" | "first" | "firstLast";

export type MachineFloorStatus =
  | "available"
  | "in_use"
  | "reserved"
  | "maintenance";

export interface PromoSlide extends Timestamps {
  id: string;
  title: string;
  body: string;
  imageUrl: string | null;
  qrUrl: string | null;
  startsAt: ISODateTime;
  endsAt: ISODateTime;
  active: boolean;
  sortOrder: number;
}

/** How much the lobby display animates. "calm" is for a slow kiosk. */
export type DisplayMotion = "full" | "calm";

export interface DisplayConfig {
  panelOrder: DisplayPanelId[];
  cadenceSeconds: number;
  pinnedPanel: DisplayPanelId | null;
  nameDisplayMode: NameDisplayMode;
  membershipEveryNRotations: number;
  motion: DisplayMotion;
  updatedAt: ISODateTime;
}

/**
 * A photo the lobby display rotates through. The image bytes are stored apart
 * from this row and served by id.
 */
export interface DisplayPhoto extends Timestamps {
  id: string;
  caption: string | null;
  active: boolean;
  sortOrder: number;
  mimeType: string;
  width: number | null;
  height: number | null;
  /** Dev fixtures only: a file under /public. Uploaded photos are served by id. */
  staticPath?: string | null;
}

/** Shop inventory — tools, machines, materials. Not Zeffy billing. */
export type ItemCondition =
  | "NEW"
  | "GOOD"
  | "FAIR"
  | "NEEDS_REPAIR"
  | "BROKEN";

export type ItemStatus =
  | "ACTIVE"
  | "IN_REPAIR"
  | "OUT_ON_LOAN"
  | "MISSING"
  | "RETIRED";

export type ReviewStatus = "PENDING" | "APPROVED" | "REJECTED";

export type PhotoKind = "FRONT" | "SIDE" | "SERIAL" | "OTHER";

export type AcquisitionSource = "DONATED" | "PURCHASED" | "LOANED_IN" | "UNKNOWN";

export type ItemEventType =
  | "CREATED"
  | "UPDATED"
  | "APPROVED"
  | "REJECTED"
  | "CONDITION_CHANGED"
  | "STATUS_CHANGED"
  | "MOVED"
  | "PHOTO_ADDED"
  | "ISSUE_REPORTED"
  | "LABEL_PRINTED"
  | "RETIRED";

export type InventoryIssueType =
  | "BROKEN"
  | "NEEDS_REPAIR"
  | "MISSING_PART"
  | "OTHER";

export type InventoryRetireReason =
  | "sold"
  | "scrapped"
  | "donated"
  | "lost";

export type InventoryAction =
  | "viewApproved"
  | "viewPending"
  | "reportIssue"
  | "submit"
  | "addPhoto"
  | "approve"
  | "reject"
  | "edit"
  | "changeStatus"
  | "move"
  | "retire"
  | "importCsv"
  | "printLabels"
  | "manageAreas";

export interface InventoryArea {
  id: string;
  slug: string;
  name: string;
  sortOrder: number;
  active: boolean;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface AreaSteward {
  id: string;
  areaId: string;
  userId: string;
  createdAt: ISODateTime;
}

export interface InventoryItem {
  id: string;
  tagNumber: number;
  name: string;
  model?: string | null;
  manufacturer?: string | null;
  serialNumber?: string | null;
  noSerial: boolean;
  quantity: number;
  isMachine: boolean;
  areaId?: string | null;
  location?: string | null;
  condition: ItemCondition;
  status: ItemStatus;
  notes?: string | null;
  reviewStatus: ReviewStatus;
  reviewedById?: string | null;
  reviewedAt?: ISODateTime | null;
  rejectReason?: string | null;
  acquisitionSource?: AcquisitionSource | null;
  acquiredAt?: ISODateTime | null;
  donorName?: string | null;
  estimatedValue?: number | null;
  labelPrintedAt?: ISODateTime | null;
  retiredAt?: ISODateTime | null;
  retiredReason?: string | null;
  createdById: string;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  /**
   * Listed on the public Equipment page once approved. On unless staff or
   * the area's steward switch it off for something the shop does not
   * advertise.
   */
  showPublicly: boolean;
}

export interface ItemPhoto {
  id: string;
  itemId?: string | null;
  kind: PhotoKind;
  storageKey: string;
  thumbKey?: string | null;
  mimeType: string;
  width?: number | null;
  height?: number | null;
  uploadedById: string;
  createdAt: ISODateTime;
}

export interface ItemEvent {
  id: string;
  itemId: string;
  type: ItemEventType;
  actorId: string;
  changes?: Record<string, { from: unknown; to: unknown }> | null;
  note?: string | null;
  photoId?: string | null;
  createdAt: ISODateTime;
}

/** Aggregated fixture bundle loaded into MockDataProvider */
export interface MockFixtureBundle {
  users: User[];
  badges: Badge[];
  certifications: Certification[];
  userCertifications: UserCertification[];
  machines: Machine[];
  reservations: Reservation[];
  maintenanceBlocks: MaintenanceBlock[];
  toolChampionTerms: ToolChampionTerm[];
  usageSessions: UsageSession[];
  accessLogs: AccessLog[];
  classSessions: ClassSession[];
  bookings: Booking[];
  classInterestBoards: ClassInterestBoard[];
  classInterestSignups: ClassInterestSignup[];
  learningModules: LearningModule[];
  lessons: Lesson[];
  lessonVideos: LessonVideo[];
  questions: Question[];
  lessonProgress: LessonProgress[];
  videoWatches: VideoWatch[];
  quizAttempts: QuizAttempt[];
  volunteerRoles: VolunteerRole[];
  volunteerInterests: VolunteerInterest[];
  people: Person[];
  projects: Project[];
  /** Things on the Events calendar with no sign-up. See src/lib/calendar-notices.ts. */
  calendarNotices: CalendarNotice[];
  /** Featured cards on the home page. See src/lib/home-promotions.ts. */
  homePromotions: HomePromotion[];
  /** Photos of classes and calendar events. See src/lib/event-photos.ts. */
  eventPhotos: EventPhotoSet[];
  /** People members added to their own membership. See src/lib/household.ts. */
  householdPeople: HouseholdPerson[];
  /** What was paid on Zeffy toward them. */
  householdPayments: HouseholdPayment[];
  /** Members a parent has to sign for. See src/lib/parent-waiver.ts. */
  parentWaivers: ParentWaiverRow[];
  /** Every wording of the waiver somebody signed. See src/lib/waiver-signing.ts. */
  waiverTexts: WaiverText[];
  waiverSignings: WaiverSigning[];
  siteInfo: SiteInfo;
  /** Machine prices. See src/lib/rate-card.ts. */
  rateCard: RateCard;
  /** The week the shop is open. Edited under Admin → Settings. */
  openingHours: OpeningHours;
  /** The class discount code for members. Never sent to anyone else. See src/lib/member-class-code.ts. */
  memberClassCode: MemberClassCode;
  bounties: Bounty[];
  wishlistZones: WishlistZone[];
  wishlistItems: WishlistItem[];
  wishlistPurchaseReports: WishlistPurchaseReport[];
  /** The wishlist money goal and its Zeffy form. See src/lib/data/fundraising.ts. */
  wishlistFundraising: WishlistFundraising;
  /** Sign-ups and sizes from Zeffy. See src/lib/zeffy-class-numbers.ts. */
  zeffyClassNumbers: ZeffyClassNumbers;
  /** Banner photos read from Zeffy. See src/lib/zeffy-photos.ts. */
  zeffyPhotos: ZeffyPhotos;
  contentPages: ContentPage[];
  waiverSignatures: WaiverSignature[];
  policyAcknowledgements: PolicyAcknowledgement[];
  auditEvents: AuditEvent[];
  membershipProducts: MembershipProduct[];
  creditLedgerEntries: CreditLedgerEntry[];
  redemptionCodes: RedemptionCode[];
  inventoryAreas: InventoryArea[];
  areaStewards: AreaSteward[];
  inventoryItems: InventoryItem[];
  itemPhotos: ItemPhoto[];
  itemEvents: ItemEvent[];
  settings: OrgSettings;
  promoSlides: PromoSlide[];
  displayConfig: DisplayConfig;
  displayPhotos: DisplayPhoto[];
}
