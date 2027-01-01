import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { NextResponse, connection, type NextRequest } from "next/server";
import { siteRecordId } from "@/lib/data/persist-delta";
import { prisma } from "@/lib/db";
import type { ParentWaiverRow } from "@/lib/parent-waiver";
import {
  RATE_LIMIT_MESSAGE,
  allowRequest,
  clientIp,
  ipLimitKey,
  rateLimitHeaders,
} from "@/lib/rate-limit";
import {
  WAIVER_CHANGED,
  parentSignatureId,
  parentSignatureName,
  waiverText,
  type WaiverSigning,
} from "@/lib/waiver-signing";

export const runtime = "nodejs";

const NO_STORE = { "Cache-Control": "no-store" };
const DEAD_LINK =
  "This link doesn't work any more. Ask your teenager to send you a new one, or sign at the makerspace.";

function refuse(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers: NO_STORE });
}

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

/** The member this link was made for, or null when it is wrong, old or replaced. */
async function openLink(memberId: string, token: string, now: Date) {
  if (!memberId || !/^[0-9a-f]{64}$/.test(token)) return null;
  const record = await prisma.siteRecord.findUnique({
    where: { id: siteRecordId("parentWaivers", memberId) },
  });
  if (!record) return null;
  let row: ParentWaiverRow;
  try {
    row = JSON.parse(record.data) as ParentWaiverRow;
  } catch {
    return null;
  }
  if (row.clearedAt || !row.ask || new Date(row.ask.expiresAt) <= now) return null;
  const given = createHash("sha256").update(token).digest();
  const kept = Buffer.from(row.ask.tokenHash, "hex");
  if (given.length !== kept.length || !timingSafeEqual(given, kept)) return null;
  const user = await prisma.user.findUnique({
    where: { id: memberId },
    select: { firstName: true, lastName: true, deletedAt: true },
  });
  if (!user || user.deletedAt) return null;
  return { ask: row.ask, minorName: `${user.firstName} ${user.lastName}`.trim() };
}

async function currentWaiver() {
  const settings = await prisma.orgSettings.findFirst({ select: { currentWaiverVersion: true } });
  if (!settings) return null;
  const page = await prisma.contentPage.findFirst({
    where: {
      category: "waiver",
      version: settings.currentWaiverVersion,
      published: true,
      deletedAt: null,
    },
    select: { version: true, title: true, html: true },
  });
  return page;
}

/** Add a row that is never changed afterwards. One that is already there stays. */
async function keepRecord(collection: string, row: { id: string }) {
  const id = siteRecordId(collection, row.id);
  if (await prisma.siteRecord.findUnique({ where: { id }, select: { id: true } })) return;
  await prisma.siteRecord.create({ data: { id, collection, data: JSON.stringify(row) } });
}

/**
 * The parent's side of the waiver. The link from the email is all they need:
 * no account. Without `sign` this answers what to show; with it, it signs.
 */
export async function POST(request: NextRequest) {
  await connection();
  const body = (await request.json().catch(() => null)) as {
    memberId?: unknown;
    token?: unknown;
    sign?: {
      name?: unknown;
      phone?: unknown;
      agreed?: unknown;
      guardian?: unknown;
      version?: unknown;
    };
  } | null;
  const memberId = typeof body?.memberId === "string" ? body.memberId.slice(0, 100) : "";
  const token = typeof body?.token === "string" ? body.token.slice(0, 200) : "";
  const now = new Date();
  try {
    const link = await openLink(memberId, token, now);
    if (!link) return refuse(DEAD_LINK, 404);
    const waiver = await currentWaiver();
    if (!waiver) return refuse("The form can't be shown right now. Try again later.", 503);

    const id = parentSignatureId(memberId, waiver.version);
    const signed = await prisma.waiverSignature.findFirst({
      where: { userId: memberId, version: waiver.version },
      orderBy: { signedAt: "asc" },
      select: { fullNameTyped: true, signedAt: true },
    });
    const answer = (signature: { fullNameTyped: string; signedAt: Date } | null) =>
      NextResponse.json(
        {
          minorName: link.minorName,
          waiver,
          signed: signature
            ? { name: signature.fullNameTyped, at: signature.signedAt.toISOString() }
            : null,
        },
        { headers: NO_STORE },
      );
    const sign = body?.sign;
    if (signed || !sign) return answer(signed);

    const ip = clientIp(request);
    if (!(await allowRequest("publicWriteAnonymous", ipLimitKey(ip)))) {
      return NextResponse.json(
        { error: RATE_LIMIT_MESSAGE },
        { status: 429, headers: rateLimitHeaders("publicWriteAnonymous") },
      );
    }
    if (sign.version !== waiver.version) return refuse(WAIVER_CHANGED, 409);
    if (sign.guardian !== true) {
      return refuse(`Check the box to confirm you're ${link.minorName}'s parent or legal guardian.`, 400);
    }
    if (sign.agreed !== true) return refuse("Check the box to confirm you agree.", 400);
    const name = text(sign.name, 200);
    if (name.length < 3) return refuse("Type your full legal name as your signature.", 400);
    const phone = text(sign.phone, 40);
    if (phone.replace(/\D/g, "").length < 7) return refuse("Enter your phone number.", 400);

    // The signature goes in last: it is what opens the shop, so there is
    // never one without a record of the text and of who signed.
    const kept = await waiverText(waiver, now.toISOString());
    const signing: WaiverSigning = {
      id,
      textId: kept.id,
      signer: "parent_online",
      minorName: link.minorName,
      guardianName: name,
      guardianPhone: phone,
      guardianEmail: link.ask.email,
    };
    await keepRecord("waiverTexts", kept);
    await keepRecord("waiverSignings", signing);
    const signature = {
      id,
      userId: memberId,
      version: waiver.version,
      signedAt: now,
      fullNameTyped: parentSignatureName(name, "online"),
      ip: ip.slice(0, 64),
      userAgent: (request.headers.get("user-agent") ?? "").slice(0, 512),
    };
    await prisma.waiverSignature.create({ data: signature });
    await prisma.auditEvent.create({
      data: {
        id: `audit_${randomBytes(8).toString("hex")}`,
        action: "parent_waiver_signed",
        actorId: null,
        subjectUserId: memberId,
        entityType: "WaiverSignature",
        entityId: id,
        metadata: JSON.stringify({ version: waiver.version }),
        occurredAt: now,
      },
    });
    return answer(signature);
  } catch (err) {
    console.error(JSON.stringify({ route: "parent-waiver", error: String(err) }));
    return refuse("Something went wrong. Please try again.", 500);
  }
}
