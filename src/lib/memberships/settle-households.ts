import { prisma } from "@/lib/db";

/**
 * Brings everyone on a family list in line with what is paid and with the
 * member whose membership they are on. The hourly cron calls this after the
 * Zeffy payments are in. Returns how many people changed. Never throws.
 */
export async function settleHouseholds(): Promise<number> {
  try {
    // Most hours there is nothing to do, and opening a provider reads the whole database.
    const people = await prisma.siteRecord.count({ where: { collection: "householdPeople" } });
    if (people === 0) return 0;
    const { createPrismaDataProvider } = await import("@/lib/data/prisma-provider");
    const provider = await createPrismaDataProvider(null, { fresh: true });
    return await provider.settleHouseholds();
  } catch (err) {
    console.error("household settle", err);
    return 0;
  }
}
