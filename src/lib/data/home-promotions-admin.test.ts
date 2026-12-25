import { describe, expect, it } from "vitest";
import { loadFixtures } from "./load-fixtures";
import { createMockDataProvider } from "./mock-provider";
import { allSiteRecords, shouldPersistAfter } from "./persist-delta";
import { RPC_RULES } from "./rpc-policy";

const input = { title: "Spring sale", target: "page" as const, href: "/sale" };

describe("home page promotions", () => {
  it("lets staff add, change, hide and remove one", async () => {
    const provider = createMockDataProvider();
    const added = await provider.adminSaveHomePromotion(input);
    const seen = async () => (await provider.listHomePromotions()).find((p) => p.id === added.id);
    expect((await seen())?.title).toBe("Spring sale");
    // A new one goes first.
    expect((await provider.adminListHomePromotions())[0]!.id).toBe(added.id);

    await provider.adminSaveHomePromotion({ ...input, id: added.id, title: "Summer sale" });
    expect(await seen()).toMatchObject({ title: "Summer sale", createdAt: added.createdAt });

    await provider.adminSaveHomePromotion({ ...input, id: added.id, published: false });
    expect(await seen()).toBeUndefined();
    expect((await provider.adminListHomePromotions()).map((p) => p.id)).toContain(added.id);

    await provider.adminDeleteHomePromotion(added.id);
    expect((await provider.adminListHomePromotions()).map((p) => p.id)).not.toContain(added.id);
    await expect(
      provider.adminSaveHomePromotion({ ...input, id: added.id }),
    ).rejects.toThrow(/no longer/i);
  });

  it("lets staff change the order", async () => {
    const provider = createMockDataProvider();
    const ids = async () => (await provider.adminListHomePromotions()).map((p) => p.id);
    const [a, b, c] = await ids();
    await provider.adminMoveHomePromotion(c!, -1);
    expect(await ids()).toEqual([a, c, b]);
    await provider.adminMoveHomePromotion(a!, 1);
    expect(await ids()).toEqual([c, a, b]);
    await provider.adminMoveHomePromotion(c!, -1);
    expect(await ids()).toEqual([c, a, b]);
  });

  it("refuses a picture address that is not one", async () => {
    const provider = createMockDataProvider();
    await expect(
      provider.adminSaveHomePromotion({ ...input, imageSrc: "javascript:alert(1)" }),
    ).rejects.toThrow(/picture/i);
  });

  it("are kept in the database as site records", () => {
    const saved = allSiteRecords(loadFixtures()).filter((r) => r.collection === "homePromotions");
    expect(saved.length).toBeGreaterThan(0);
    for (const method of [
      "adminSaveHomePromotion",
      "adminMoveHomePromotion",
      "adminDeleteHomePromotion",
    ]) {
      expect(shouldPersistAfter(method)).toBe(true);
    }
  });

  it("can be read by anyone and changed only by staff", () => {
    expect(RPC_RULES.listHomePromotions.access).toBe("public");
    expect(RPC_RULES.adminListHomePromotions.access).toBe("staff");
    expect(RPC_RULES.adminSaveHomePromotion.access).toBe("staff");
    expect(RPC_RULES.adminMoveHomePromotion.access).toBe("staff");
    expect(RPC_RULES.adminDeleteHomePromotion.access).toBe("staff");
  });
});
