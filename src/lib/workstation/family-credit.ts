import { prisma } from "@/lib/db";
import { sharedCreditOwner, type HouseholdPerson } from "@/lib/household";
import type { User } from "@/lib/data/types";

async function balanceOf(userId: string): Promise<number> {
  const entries = await prisma.creditLedgerEntry.findMany({
    where: { userId, deletedAt: null },
    select: { amountCents: true },
  });
  return entries.reduce((sum, e) => sum + e.amountCents, 0);
}

/**
 * What someone can spend at a desk: their own balance, and the Maker+ credit
 * of the family they are on when there is one. The same rule as
 * `getCreditWallet`, for the desks, which read the database directly.
 */
export async function creditFor(userId: string): Promise<{
  ownCents: number;
  shared: { ownerId: string; balanceCents: number } | null;
}> {
  const ownCents = await balanceOf(userId);
  const rows = await prisma.siteRecord.findMany({ where: { collection: "householdPeople" } });
  let person: HouseholdPerson | null = null;
  for (const row of rows) {
    try {
      const read = JSON.parse(row.data) as HouseholdPerson;
      if (read.userId === userId && !read.removedAt) person = read;
    } catch {
      // A damaged row shares nothing.
    }
  }
  if (!person) return { ownCents, shared: null };
  const first = await prisma.user.findUnique({
    where: { id: person.primaryUserId },
    select: { tier: true, status: true, deletedAt: true },
  });
  const ownerId = sharedCreditOwner(
    person,
    first && {
      tier: first.tier as User["tier"],
      status: first.status as User["status"],
      deletedAt: first.deletedAt?.toISOString() ?? null,
    },
    Date.now(),
  );
  return {
    ownCents,
    shared: ownerId ? { ownerId, balanceCents: await balanceOf(ownerId) } : null,
  };
}
