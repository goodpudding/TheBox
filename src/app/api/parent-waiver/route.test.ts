import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { resetRateLimitStore } from "@/lib/rate-limit";

type Row = Record<string, unknown>;
type Where = { where: { id: string } };
const db = vi.hoisted(() => ({
  users: new Map<string, Record<string, unknown>>(),
  records: new Map<string, string>(),
  signatures: [] as Record<string, unknown>[],
  audit: [] as Record<string, unknown>[],
  version: "2027.1",
}));
const memberActorId = vi.fn<() => Promise<string | null>>();
const sendMail = vi.fn();

vi.mock("next/server", async () => {
  const actual = await vi.importActual<typeof import("next/server")>("next/server");
  return { ...actual, connection: async () => {} };
});
vi.mock("@/lib/workstation/server", () => ({ memberActorId: () => memberActorId() }));
vi.mock("@/lib/auth/email-provider", () => ({ sendMail: (mail: unknown) => sendMail(mail) }));
vi.mock("@opennextjs/cloudflare", () => ({
  getCloudflareContext: () => {
    throw new Error("no Cloudflare context");
  },
}));
vi.mock("@/lib/db", () => ({
  prisma: {
    user: { findUnique: async ({ where }: Where) => db.users.get(where.id) ?? null },
    siteRecord: {
      findUnique: async ({ where }: Where) =>
        db.records.has(where.id) ? { id: where.id, data: db.records.get(where.id) } : null,
      update: async ({ where, data }: Where & { data: { data: string } }) =>
        db.records.set(where.id, data.data),
      create: async ({ data }: { data: { id: string; data: string } }) =>
        db.records.set(data.id, data.data),
    },
    orgSettings: {
      findFirst: async () => ({ contactEmail: "shop@example.com", currentWaiverVersion: db.version }),
    },
    contentPage: {
      findFirst: async ({ where }: { where: { version: string } }) => ({
        version: where.version,
        title: "Release Form",
        html: "<p>The text.</p>",
      }),
    },
    waiverSignature: {
      findFirst: async ({ where }: { where: Row }) =>
        db.signatures.find((s) => s.userId === where.userId && s.version === where.version) ?? null,
      create: async ({ data }: { data: Row }) => {
        if (db.signatures.some((s) => s.id === data.id)) throw new Error("Unique constraint");
        db.signatures.push(data);
      },
    },
    auditEvent: { create: async ({ data }: { data: Row }) => db.audit.push(data) },
  },
}));

const post = (url: string, body: unknown) =>
  new NextRequest(url, { method: "POST", body: JSON.stringify(body) });

async function ask(email: unknown = "robin@example.com") {
  const { POST } = await import("../account/parent-waiver/route");
  const res = await POST(post("https://shop.example/api/account/parent-waiver", { email }));
  return { status: res.status, body: (await res.json()) as { error?: string } };
}

/** The link in the last email, read the way the parent's page reads it. */
function link(): { memberId: string; token: string } {
  const mail = sendMail.mock.calls.at(-1)![0] as { text: string };
  const url = new URL(mail.text.match(/https:\/\/\S+/)![0]);
  expect(url.origin + url.pathname).toBe("https://shop.example/parent-waiver");
  return { memberId: url.searchParams.get("m")!, token: url.searchParams.get("token")! };
}

async function open(at: { memberId: string; token: string }, sign?: Row) {
  const { POST } = await import("./route");
  const res = await POST(post("https://shop.example/api/parent-waiver", { ...at, sign }));
  return {
    status: res.status,
    body: (await res.json()) as {
      error?: string;
      minorName?: string;
      signed?: { name: string } | null;
    },
  };
}

const signing = {
  name: "Robin Lee",
  phone: "206-555-0100",
  guardian: true,
  agreed: true,
  version: "2027.1",
};
const row = (): Row => JSON.parse(db.records.get("parentWaivers:u-teen")!) as Row;

beforeEach(() => {
  vi.useRealTimers();
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://shop.example");
  resetRateLimitStore();
  db.users.clear();
  db.records.clear();
  db.signatures.length = 0;
  db.audit.length = 0;
  db.version = "2027.1";
  db.users.set("u-teen", {
    id: "u-teen",
    email: "teen@example.com",
    firstName: "Teen",
    lastName: "Lee",
    status: "active",
    deletedAt: null,
  });
  db.records.set(
    "parentWaivers:u-teen",
    JSON.stringify({ id: "u-teen", saidAt: "2027-01-01T00:00:00.000Z", clearedAt: null }),
  );
  memberActorId.mockReset().mockResolvedValue("u-teen");
  sendMail.mockReset().mockResolvedValue(undefined);
});

describe("a parent signs from the emailed link", () => {
  it("records the signature, the text and who signed", async () => {
    expect((await ask()).status).toBe(200);
    const mail = sendMail.mock.calls[0]![0] as { to: string; subject: string };
    expect(mail.to).toBe("robin@example.com");
    expect(mail.subject).toBe("Please sign the release form for Teen Lee");
    expect(await open(link())).toMatchObject({
      status: 200,
      body: { minorName: "Teen Lee", signed: null },
    });
    expect(db.signatures).toHaveLength(0);

    expect(await open(link(), signing)).toMatchObject({
      status: 200,
      body: { signed: { name: "Robin Lee (parent, online)" } },
    });
    expect(db.signatures).toMatchObject([
      { id: "ws-parent-u-teen-2027.1", userId: "u-teen", version: "2027.1" },
    ]);
    const kept = JSON.parse(db.records.get("waiverSignings:ws-parent-u-teen-2027.1")!) as Row;
    expect(kept).toMatchObject({
      signer: "parent_online",
      minorName: "Teen Lee",
      guardianName: "Robin Lee",
      guardianPhone: "206-555-0100",
      guardianEmail: "robin@example.com",
    });
    const text = JSON.parse(db.records.get(`waiverTexts:${String(kept.textId)}`)!) as Row;
    expect(text).toMatchObject({ version: "2027.1", html: "<p>The text.</p>" });
    expect(db.audit.map((a) => a.action)).toEqual(["parent_waiver_emailed", "parent_waiver_signed"]);

    // Pressed twice, or opened again later: still the one signature.
    expect((await open(link(), { ...signing, name: "Someone Else" })).body.signed).toMatchObject({
      name: "Robin Lee (parent, online)",
    });
    expect(db.signatures).toHaveLength(1);
  });

  it("never shows the member the link, and keeps only a hash of it", async () => {
    const answer = await ask();
    expect(answer.body).toEqual({ ok: true });
    expect(db.records.get("parentWaivers:u-teen")).not.toContain(link().token);
    expect(JSON.stringify(db.audit)).not.toContain(link().token);
  });

  it.each([
    [{ guardian: false }, "parent or legal guardian"],
    [{ agreed: "yes" }, "confirm you agree"],
    [{ name: " " }, "full legal name"],
    [{ phone: "none" }, "phone number"],
    [{ version: "2026.2" }, "changed while you were reading"],
  ])("does not sign with %j", async (over, message) => {
    await ask();
    const answer = await open(link(), { ...signing, ...over });
    expect(answer.status).toBeGreaterThanOrEqual(400);
    expect(answer.body.error).toContain(message);
    expect(db.signatures).toHaveLength(0);
  });

  it("turns away a wrong, replaced, expired or cleared link with one answer", async () => {
    await ask();
    const first = link();
    const refused = { status: 404 };
    expect(await open({ ...first, token: "0".repeat(64) }, signing)).toMatchObject(refused);
    expect(await open({ ...first, memberId: "u-other" }, signing)).toMatchObject(refused);
    await ask("other@example.com");
    expect(await open(first, signing)).toMatchObject(refused);
    const second = link();
    const kept = row();
    db.records.set("parentWaivers:u-teen", JSON.stringify({ ...kept, clearedAt: "2027-01-02" }));
    expect(await open(second, signing)).toMatchObject(refused);
    const ask2 = { ...(kept.ask as Row), expiresAt: "2020-01-01T00:00:00.000Z" };
    db.records.set("parentWaivers:u-teen", JSON.stringify({ ...kept, ask: ask2 }));
    expect(await open(second, signing)).toMatchObject(refused);
    expect(db.signatures).toHaveLength(0);
  });
});

describe("asking a parent", () => {
  it("needs a signed-in member who said they are under 18", async () => {
    memberActorId.mockResolvedValue(null);
    expect((await ask()).status).toBe(401);
    memberActorId.mockResolvedValue("u-teen");
    db.records.clear();
    expect((await ask()).status).toBe(409);
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("does not send to the member's own mailbox, or to more than one address", async () => {
    expect((await ask("Teen+mum@example.com")).body.error).toContain("your own account");
    for (const bad of ["a@example.com,b@example.com", "Mum <a@example.com>", "nope", 5]) {
      expect((await ask(bad)).status).toBe(400);
    }
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("keeps the earlier link working when a new email could not be sent", async () => {
    await ask();
    const first = link();
    vi.spyOn(console, "error").mockImplementation(() => {});
    sendMail.mockRejectedValueOnce(new Error("down"));
    expect((await ask("other@example.com")).status).toBe(502);
    expect((await open(first)).status).toBe(200);
  });

  it("stops after a few emails", async () => {
    db.records.set(
      "parentWaivers:u-teen",
      JSON.stringify({
        ...row(),
        ask: { email: "a@example.com", sent: 6, expiresAt: "2099-01-01T00:00:00.000Z" },
      }),
    );
    expect((await ask()).body.error).toContain("sign at the makerspace");
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("leaves a name that could carry a link out of the email", async () => {
    db.users.get("u-teen")!.lastName = "http://evil.example";
    await ask();
    const mail = sendMail.mock.calls[0]![0] as { subject: string; text: string };
    expect(mail.subject).toBe("Please sign the release form for your teenager");
    expect(mail.text).not.toContain("evil");
  });
});
