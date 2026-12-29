import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { resetRateLimitStore } from "@/lib/rate-limit";
import { signInLinkCallback, signInLinkEmailDraft } from "@/lib/sign-in-link";

/**
 * The link goes through the real Auth.js, so this fails if Auth.js ever
 * changes how it stores or checks a sign-in token. Only the database, the
 * mail service and who is signed in are stand-ins.
 */

type TokenRow = { identifier: string; token: string; expires: Date };
type Row = Record<string, unknown> & { id: string; email: string; role: string; status: string };

const db = vi.hoisted(() => ({
  tokens: new Map<string, TokenRow>(),
  users: [] as Row[],
  sessions: [] as Record<string, unknown>[],
  audit: [] as Record<string, unknown>[],
}));
const memberActorId = vi.fn<() => Promise<string | null>>();

vi.mock("next/server", async () => {
  const actual = await vi.importActual<typeof import("next/server")>("next/server");
  return { ...actual, connection: async () => {} };
});
vi.mock("@/lib/workstation/server", () => ({ memberActorId: () => memberActorId() }));
vi.mock("@opennextjs/cloudflare", () => ({
  getCloudflareContext: () => {
    throw new Error("no Cloudflare context");
  },
}));
vi.mock("@/lib/db", () => ({
  prisma: {
    user: {
      findUnique: async ({ where }: { where: { id?: string; email?: string } }) =>
        db.users.find((u) => u.id === where.id || u.email === where.email) ?? null,
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) =>
        Object.assign(db.users.find((u) => u.id === where.id)!, data),
      create: async () => {
        throw new Error("a sign-in link must never make an account");
      },
    },
    orgSettings: { findFirst: async () => ({ contactEmail: "shop@example.com" }) },
    auditEvent: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        db.audit.push(data);
        return data;
      },
    },
    verificationToken: {
      create: async ({ data }: { data: TokenRow }) => {
        db.tokens.set(data.token, data);
        return { ...data };
      },
      delete: async (args: { where: { identifier_token: { token: string } } }) => {
        const row = db.tokens.get(args.where.identifier_token.token);
        if (!row) throw Object.assign(new Error("not found"), { code: "P2025" });
        db.tokens.delete(row.token);
        return { ...row };
      },
      deleteMany: async ({ where }: { where: { token: string } }) => {
        db.tokens.delete(where.token);
      },
    },
    session: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        db.sessions.push(data);
        return { ...data };
      },
    },
  },
}));

type Mail = { to: string; from: string; reply_to?: string; subject: string; text: string; html: string };
let mails: Mail[] = [];
let mailStatus = 200;

const DRAFT = signInLinkEmailDraft({ firstName: "Pat", fromName: "Avery", staff: true });

async function send(id = "u-pat", body: unknown = DRAFT) {
  const { POST } = await import("./route");
  const res = await POST(
    new NextRequest(`http://localhost/api/admin/members/${id}/sign-in-link`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) },
  );
  return { status: res.status, body: (await res.json()) as { error?: string; expires?: string } };
}

function emailedLink(mail = mails[0]): URL {
  return new URL(mail.text.match(/https?:\/\/\S+/)![0]);
}

/** What the page's button does. */
async function pressSignIn(link: URL) {
  const { GET } = await import("@/app/api/auth/[...nextauth]/route");
  const callback = signInLinkCallback(link.searchParams)!;
  return GET(new NextRequest(new URL(callback, "http://localhost")));
}

describe("POST /api/admin/members/[id]/sign-in-link", () => {
  beforeAll(() => {
    vi.stubEnv("AUTH_SECRET", "test-secret-for-sign-in-link");
    vi.stubEnv("AUTH_RESEND_KEY", "re_test");
    vi.stubEnv("AUTH_URL", "");
    vi.stubEnv("NEXTAUTH_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
  });

  afterAll(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  beforeEach(() => {
    vi.useRealTimers();
    mails = [];
    mailStatus = 200;
    db.tokens.clear();
    db.sessions.length = 0;
    db.audit.length = 0;
    db.users = [
      { id: "u-admin", email: "avery@example.com", role: "admin", status: "active" },
      { id: "u-staff", email: "sam@example.com", role: "staff", status: "active" },
      { id: "u-maya", email: "maya@example.com", role: "member", status: "active" },
      { id: "u-pat", email: "pat@example.com", role: "admin", status: "active" },
    ];
    resetRateLimitStore();
    memberActorId.mockResolvedValue("u-admin");
    vi.stubGlobal("fetch", async (_url: string | URL, init?: RequestInit) => {
      if (mailStatus !== 200) return Response.json({ message: "no" }, { status: mailStatus });
      mails.push(JSON.parse(String(init?.body)) as Mail);
      return Response.json({ id: "mail-1" });
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("emails a link that signs that person in once and opens the admin pages", async () => {
    const res = await send();
    expect(res.status).toBe(200);
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({
      to: "pat@example.com",
      reply_to: "shop@example.com",
      subject: DRAFT.subject,
    });
    const link = emailedLink();
    expect(link.pathname).toBe("/login/link");

    const first = await pressSignIn(link);
    expect(first.status).toBe(302);
    expect(first.headers.get("location")).toBe("http://localhost/admin/members");
    expect(first.headers.getSetCookie().join("\n")).toContain("authjs.session-token=");
    expect(db.sessions).toMatchObject([{ userId: "u-pat" }]);

    const second = await pressSignIn(link);
    expect(second.headers.get("location")).toContain("/login?error=Verification");
    expect(db.sessions).toHaveLength(1);
  });

  it("works for 7 days and not after", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-01T18:00:00Z") });
    await send();
    await send();
    expect(mails[0].text).toContain("It works once, until Friday, January 8.");
    vi.setSystemTime(new Date("2027-01-08T17:59:00Z"));
    await pressSignIn(emailedLink(mails[0]));
    expect(db.sessions).toHaveLength(1);
    vi.setSystemTime(new Date("2027-01-08T18:01:00Z"));
    const late = await pressSignIn(emailedLink(mails[1]));
    expect(late.headers.get("location")).toContain("/login?error=Verification");
    expect(db.sessions).toHaveLength(1);
  });

  it("keeps the link out of the answer, the audit entry and the token table", async () => {
    const res = await send();
    const token = emailedLink().searchParams.get("token")!;
    expect(token.length).toBeGreaterThanOrEqual(64);
    expect(JSON.stringify(res.body)).not.toContain(token);
    expect(JSON.stringify([...db.tokens.values()])).not.toContain(token);
    expect(JSON.stringify(db.audit)).not.toContain(token);
    expect(db.audit).toMatchObject([
      { action: "sign_in_link_emailed", actorId: "u-admin", subjectUserId: "u-pat" },
    ]);
  });

  it("refuses anyone who is not an admin", async () => {
    for (const [who, status] of [["u-staff", 403], ["u-maya", 403], [null, 401]] as const) {
      memberActorId.mockResolvedValue(who);
      expect((await send()).status, String(who)).toBe(status);
    }
    expect(mails).toEqual([]);
    expect(db.tokens.size).toBe(0);
  });

  it("refuses an account that is missing or not active", async () => {
    expect((await send("u-nobody")).status).toBe(404);
    db.users.find((u) => u.id === "u-pat")!.status = "suspended";
    expect((await send()).body.error).toMatch(/active/);
    expect(mails).toEqual([]);
  });

  it("sends a member to the home page, not the admin pages", async () => {
    await send("u-maya");
    expect(emailedLink().searchParams.get("next")).toBe("/");
  });

  it("shows words an admin typed as text, not as part of the page", async () => {
    await send("u-pat", { subject: "Hi", message: 'See <a href="https://bad.example">this</a>' });
    expect(mails[0].html).toContain("&lt;a href=&quot;https://bad.example&quot;&gt;");
    expect((await send("u-pat", { subject: " ", message: "x" })).status).toBe(400);
    expect((await send("u-pat", { subject: "x", message: "x".repeat(3001) })).status).toBe(400);
  });

  it("leaves no working link behind when the email is refused", async () => {
    mailStatus = 500;
    expect((await send()).status).toBe(502);
    expect(db.tokens.size).toBe(0);
    expect(db.audit).toEqual([]);
  });

  it("stops at 3 emails a minute to one mailbox", async () => {
    for (let i = 0; i < 3; i += 1) expect((await send()).status).toBe(200);
    expect((await send()).status).toBe(429);
    expect(mails).toHaveLength(3);
  });
});

describe("the address behind the Sign in button", () => {
  it("stays on this site and needs the whole link", () => {
    const callback = (query: string) => signInLinkCallback(new URLSearchParams(query));
    expect(callback("token=t")).toBeNull();
    expect(callback("email=pat@example.com")).toBeNull();
    for (const next of ["https://bad.example", "//bad.example", "/\\bad.example", ""]) {
      const to = callback(`token=t&email=pat@example.com&next=${encodeURIComponent(next)}`)!;
      expect(new URLSearchParams(to.split("?")[1]).get("callbackUrl"), next).toBe("/");
    }
  });
});
