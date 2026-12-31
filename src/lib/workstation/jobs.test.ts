import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_RATE_CARD, RATE_CARD_RECORD_ID } from "@/lib/rate-card";
import { siteRecordId } from "@/lib/data/persist-delta";

type Row = Record<string, unknown>;

const machines = new Map<string, Row>();
const users = new Map<string, Row>();
/** The stored rate card row, or null when staff have never saved one. */
let storedCard: string | null = null;
const jobs: Row[] = [];
const ledger: Row[] = [];
/** Rows of the family lists. */
const family: Row[] = [];
const cardReads = vi.fn();

vi.mock("@/lib/db", () => ({
  prisma: {
    machine: { findUnique: async ({ where }: { where: { id: string } }) => machines.get(where.id) ?? null },
    user: {
      findUniqueOrThrow: async ({ where }: { where: { id: string } }) => {
        const row = users.get(where.id);
        if (!row) throw new Error("No user");
        return row;
      },
      findUnique: async ({ where }: { where: { id: string } }) => users.get(where.id) ?? null,
    },
    siteRecord: {
      findMany: async () => family.map((row) => ({ data: JSON.stringify(row) })),
      findUnique: async (args: { where: { id: string } }) => {
        cardReads(args.where.id);
        return storedCard === null ? null : { id: args.where.id, data: storedCard };
      },
    },
    equipmentJob: {
      findUnique: async ({ where }: { where: { id: string } }) => {
        const job = jobs.find((j) => j.id === where.id);
        return job
          ? {
              ...job,
              machine: machines.get(String(job.machineId)),
              creditLedgerEntries: ledger.filter((e) => e.equipmentJobId === job.id),
            }
          : null;
      },
      update: async ({ where, data }: { where: { id: string }; data: Row }) =>
        Object.assign(jobs.find((j) => j.id === where.id)!, data),
      create: async ({ data }: { data: Row }) => {
        jobs.push(data);
        return data;
      },
    },
    creditLedgerEntry: {
      findMany: async ({ where }: { where: { userId: string } }) =>
        ledger.filter((e) => e.userId === where.userId),
      create: async ({ data }: { data: Row }) => {
        ledger.push(data);
        return data;
      },
    },
  },
}));

const NOW = new Date("2026-10-15T18:00:00Z");

function machine(id: string, name: string, area: string): Row {
  return {
    id,
    name,
    area,
    requiredCertificationIds: "[]",
    readerKey: `reader-${id}`,
    active: true,
    reservationRecommended: false,
    reservationRequired: false,
    attendedOperationRequired: false,
    locationLabel: "",
    gettingStartedVideoUrl: null,
    maxReservationHours: null,
    sortOrder: 1,
    // A stale copy of an old rate. Billing must not read it.
    hourlyRateCents: 9999,
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
  };
}

function user(id: string, tier: string | null, status = "active"): Row {
  return {
    id,
    email: `${id}@example.com`,
    firstName: "Test",
    lastName: "Member",
    displayName: "Test Member",
    role: "member",
    status,
    tier,
    shopAccess: true,
    isTeacher: false,
    profileComplete: true,
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
  };
}

async function send(input: {
  userId: string;
  machineId: string;
  runtimeSeconds?: number;
  filamentGrams?: number;
  prints?: number;
}) {
  const { recordEquipmentJob } = await import("./jobs");
  return recordEquipmentJob(input);
}

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  machines.clear();
  users.clear();
  jobs.length = 0;
  ledger.length = 0;
  family.length = 0;
  cardReads.mockReset();
  storedCard = null;
  machines.set("m-laser", machine("m-laser", "Glowforge Laser", "laser"));
  machines.set("m-printer", machine("m-printer", "Bambu A1", "3d_printing"));
  users.set("u-member", user("u-member", "maker"));
  users.set("u-day", user("u-day", "day"));
});

describe("recordEquipmentJob", () => {
  it("keeps the card under the id the site records use", () => {
    expect(RATE_CARD_RECORD_ID).toBe(siteRecordId("rateCard", "default"));
  });

  it("charges today's prices when no card has been saved", async () => {
    const job = await send({ userId: "u-member", machineId: "m-laser", runtimeSeconds: 3600 });
    expect(job.billedCents).toBe(1500);
    expect(ledger).toHaveLength(1);
    expect(ledger[0]).toMatchObject({ userId: "u-member", kind: "machine", amountCents: -1500 });
  });

  it("charges from the saved card, for members and non-members", async () => {
    storedCard = JSON.stringify({
      ...DEFAULT_RATE_CARD,
      laserMemberHourlyCents: 1800,
      laserNonmemberHourlyCents: 3000,
    });
    const memberJob = await send({ userId: "u-member", machineId: "m-laser", runtimeSeconds: 3600 });
    const guestJob = await send({ userId: "u-day", machineId: "m-laser", runtimeSeconds: 1800 });
    expect(memberJob.billedCents).toBe(1800);
    expect(guestJob.billedCents).toBe(1500);
    expect(ledger.map((l) => l.amountCents)).toEqual([-1800, -1500]);
    expect(jobs.map((j) => j.billedCents)).toEqual([1800, 1500]);
  });

  it("reads the card once for a job", async () => {
    await send({ userId: "u-member", machineId: "m-laser", runtimeSeconds: 3600 });
    expect(cardReads.mock.calls).toEqual([[RATE_CARD_RECORD_ID]]);
  });

  it("prices filament from the saved cost and markup", async () => {
    storedCard = JSON.stringify({ filamentCentsPerKg: 2000, filamentMarkup: 1.5 });
    const job = await send({ userId: "u-member", machineId: "m-printer", filamentGrams: 100 });
    expect(job.billedCents).toBe(300);
  });

  it("falls back field by field when the saved card is damaged", async () => {
    storedCard = JSON.stringify({ laserMemberHourlyCents: -50, laserMinimumCents: 700 });
    const long = await send({ userId: "u-member", machineId: "m-laser", runtimeSeconds: 3600 });
    const short = await send({ userId: "u-member", machineId: "m-laser", runtimeSeconds: 60 });
    // The bad hourly rate is ignored; the good minimum is kept.
    expect(long.billedCents).toBe(1500);
    expect(short.billedCents).toBe(700);
  });

  it("uses today's prices, and says so in the log, when the saved card cannot be read at all", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    storedCard = "{not json";
    const job = await send({ userId: "u-member", machineId: "m-laser", runtimeSeconds: 3600 });
    expect(job.billedCents).toBe(1500);
    expect(logged).toHaveBeenCalled();
    logged.mockRestore();
  });

  it("takes no price from the caller", async () => {
    const { recordEquipmentJob } = await import("./jobs");
    const job = await recordEquipmentJob({
      userId: "u-member",
      machineId: "m-printer",
      filamentGrams: 100,
      // Not part of the input any more. A stray field must change nothing.
      ...({ filamentCentsPerKg: 1, billedCents: 0, rates: { filamentCentsPerKg: 1 } } as object),
    });
    expect(job.billedCents).toBe(156);
  });
});

describe("a family sharing Maker+ credit", () => {
  const LASER_HOUR = { machineId: "m-laser", runtimeSeconds: 3600 };
  beforeEach(() => {
    machines.set("m-laser", machine("m-laser", "Laser cutter", "laser"));
    users.set("first", user("first", "maker_pro"));
    users.set("ana", { ...user("ana", "household_addon"), displayName: "Ana Chen" });
    family.push({
      id: "first.ana",
      userId: "ana",
      primaryUserId: "first",
      removedAt: null,
      activeUntil: "2026-11-30T00:00:00Z",
    });
    ledger.push({ userId: "first", kind: "membership_grant", amountCents: 5000 });
  });
  const balance = (id: string) =>
    ledger.filter((e) => e.userId === id).reduce((sum, e) => sum + Number(e.amountCents), 0);

  it("charges the shared balance, names who used it, and refunds it there", async () => {
    const { walletBalanceCents } = await import("./server");
    expect(await walletBalanceCents("ana")).toBe(5000);
    const job = await send({ userId: "ana", ...LASER_HOUR });
    expect(job.billedCents).toBeGreaterThan(0);
    expect(balance("first")).toBe(5000 - job.billedCents!);
    expect(balance("ana")).toBe(0);
    expect(ledger.at(-1)).toMatchObject({ userId: "first", actorId: "ana" });
    expect(String(ledger.at(-1)!.note)).toContain("Ana Chen");
    family[0]!.removedAt = "2026-10-15T18:30:00Z";
    const { refundEquipmentJob } = await import("./jobs");
    await refundEquipmentJob({ jobId: job.id, actorId: "staff" });
    expect(balance("first")).toBe(5000);
    expect(balance("ana")).toBe(0);
  });

  it("charges the person once the shared credit does not cover it, or they are off the list", async () => {
    ledger[0]!.amountCents = 1;
    const job = await send({ userId: "ana", ...LASER_HOUR });
    expect(balance("first")).toBe(1);
    expect(balance("ana")).toBe(-job.billedCents!);
    ledger[0]!.amountCents = 5000;
    family[0]!.removedAt = "2026-10-15T18:30:00Z";
    await send({ userId: "ana", ...LASER_HOUR });
    expect(balance("first")).toBe(5000);
  });
});
