import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { resetRateLimitStore } from "@/lib/rate-limit";

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({
  users: new Map<string, Record<string, unknown>>(),
  records: new Map<string, string>(),
  audit: [] as Record<string, unknown>[],
}));
const memberActorId = vi.fn<() => Promise<string | null>>();
const emailSignInLink = vi.fn();

vi.mock("next/server", async () => {
  const actual = await vi.importActual<typeof import("next/server")>("next/server");
  return { ...actual, connection: async () => {} };
});
vi.mock("@/lib/workstation/server", () => ({ memberActorId: () => memberActorId() }));
vi.mock("@/lib/auth/sign-in-link", () => ({
  emailSignInLink: (input: unknown) => emailSignInLink(input),
}));
vi.mock("@opennextjs/cloudflare", () => ({
  getCloudflareContext: () => {
    throw new Error("no Cloudflare context");
  },
}));
vi.mock("@/lib/db", () => ({
  prisma: {
    user: { findUnique: async ({ where }: { where: { id: string } }) => db.users.get(where.id) ?? null },
    siteRecord: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        db.records.has(where.id) ? { id: where.id, data: db.records.get(where.id) } : null,
    },
    orgSettings: { findFirst: async () => ({ contactEmail: "shop@example.com" }) },
    auditEvent: { create: async ({ data }: { data: Row }) => db.audit.push(data) },
  },
}));

async function invite(body: unknown = { personId: "p-ana" }) {
  const { POST } = await import("./route");
  const res = await POST(
    new NextRequest("http://localhost/api/account/household/invite", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  );
  return { status: res.status, body: (await res.json()) as { error?: string } };
}

const person = (over: Row = {}) =>
  db.records.set(
    "householdPeople:p-ana",
    JSON.stringify({ id: "p-ana", userId: "u-ana", primaryUserId: "u-maya", removedAt: null, ...over }),
  );

beforeEach(() => {
  resetRateLimitStore();
  db.users.clear();
  db.records.clear();
  db.audit.length = 0;
  db.users.set("u-maya", { id: "u-maya", displayName: "Maya Chen", status: "active", deletedAt: null });
  db.users.set("u-ana", {
    id: "u-ana",
    email: "ana@example.com",
    role: "member",
    status: "pending",
    deletedAt: null,
  });
  person();
  memberActorId.mockReset().mockResolvedValue("u-maya");
  emailSignInLink.mockReset().mockResolvedValue({ expires: new Date("2027-01-11T00:00:00Z") });
});

describe("POST /api/account/household/invite", () => {
  it("emails the person on the list, at the address on their account", async () => {
    expect((await invite()).status).toBe(200);
    expect(emailSignInLink).toHaveBeenCalledTimes(1);
    const mail = emailSignInLink.mock.calls[0]![0] as { to: string; message: string; next: string };
    expect(mail.to).toBe("ana@example.com");
    expect(mail.next).toBe("/dashboard");
    expect(mail.message).toContain("Maya Chen added you to their family membership");
    expect(db.audit).toMatchObject([{ action: "sign_in_link_emailed", actorId: "u-maya" }]);
  });

  it("keeps a name that could carry a link out of the email", async () => {
    db.users.get("u-maya")!.displayName = "Win at evil.example/x";
    await invite();
    const mail = emailSignInLink.mock.calls[0]![0] as { message: string };
    expect(mail.message).toContain("A member added you");
    expect(mail.message).not.toContain("evil");
  });

  it("emails nobody for a visitor, someone else's list, or a person taken off", async () => {
    memberActorId.mockResolvedValue(null);
    expect((await invite()).status).toBe(401);
    memberActorId.mockResolvedValue("u-maya");
    person({ primaryUserId: "u-nova" });
    expect((await invite()).status).toBe(404);
    person({ removedAt: "2027-01-01T00:00:00Z" });
    expect((await invite()).status).toBe(404);
    expect((await invite({})).status).toBe(404);
    expect(emailSignInLink).not.toHaveBeenCalled();
  });

  it("emails nobody who is suspended or staff, and nothing for a lapsed member", async () => {
    db.users.get("u-ana")!.status = "suspended";
    expect((await invite()).status).toBe(400);
    Object.assign(db.users.get("u-ana")!, { status: "active", role: "staff" });
    expect((await invite()).status).toBe(400);
    Object.assign(db.users.get("u-ana")!, { role: "member" });
    db.users.get("u-maya")!.status = "lapsed";
    expect((await invite()).status).toBe(403);
    expect(emailSignInLink).not.toHaveBeenCalled();
  });

  it("stops after three emails to one address in a minute", async () => {
    for (let i = 0; i < 3; i += 1) expect((await invite()).status).toBe(200);
    expect((await invite()).status).toBe(429);
  });
});
