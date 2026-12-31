import { randomBytes } from "node:crypto";
import { NextResponse, connection, type NextRequest } from "next/server";
import { emailSignInLink } from "@/lib/auth/sign-in-link";
import { siteRecordId } from "@/lib/data/persist-delta";
import { prisma } from "@/lib/db";
import type { HouseholdPerson } from "@/lib/household";
import {
  RATE_LIMIT_MESSAGE,
  allowRequest,
  emailLimitKey,
  rateLimitHeaders,
  userLimitKey,
} from "@/lib/rate-limit";
import { memberActorId } from "@/lib/workstation/server";

export const runtime = "nodejs";

function refuse(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

/**
 * The member's name as it may stand in an email to someone else. People type
 * their own names, so one that could carry a link or a message is left out.
 */
function plainName(name: string): string | null {
  const text = name.replace(/\s+/g, " ").trim();
  return /^[\p{L}\p{M}' ’-]{1,60}$/u.test(text) ? text : null;
}

/** A member emails someone on their own family list the link that signs them in. */
export async function POST(request: NextRequest) {
  await connection();
  const actorId = await memberActorId(request);
  if (!actorId) return refuse("Sign in required", 401);
  const body = (await request.json().catch(() => null)) as { personId?: unknown } | null;
  const personId = typeof body?.personId === "string" ? body.personId : "";
  if (!personId) return refuse("That person is not on your family list.", 404);

  const row = await prisma.siteRecord.findUnique({
    where: { id: siteRecordId("householdPeople", personId) },
  });
  let person: HouseholdPerson | null = null;
  try {
    person = row ? (JSON.parse(row.data) as HouseholdPerson) : null;
  } catch {
    person = null;
  }
  // Someone else's list gets the same answer as a row that is not there.
  if (!person || person.primaryUserId !== actorId || person.removedAt) {
    return refuse("That person is not on your family list.", 404);
  }
  const [actor, user] = await Promise.all([
    prisma.user.findUnique({
      where: { id: actorId },
      select: { displayName: true, status: true, deletedAt: true },
    }),
    prisma.user.findUnique({
      where: { id: person.userId },
      select: { id: true, email: true, role: true, status: true, deletedAt: true },
    }),
  ]);
  if (!actor || actor.deletedAt || actor.status !== "active") {
    return refuse("You need a running membership of your own to add family.", 403);
  }
  if (!user || user.deletedAt || user.status === "suspended" || user.role !== "member") {
    return refuse("We can't email this person. Ask staff to help.", 400);
  }
  if (
    !(await allowRequest("signInEmailIp", userLimitKey(actorId))) ||
    !(await allowRequest("signInEmailAddress", emailLimitKey(user.email)))
  ) {
    return NextResponse.json(
      { error: RATE_LIMIT_MESSAGE },
      { status: 429, headers: rateLimitHeaders("signInEmailAddress") },
    );
  }

  const from = plainName(actor.displayName) ?? "A member";
  try {
    const settings = await prisma.orgSettings.findFirst({ select: { contactEmail: true } });
    const { expires } = await emailSignInLink({
      to: user.email,
      next: "/dashboard",
      subject: "You're on a family membership at Discover Burien Makerspace",
      message:
        `Hi,\n\n${from} added you to their family membership at Discover Burien Makerspace.\n\n` +
        "Sign in to fill in your details and sign your own waiver. It takes a few minutes. " +
        "You can use the shop once that's done and the membership is paid.\n\n" +
        "If you don't know this person, you can ignore this email.",
      replyTo: settings?.contactEmail || undefined,
      origin:
        process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/$/, "") || request.nextUrl.origin,
    });
    await prisma.auditEvent.create({
      data: {
        id: `audit_${randomBytes(8).toString("hex")}`,
        action: "sign_in_link_emailed",
        actorId,
        subjectUserId: user.id,
        entityType: "User",
        entityId: user.id,
        metadata: JSON.stringify({ expires: expires.toISOString(), via: "family" }),
        occurredAt: new Date(),
      },
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    // The reason stays in the Worker log. It never holds the link.
    console.error(JSON.stringify({ route: "account/household/invite", error: String(err) }));
    return refuse("The email could not be sent. Try again in a few minutes.", 502);
  }
}
