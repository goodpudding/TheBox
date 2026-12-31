import { createHash, randomBytes } from "node:crypto";
import { NextResponse, connection, type NextRequest } from "next/server";
import { sendMail } from "@/lib/auth/email-provider";
import { buttonEmail, shopDay } from "@/lib/auth/sign-in-link";
import { siteRecordId } from "@/lib/data/persist-delta";
import { prisma } from "@/lib/db";
import {
  PARENT_LINK_DAYS,
  PARENT_LINKS_MAX,
  parentWaiverPath,
  type ParentWaiverRow,
} from "@/lib/parent-waiver";
import { plainName } from "@/lib/plain-name";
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

/** One plain address: no list, no name part, nothing a mail header could split on. */
function oneEmail(value: unknown): string | null {
  const email = typeof value === "string" ? value.trim() : "";
  return email.length <= 254 && /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(email)
    ? email
    : null;
}

/**
 * A member under 18 has the waiver emailed to a parent. The link is in the
 * email and nowhere else: the member never sees it, so signing with it takes
 * the parent's mailbox.
 */
export async function POST(request: NextRequest) {
  await connection();
  const actorId = await memberActorId(request);
  if (!actorId) return refuse("Sign in required", 401);
  const body = (await request.json().catch(() => null)) as { email?: unknown } | null;
  const email = oneEmail(body?.email);
  if (!email) return refuse("Enter your parent's email address.", 400);

  const recordId = siteRecordId("parentWaivers", actorId);
  const [user, record] = await Promise.all([
    prisma.user.findUnique({
      where: { id: actorId },
      select: { email: true, firstName: true, lastName: true, status: true, deletedAt: true },
    }),
    prisma.siteRecord.findUnique({ where: { id: recordId } }),
  ]);
  if (!user || user.deletedAt || user.status === "suspended") {
    return refuse("We can't send this from your account. Ask us at the makerspace.", 403);
  }
  let row: ParentWaiverRow | null = null;
  try {
    row = record ? (JSON.parse(record.data) as ParentWaiverRow) : null;
  } catch {
    row = null;
  }
  if (!record || !row || row.clearedAt) {
    return refuse("Tell us you're under 18 first, then send the form to your parent.", 409);
  }
  if (emailLimitKey(email) === emailLimitKey(user.email)) {
    return refuse(
      "That's the email on your own account. Use your parent's own email, or have them sign on paper at the makerspace.",
      400,
    );
  }
  // Links that have run out no longer count.
  const sent = row.ask && new Date(row.ask.expiresAt) > new Date() ? row.ask.sent : 0;
  if (sent >= PARENT_LINKS_MAX) {
    return refuse("We've sent this a few times now. Your parent can sign at the makerspace.", 429);
  }
  if (
    !(await allowRequest("signInEmailIp", userLimitKey(actorId))) ||
    !(await allowRequest("signInEmailAddress", emailLimitKey(email)))
  ) {
    return NextResponse.json(
      { error: RATE_LIMIT_MESSAGE },
      { status: 429, headers: rateLimitHeaders("signInEmailAddress") },
    );
  }

  const token = randomBytes(32).toString("hex");
  const now = new Date();
  const expires = new Date(now.getTime() + PARENT_LINK_DAYS * 24 * 60 * 60 * 1000);
  const next: ParentWaiverRow = {
    ...row,
    ask: {
      email,
      tokenHash: createHash("sha256").update(token).digest("hex"),
      sentAt: now.toISOString(),
      expiresAt: expires.toISOString(),
      sent: sent + 1,
    },
  };
  const teen = plainName(`${user.firstName} ${user.lastName}`);
  try {
    const settings = await prisma.orgSettings.findFirst({ select: { contactEmail: true } });
    const origin =
      process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/$/, "") || request.nextUrl.origin;
    await prisma.siteRecord.update({
      where: { id: recordId },
      data: { data: JSON.stringify(next) },
    });
    try {
      await sendMail({
        to: email,
        replyTo: settings?.contactEmail || undefined,
        subject: `Please sign the release form for ${teen ?? "your teenager"}`,
        ...buttonEmail({
          message:
            `Hi,\n\n${teen ?? "A teenager"} signed up at Discover Burien Makerspace, told us they are under 18, and gave us this address for a parent or guardian.\n\n` +
            "Before they can use the shop, a parent or legal guardian has to read and sign our release form. We also ask for your name and phone number.\n\n" +
            "If you'd rather sign on paper, come to the makerspace with them during open hours.\n\n" +
            "If you don't know them, you can ignore this email.",
          url: `${origin}${parentWaiverPath(actorId, token)}`,
          button: "Read and sign",
          note: `This link is only for you. It works until ${shopDay(expires)}.`,
        }),
      });
    } catch (err) {
      // Nobody has the new link, so the one before it goes on working.
      await prisma.siteRecord.update({ where: { id: recordId }, data: { data: record.data } });
      throw err;
    }
    await prisma.auditEvent.create({
      data: {
        id: `audit_${randomBytes(8).toString("hex")}`,
        action: "parent_waiver_emailed",
        actorId,
        subjectUserId: actorId,
        entityType: "User",
        entityId: actorId,
        metadata: JSON.stringify({ expires: expires.toISOString() }),
        occurredAt: now,
      },
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    // The reason stays in the Worker log. It never holds the link.
    console.error(JSON.stringify({ route: "account/parent-waiver", error: String(err) }));
    return refuse("The email could not be sent. Try again in a few minutes.", 502);
  }
}
