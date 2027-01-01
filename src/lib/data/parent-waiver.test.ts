import { describe, expect, it } from "vitest";
import { evaluateMachineAccess } from "./access";
import { loadFixtures } from "./load-fixtures";
import { MockDataProvider } from "./mock-provider";
import { allSiteRecords } from "./persist-delta";
import { handleDataRpc } from "./rpc-policy";
import type { MockFixtureBundle } from "./types";

const STAFF = "u-admin";

/** A teenager who paid, filled in their details, and has not signed anything. */
function setup() {
  const provider = new MockDataProvider(loadFixtures(), STAFF);
  const state = (provider as unknown as { state: MockFixtureBundle }).state;
  const teen = state.users.find((u) => u.status === "pending" && u.role === "member")!;
  Object.assign(teen, {
    status: "active",
    tier: "community",
    shopAccess: true,
    profileComplete: true,
  });
  const machine = { ...state.machines[0]!, requiredCertificationIds: [], reservationRequired: false };
  const canUseShop = () =>
    evaluateMachineAccess({
      user: teen,
      badge: null,
      machine,
      userCertifications: [],
      waiverSignatures: state.waiverSignatures,
      currentWaiverVersion: state.settings.currentWaiverVersion,
      skipBadge: true,
    });
  const sign = () =>
    provider.signWaiver({ userId: teen.id, fullNameTyped: "Teen Lee", agreed: true, ip: "" });
  const reserve = () =>
    (
      provider as unknown as { assertMemberCanTransact(id: string): Promise<void> }
    ).assertMemberCanTransact(teen.id);
  return { provider, state, teen, canUseShop, sign, reserve };
}

describe("the record of a signature", () => {
  it("keeps the exact text and who signed, even when the text is changed later", async () => {
    const { provider, state, teen, sign } = setup();
    const page = await provider.getWaiver();
    const html = page.html;
    await sign();
    state.contentPages.find((p) => p.id === page.id)!.html = "<p>Fixed a typo.</p>";
    const [record] = await provider.adminListWaiverRecords(teen.id);
    expect(record).toMatchObject({ signer: "self", guardianName: null });
    expect(record!.text).toMatchObject({ version: "2027.1", html });
    expect(allSiteRecords(state).filter((r) => r.collection === "waiverTexts")).toHaveLength(1);
  });

  it("refuses a signature on a version that is no longer the current one", async () => {
    const { provider, teen } = setup();
    await expect(
      provider.signWaiver({
        userId: teen.id,
        fullNameTyped: "Teen Lee",
        agreed: true,
        version: "2026.2",
        ip: "",
      }),
    ).rejects.toThrow("changed while you were reading");
  });
});

describe("a member under 18", () => {
  it("cannot use the shop, book or sign for themselves until a parent's waiver is recorded", async () => {
    const { provider, teen, canUseShop, sign, reserve } = setup();
    await provider.sayParentSigns(teen.id);
    expect(await provider.getOnboardingState(teen.id)).toMatchObject({
      parentSigns: true,
      waiverSignedCurrent: false,
      nextStep: "waiver",
    });
    expect(canUseShop()).toEqual({ allow: false, reason: "waiver_unsigned" });
    await expect(reserve()).rejects.toThrow("waiver");
    await expect(sign()).rejects.toThrow("a parent signs your waiver");

    await provider.adminRecordParentWaiver(teen.id, "Robin Lee");
    await provider.adminRecordParentWaiver(teen.id, "Robin Lee");
    expect(canUseShop()).toEqual({ allow: true, reason: "ok" });
    expect(await provider.getOnboardingState(teen.id)).toMatchObject({ nextStep: "expectations" });
    expect(await provider.listWaiverHistory(teen.id)).toMatchObject([
      { fullNameTyped: "Robin Lee (parent, on paper)" },
    ]);
    expect(await provider.adminListWaiverRecords(teen.id)).toMatchObject([
      { signer: "parent_paper", guardianName: "Robin Lee", text: { version: "2027.1" } },
    ]);
  });

  it("needs the parent again when the waiver changes", async () => {
    const { provider, state, teen, canUseShop, sign } = setup();
    await provider.sayParentSigns(teen.id);
    await provider.adminRecordParentWaiver(teen.id, "Robin Lee");
    state.settings.currentWaiverVersion = "2099.1";
    expect(canUseShop()).toEqual({ allow: false, reason: "waiver_outdated" });
    await expect(sign()).rejects.toThrow("a parent signs your waiver");
    await provider.adminRecordParentWaiver(teen.id, "Robin Lee");
    expect(canUseShop().allow).toBe(true);
  });

  it("signs for themselves once staff say they are 18 or older", async () => {
    const { provider, teen, canUseShop, sign } = setup();
    await provider.sayParentSigns(teen.id);
    await provider.adminParentNotNeeded(teen.id);
    expect(canUseShop().allow).toBe(false);
    await sign();
    expect(canUseShop().allow).toBe(true);
    await expect(provider.adminRecordParentWaiver(teen.id, "Robin Lee")).rejects.toThrow(
      "signs their own waiver",
    );
    await expect(provider.sayParentSigns(teen.id)).rejects.toThrow("already signed");
  });

  it("cannot lift the hold themselves", async () => {
    const { state, teen, provider } = setup();
    await provider.sayParentSigns(teen.id);
    const asTeen = new MockDataProvider(state, teen.id);
    for (const [method, args] of [
      ["adminRecordParentWaiver", [teen.id, "Robin Lee"]],
      ["adminParentNotNeeded", [teen.id]],
      ["adminListWaiverRecords", [teen.id]],
    ] as const) {
      const res = await handleDataRpc({
        method,
        args,
        sessionUser: teen,
        provider: asTeen,
        productionLocked: true,
      });
      expect(res.status).toBe(403);
    }
    expect(allSiteRecords(state).map((r) => r.id)).toContain(`parentWaivers:${teen.id}`);
  });
});
