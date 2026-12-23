import { describe, expect, it } from "vitest";
import { createMockDataProvider } from "./mock-provider";
import { allSiteRecords, shouldPersistAfter } from "./persist-delta";
import { loadFixtures } from "./load-fixtures";
import { RPC_RULES } from "./rpc-policy";

const input = {
  title: "Floor refinishing",
  date: "2027-04-06",
  startTime: "",
  endTime: "",
  note: "Bring nothing, the floor is wet.",
  closed: true,
  repeat: "none" as const,
  until: "",
};

describe("calendar notices", () => {
  it("lets staff add, change, hide and remove one", async () => {
    const provider = createMockDataProvider();
    const added = await provider.adminSaveCalendarNotice(input);
    const seen = async () =>
      (await provider.listCalendarNotices()).find((n) => n.id === added.id);
    expect((await seen())?.title).toBe("Floor refinishing");
    expect((await seen())?.closed).toBe(true);

    await provider.adminSaveCalendarNotice({ ...input, id: added.id, title: "New floor" });
    expect((await seen())?.title).toBe("New floor");
    expect((await seen())?.createdAt).toBe(added.createdAt);

    await provider.adminSaveCalendarNotice({ ...input, id: added.id, published: false });
    expect(await seen()).toBeUndefined();
    expect((await provider.adminListCalendarNotices()).map((n) => n.id)).toContain(added.id);

    await provider.adminDeleteCalendarNotice(added.id);
    expect((await provider.adminListCalendarNotices()).map((n) => n.id)).not.toContain(added.id);
  });

  it("does not bring back one that somebody else removed", async () => {
    const provider = createMockDataProvider();
    await expect(
      provider.adminSaveCalendarNotice({ ...input, id: "notice-gone" }),
    ).rejects.toThrow(/no longer/i);
  });

  it("are kept in the database as site records", async () => {
    const saved = allSiteRecords(loadFixtures()).filter((r) => r.collection === "calendarNotices");
    expect(saved.length).toBeGreaterThan(0);
    expect(shouldPersistAfter("adminSaveCalendarNotice")).toBe(true);
    expect(shouldPersistAfter("adminDeleteCalendarNotice")).toBe(true);
  });

  it("can be read by anyone and changed only by staff", () => {
    expect(RPC_RULES.listCalendarNotices.access).toBe("public");
    expect(RPC_RULES.adminListCalendarNotices.access).toBe("staff");
    expect(RPC_RULES.adminSaveCalendarNotice.access).toBe("staff");
    expect(RPC_RULES.adminDeleteCalendarNotice.access).toBe("staff");
  });
});
