import { randomBytes } from "node:crypto";
import { NextResponse, connection, type NextRequest } from "next/server";
import { emailSignInLink } from "@/lib/auth/sign-in-link";
import { isStaffRole } from "@/lib/data/access";
import { prisma } from "@/lib/db";
import {
  RATE_LIMIT_MESSAGE,
  allowRequest,
  emailLimitKey,
  rateLimitHeaders,
} from "@/lib/rate-limit";
import { normalizeSignInEmail } from "@/lib/sign-in-email";
import { SIGN_IN_LINK_MESSAGE_MAX, SIGN_IN_LINK_SUBJECT_MAX } from "@/lib/sign-in-link";
import { memberActorId } from "@/lib/workstation/server";

export const runtime = "nodejs";

function refuse(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

function isPlainEmail(email: string): boolean {
  try {
    return normalizeSignInEmail(email) === email;
  } catch {
    return false;
  }
}

/**
 * An admin emails someone a link that signs them in. The answer says when it
 * stops working and never holds the link itself: whoever has it is signed in
 * as that person, so only their mailbox gets it.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  await connection();
  const actorId = await memberActorId(request);
  const actor = actorId
    ? await prisma.user.findUnique({ where: { id: actorId }, select: { id: true, role: true } })
    : null;
  if (!actor) return refuse("Sign in required", 401);
  if (actor.role !== "admin") return refuse("Only an admin can email a sign-in link.", 403);

  const body = (await request.json().catch(() => null)) as {
    subject?: unknown;
    message?: unknown;
  } | null;
  const subject =
    typeof body?.subject === "string" ? body.subject.replace(/\s+/g, " ").trim() : "";
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  if (!subject || subject.length > SIGN_IN_LINK_SUBJECT_MAX) {
    return refuse(`Write a subject of up to ${SIGN_IN_LINK_SUBJECT_MAX} characters.`, 400);
  }
  if (!message || message.length > SIGN_IN_LINK_MESSAGE_MAX) {
    return refuse(`Write a message of up to ${SIGN_IN_LINK_MESSAGE_MAX} characters.`, 400);
  }

  const { id } = await context.params;
  const person = await prisma.user.findUnique({
    where: { id },
    select: { id: true, email: true, role: true, status: true, deletedAt: true },
  });
  if (!person || person.deletedAt) return refuse("Member not found", 404);
  if (person.status !== "active") {
    return refuse("Set their status to active first, then send the link.", 400);
  }
  // Auth.js looks the account up by this exact form of the address.
  if (!isPlainEmail(person.email)) {
    return refuse("The email on this account cannot be used to sign in.", 400);
  }
  // The same count as the links people ask for themselves.
  if (!(await allowRequest("signInEmailAddress", emailLimitKey(person.email)))) {
    return NextResponse.json(
      { error: RATE_LIMIT_MESSAGE },
      { status: 429, headers: rateLimitHeaders("signInEmailAddress") },
    );
  }

  try {
    const settings = await prisma.orgSettings.findFirst({ select: { contactEmail: true } });
    const { expires } = await emailSignInLink({
      to: person.email,
      next: isStaffRole(person) ? "/admin/members" : "/",
      subject,
      message,
      replyTo: settings?.contactEmail || undefined,
      origin:
        process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/$/, "") || request.nextUrl.origin,
    });
    await prisma.auditEvent.create({
      data: {
        id: `audit_${randomBytes(8).toString("hex")}`,
        action: "sign_in_link_emailed",
        actorId: actor.id,
        subjectUserId: person.id,
        entityType: "User",
        entityId: person.id,
        metadata: JSON.stringify({ expires: expires.toISOString() }),
        occurredAt: new Date(),
      },
    });
    return NextResponse.json({ ok: true, expires: expires.toISOString() });
  } catch (err) {
    // The reason stays in the Worker log. It never holds the link.
    console.error(JSON.stringify({ route: "admin/sign-in-link", error: String(err) }));
    return refuse("The email could not be sent. Try again in a few minutes.", 502);
  }
}
