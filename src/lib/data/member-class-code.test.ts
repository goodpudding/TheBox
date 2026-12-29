import { describe, expect, it } from "vitest";
import { loadFixtures } from "./load-fixtures";
import { MockDataProvider, createMockDataProvider } from "./mock-provider";
import { allSiteRecords, shouldPersistAfter } from "./persist-delta";
import { RPC_RULES, handleDataRpc } from "./rpc-policy";
import type { User } from "./types";
import { normalizeMemberClassCode } from "@/lib/member-class-code";

// Made up. The real code is only ever typed on the live site.
const CODE = "TEST-CODE-1";

const active: Partial<User> = {
  role: "member",
  status: "active",
  tier: "maker",
  membershipEndsAt: null,
  deletedAt: null,
};

/** Someone signed in, on a site where staff have set `code`. */
function signedInAs(patch: Partial<User> | null, code = CODE) {
  const bundle = loadFixtures();
  bundle.memberClassCode = { code, updatedAt: "2026-12-01T00:00:00.000Z" };
  const user = bundle.users.find((u) => u.role === "member")!;
  Object.assign(user, active, patch);
  return new MockDataProvider(bundle, patch === null ? null : user.id);
}

/** What the browser gets back, whole, for one call. */
async function answer(provider: MockDataProvider, method: string, args: unknown[] = []) {
  const res = await handleDataRpc({
    method,
    args,
    sessionUser: await provider.getCurrentUser(),
    provider,
    productionLocked: true,
  });
  return { status: res.status, body: res.body };
}

describe("the member class discount code", () => {
  it("goes to an active member", async () => {
    expect(await answer(signedInAs({}), "getMemberClassCode")).toEqual({
      status: 200,
      body: { ok: true, result: CODE },
    });
    const later = new Date(Date.now() + 86_400_000).toISOString();
    const gifted = await answer(signedInAs({ membershipEndsAt: later }), "getMemberClassCode");
    expect(gifted.body).toEqual({ ok: true, result: CODE });
  });

  const refused: [string, Partial<User>][] = [
    ["a pending account", { status: "pending", tier: null }],
    ["a lapsed member", { status: "lapsed" }],
    ["a suspended member", { status: "suspended" }],
    ["a day pass", { tier: "day" }],
    ["a removed account", { deletedAt: "2026-12-01T00:00:00.000Z" }],
    [
      "a membership that ended a minute ago and is not marked lapsed yet",
      { membershipEndsAt: new Date(Date.now() - 60_000).toISOString() },
    ],
  ];
  for (const [who, patch] of refused) {
    it(`does not go to ${who}`, async () => {
      expect(await answer(signedInAs(patch), "getMemberClassCode")).toEqual({
        status: 200,
        body: { ok: true, result: null },
      });
    });
  }

  it("does not go to a visitor, or to someone who names an active member", async () => {
    const visitor = await answer(signedInAs(null), "getMemberClassCode");
    expect(visitor.status).toBe(401);
    expect(JSON.stringify(visitor.body).includes(CODE)).toBe(false);

    const lapsed = signedInAs({ status: "lapsed" });
    const other = (await lapsed.adminListMembers()).find((u) => u.status === "active")!;
    const res = await answer(lapsed, "getMemberClassCode", [other.id]);
    expect(res.body).toEqual({ ok: true, result: null });
  });

  it("is in no other answer a visitor, a lapsed member or an active member can get", async () => {
    // Every read there is, asked with no arguments and with the caller's id.
    const reads = Object.keys(RPC_RULES).filter(
      (name) => !shouldPersistAfter(name) && name !== "setCurrentUserId",
    );
    expect(reads.length).toBeGreaterThan(50);
    for (const patch of [null, { status: "lapsed" }, {}] as const) {
      const provider = signedInAs(patch);
      const id = (await provider.getCurrentUser())?.id ?? null;
      for (const method of reads) {
        if (patch && !("status" in patch) && method === "getMemberClassCode") continue;
        for (const args of [[], [id], [{}]]) {
          const res = await answer(provider, method, args);
          expect(`${method} ${JSON.stringify(res.body).includes(CODE)}`).toBe(`${method} false`);
        }
      }
    }
  });

  it("is nothing at all until staff set one", async () => {
    expect(loadFixtures().memberClassCode.code).toBe("");
    const res = await answer(signedInAs({}, ""), "getMemberClassCode");
    expect(res.body).toEqual({ ok: true, result: null });
    for (const damaged of [null, undefined, "x", { code: 7 }]) {
      expect(normalizeMemberClassCode(damaged).code).toBe("");
    }
  });
});

describe("staff keep the member class discount code", () => {
  async function staffSite() {
    const all = await createMockDataProvider().adminListMembers();
    const staff = all.find((u) => u.role === "staff")!;
    const member = all.find((u) => u.role === "member" && u.status === "active")!;
    return { provider: createMockDataProvider(staff.id), staff, member };
  }

  it("lets staff set it, change it and take it down", async () => {
    const { provider, staff, member } = await staffSite();
    const seen = async () => {
      await provider.setCurrentUserId(member.id);
      const code = await provider.getMemberClassCode();
      await provider.setCurrentUserId(staff.id);
      return code;
    };
    expect(await seen()).toBeNull();
    await provider.adminSaveMemberClassCode(`  ${CODE} `);
    expect(await seen()).toBe(CODE);
    expect((await provider.adminGetMemberClassCode()).code).toBe(CODE);
    await provider.adminSaveMemberClassCode("OTHER2");
    expect(await seen()).toBe("OTHER2");
    await provider.adminSaveMemberClassCode("");
    expect(await seen()).toBeNull();
  });

  it("refuses a code nobody could type at checkout, and keeps the old one", async () => {
    const { provider } = await staffSite();
    await provider.adminSaveMemberClassCode(CODE);
    for (const bad of ["TWO WORDS", "<b>", "x".repeat(41)]) {
      await expect(provider.adminSaveMemberClassCode(bad)).rejects.toThrow(/code/i);
    }
    expect((await provider.adminGetMemberClassCode()).code).toBe(CODE);
  });

  it("notes who changed it, without the code", async () => {
    const { provider, staff } = await staffSite();
    await provider.adminSaveMemberClassCode(CODE);
    const events = (await provider.adminListAuditEvents()).filter(
      (e) => e.action === "member_class_code_changed",
    );
    expect(events).toHaveLength(1);
    expect(events[0]!.actorId).toBe(staff.id);
    expect(JSON.stringify(events).includes(CODE)).toBe(false);
  });

  it("is refused to members, by the rules and by the provider itself", async () => {
    const { provider, member } = await staffSite();
    await provider.setCurrentUserId(member.id);
    for (const method of ["adminGetMemberClassCode", "adminSaveMemberClassCode"]) {
      expect((await answer(provider, method, ["MINE"])).status).toBe(403);
    }
    await expect(provider.adminGetMemberClassCode()).rejects.toThrow(/staff only/i);
    await expect(provider.adminSaveMemberClassCode("MINE")).rejects.toThrow(/staff only/i);
  });

  it("is kept in the database as one site record", async () => {
    const { provider } = await staffSite();
    await provider.adminSaveMemberClassCode(CODE);
    const rows = allSiteRecords(provider.getState()).filter(
      (r) => r.collection === "memberClassCode",
    );
    expect(rows.map((r) => r.id)).toEqual(["memberClassCode:default"]);
    expect(shouldPersistAfter("adminSaveMemberClassCode")).toBe(true);
    expect(shouldPersistAfter("adminGetMemberClassCode")).toBe(false);
    expect(shouldPersistAfter("getMemberClassCode")).toBe(false);
  });
});
