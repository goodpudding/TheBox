import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { syncZeffyPhotosWith, type PhotoSyncDeps } from "@/lib/sync/zeffy-photos";
import { bannerFromPage, zeffyPhotoSets, type ZeffyPhotos } from "@/lib/zeffy-photos";

const NOW = new Date("2026-12-30T02:00:00Z");
const cdn = (name: string) => `https://res.cloudinary.com/x/image/upload/c_fill,w_1200/v1/${name}.png`;
const pageUrl = (name: string) => `https://www.zeffy.com/ticketing/${name}`;
const html = (src: string) => `<head><meta property="og:image" content="${src}"/></head>`;

/** A stand-in Zeffy: every page has a banner, and a picture is its own name. */
function setup(names: string[], pictures: Record<string, string> = {}, saved: ZeffyPhotos = { pages: {} }) {
  let row = saved;
  const fetched: string[] = [];
  const answer = (url: string): Response => {
    const name = url.split("/").pop()!.replace(".png", "");
    return url.startsWith("https://res.") ? new Response(pictures[name] ?? name) : new Response(html(cdn(name)));
  };
  const deps: PhotoSyncDeps = {
    listPages: async () => names.map(pageUrl),
    load: async () => row,
    save: async (next) => void (row = next),
    fetch: async (url) => (fetched.push(url), answer(url)),
  };
  return { deps, fetched, answer, row: () => row };
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("bannerFromPage", () => {
  it("reads the picture from Zeffy's picture host only", () => {
    expect(bannerFromPage(html(cdn("a")))).toBe(cdn("a"));
    expect(bannerFromPage(`<meta content='${cdn("b")}' property='og:image'>`)).toBe(cdn("b"));
    expect(bannerFromPage(html("https://evil.example/a.png"))).toBeNull();
    expect(bannerFromPage("<p>Too many requests</p>")).toBeNull();
  });
});

describe("the photos read from Zeffy", () => {
  it("become one photo for each class", async () => {
    const s = setup(["whales", "bunnies"]);
    expect(await syncZeffyPhotosWith(s.deps, NOW)).toEqual({ read: 2, failed: 0, waiting: 0 });
    expect(zeffyPhotoSets(s.row()).map((x) => [x.id, x.photos[0]!.src])).toEqual([
      [pageUrl("whales"), cdn("whales")],
      [pageUrl("bunnies"), cdn("bunnies")],
    ]);
  });

  it("leave out a drawing used on several classes", async () => {
    const s = setup(["a", "b", "c", "d"], { a: "party", b: "party", c: "party" });
    await syncZeffyPhotosWith(s.deps, NOW);
    expect(zeffyPhotoSets(s.row()).map((x) => x.id)).toEqual([pageUrl("d")]);
  });

  it("do not download a picture again until it changes", async () => {
    const s = setup(["whales"]);
    await syncZeffyPhotosWith(s.deps, NOW);
    await syncZeffyPhotosWith(s.deps, NOW);
    expect(s.fetched).toEqual([pageUrl("whales"), cdn("whales"), pageUrl("whales")]);
    expect(s.row().pages[pageUrl("whales")]!.hash).toBe(
      createHash("sha256").update("whales").digest("hex"),
    );
  });

  it("are read a few at a time, the rest on the next run", async () => {
    const s = setup(Array.from({ length: 10 }, (_, i) => `class-${i}`));
    expect(await syncZeffyPhotosWith(s.deps, NOW)).toMatchObject({ read: 8, waiting: 2 });
    await syncZeffyPhotosWith(s.deps, new Date(NOW.getTime() + 3_600_000));
    expect(zeffyPhotoSets(s.row())).toHaveLength(10);
  });

  it("stay when a page fails, and stop when Zeffy asks for fewer requests", async () => {
    const s = setup(["whales", "bunnies"]);
    await syncZeffyPhotosWith(s.deps, NOW);
    s.deps.fetch = async () => new Response("", { status: 500 });
    expect(await syncZeffyPhotosWith(s.deps, NOW)).toMatchObject({
      failed: 2,
      error: "page 500",
    });
    expect(zeffyPhotoSets(s.row())).toHaveLength(2);
    const slow = vi.fn(async () => new Response("", { status: 429 }));
    s.deps.fetch = slow;
    await syncZeffyPhotosWith(s.deps, NOW);
    expect(slow).toHaveBeenCalledTimes(1);
    expect(zeffyPhotoSets(s.row())).toHaveLength(2);
  });

  it("are only read from Zeffy, and dropped once a class is over", async () => {
    const s = setup(["whales"]);
    await syncZeffyPhotosWith(s.deps, NOW);
    s.deps.listPages = async () => ["https://evil.example/x", "http://localhost/x"];
    s.fetched.length = 0;
    await syncZeffyPhotosWith(s.deps, NOW);
    expect(s.fetched).toEqual([]);
    expect(s.row().pages).toEqual({});
  });
});
