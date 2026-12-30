import { describe, expect, it } from "vitest";
import { classPhotoKey, EVENT_PHOTOS_MAX, noticePhotoKey } from "@/lib/event-photos";
import { loadFixtures } from "./load-fixtures";
import { createMockDataProvider, MockDataProvider } from "./mock-provider";
import { allSiteRecords, shouldPersistAfter } from "./persist-delta";
import { RPC_RULES } from "./rpc-policy";

const photo = (n: number) => ({
  src: `/api/inventory/photos/db%3A${n}`,
  cardSrc: `/api/inventory/photos/db%3A${n}-card`,
  alt: "",
});
const make = () => createMockDataProvider("u-admin") as MockDataProvider;
/** Fixtures with a change made to them, as if Zeffy had synced it. */
const makeWith = (change: (bundle: ReturnType<typeof loadFixtures>) => void) => {
  const bundle = loadFixtures();
  change(bundle);
  return new MockDataProvider(bundle, "u-admin");
};
const keys = async (rows: Promise<{ id: string }[]>) => (await rows).map((r) => r.id);

describe("photos of classes and calendar events", () => {
  it("shows one set on every date of a Zeffy class", async () => {
    const zeffyUrl = "https://www.zeffy.com/ticketing/cutting-boards";
    const provider = makeWith((bundle) => {
      for (const c of bundle.classSessions.slice(0, 2)) Object.assign(c, { zeffyUrl, published: true });
    });
    const [a, b] = provider.getState().classSessions;
    await provider.adminSaveEventPhotos(classPhotoKey(a!), [photo(1), photo(2)]);
    const sets = await provider.listEventPhotos();
    expect(sets.find((s) => s.id === classPhotoKey(b!))?.photos.map((p) => p.src)).toEqual([
      photo(1).src,
      photo(2).src,
    ]);
  });

  it("replaces the set, and removes it when none are left", async () => {
    const provider = make();
    const key = classPhotoKey(provider.getState().classSessions.find((c) => c.published)!);
    await provider.adminSaveEventPhotos(key, [photo(1)]);
    await provider.adminSaveEventPhotos(key, [photo(2)]);
    expect(await provider.listEventPhotos()).toMatchObject([{ id: key, photos: [photo(2)] }]);
    await provider.adminSaveEventPhotos(key, []);
    expect(await provider.adminListEventPhotos()).toEqual([]);
  });

  it("keeps the photos of a draft class or hidden event from visitors", async () => {
    const provider = makeWith((bundle) => {
      Object.assign(bundle.classSessions[0]!, {
        zeffyUrl: "https://www.zeffy.com/ticketing/not-yet",
        published: false,
      });
    });
    const session = provider.getState().classSessions[0]!;
    const notice = await provider.adminSaveCalendarNotice({
      title: "Surprise",
      date: "2030-01-05",
      published: false,
    });
    const both = [classPhotoKey(session), noticePhotoKey(notice.id)];
    for (const key of both) await provider.adminSaveEventPhotos(key, [photo(1)]);
    expect(await keys(provider.listEventPhotos())).toEqual([]);
    expect(await keys(provider.adminListEventPhotos())).toEqual(both);
  });

  it("shows the Zeffy banner until staff add their own", async () => {
    const zeffyUrl = "https://www.zeffy.com/ticketing/whales";
    const src = "https://res.cloudinary.com/x/image/upload/v1/whale.png";
    const provider = makeWith((bundle) => {
      Object.assign(bundle.classSessions[0]!, { zeffyUrl, published: true });
      bundle.zeffyPhotos = { pages: { [zeffyUrl]: { src, hash: "aa", checkedAt: "2026-12-30T02:00:00Z" } } };
    });
    expect(await provider.listEventPhotos()).toMatchObject([{ id: zeffyUrl, photos: [{ src }] }]);
    expect(await provider.adminListEventPhotos()).toEqual([]);
    await provider.adminSaveEventPhotos(zeffyUrl, [photo(1)]);
    expect(await provider.listEventPhotos()).toMatchObject([{ id: zeffyUrl, photos: [photo(1)] }]);
  });

  it("goes with the event when it is deleted", async () => {
    const provider = make();
    const notice = await provider.adminSaveCalendarNotice({ title: "Market", date: "2030-01-05" });
    await provider.adminSaveEventPhotos(noticePhotoKey(notice.id), [photo(1)]);
    expect(await keys(provider.listEventPhotos())).toEqual([noticePhotoKey(notice.id)]);
    await provider.adminDeleteCalendarNotice(notice.id);
    expect(await provider.adminListEventPhotos()).toEqual([]);
  });

  it("refuses bad addresses, too many photos and unknown classes", async () => {
    const provider = make();
    const key = classPhotoKey(provider.getState().classSessions[0]!);
    await expect(
      provider.adminSaveEventPhotos(key, [{ ...photo(1), src: "javascript:alert(1)" }]),
    ).rejects.toThrow(/picture/i);
    await expect(
      provider.adminSaveEventPhotos(key, [{ ...photo(1), cardSrc: "//evil.example/x.jpg" }]),
    ).rejects.toThrow(/picture/i);
    await expect(
      provider.adminSaveEventPhotos(key, Array.from({ length: EVENT_PHOTOS_MAX + 1 }, (_, i) => photo(i))),
    ).rejects.toThrow(/at most/i);
    await expect(provider.adminSaveEventPhotos("nope", [photo(1)])).rejects.toThrow(/no longer/i);
    expect(await provider.adminListEventPhotos()).toEqual([]);
  });

  it("is kept as site records, read by anyone and changed only by staff", () => {
    const bundle = loadFixtures();
    bundle.eventPhotos = [{ id: "class-1", photos: [photo(1)], updatedAt: "2026-12-29T12:00:00Z" }];
    expect(allSiteRecords(bundle).map((r) => r.id)).toContain("eventPhotos:class-1");
    expect(shouldPersistAfter("adminSaveEventPhotos")).toBe(true);
    expect(shouldPersistAfter("adminListEventPhotos")).toBe(false);
    expect(RPC_RULES.listEventPhotos.access).toBe("public");
    expect(RPC_RULES.adminListEventPhotos.access).toBe("staff");
    expect(RPC_RULES.adminSaveEventPhotos.access).toBe("staff");
  });
});
