import { createHash } from "node:crypto";
import { prisma } from "@/lib/db";
import {
  bannerFromPage,
  normalizeZeffyPhotos,
  type ZeffyPhotos,
} from "@/lib/zeffy-photos";

const RECORD_ID = "zeffyPhotos:default";
/** Pages read in one run. The rest wait for the next hour, longest unread first. */
const PAGES_PER_RUN = 8;
const TIMEOUT_MS = 8_000;
/**
 * Says who is asking. A Worker sends no User-Agent of its own, and sites turn
 * away requests without one.
 */
const HEADERS = {
  "User-Agent": "DiscoverBurienMakerspace/1.0 (+https://discoverburienmakerspace.com)",
  Accept: "text/html,image/*;q=0.9,*/*;q=0.8",
};

export interface PhotoSyncDeps {
  /** Addresses of the classes still to come. */
  listPages(now: Date): Promise<string[]>;
  load(): Promise<ZeffyPhotos>;
  save(next: ZeffyPhotos): Promise<void>;
  fetch(url: string): Promise<Response>;
}

export interface PhotoSyncResult {
  read: number;
  failed: number;
  waiting: number;
  /** Why the first page failed, so "Sync now" can tell without the logs. */
  error?: string;
}

function isZeffyPage(url: string): boolean {
  try {
    const { protocol, hostname } = new URL(url);
    return protocol === "https:" && (hostname === "zeffy.com" || hostname === "www.zeffy.com");
  } catch {
    return false;
  }
}

/** Reads the banner photo of a few classes from their public Zeffy pages. */
export async function syncZeffyPhotosWith(
  deps: PhotoSyncDeps,
  now = new Date(),
): Promise<PhotoSyncResult> {
  const { pages } = await deps.load();
  const wanted = [...new Set((await deps.listPages(now)).filter(isZeffyPage))];
  // Classes that are over drop out, so the row does not grow for ever.
  const next: ZeffyPhotos["pages"] = {};
  for (const url of wanted) if (pages[url]) next[url] = pages[url];

  const queue = wanted.sort((a, b) =>
    (pages[a]?.checkedAt ?? "").localeCompare(pages[b]?.checkedAt ?? ""),
  );
  let read = 0;
  let failed = 0;
  let error: string | undefined;
  for (const url of queue.slice(0, PAGES_PER_RUN)) {
    try {
      const page = await deps.fetch(url);
      // Zeffy is asking for fewer requests. The next run goes on from here.
      if (page.status === 429) {
        failed += 1;
        error ??= "page 429";
        break;
      }
      if (!page.ok) throw new Error(`page ${page.status}`);
      const src = bannerFromPage(await page.text());
      let hash = src !== null && pages[url]?.src === src ? pages[url].hash : null;
      if (src && !hash) {
        const picture = await deps.fetch(src);
        if (!picture.ok) throw new Error(`picture ${picture.status}`);
        hash = createHash("sha256")
          .update(new Uint8Array(await picture.arrayBuffer()))
          .digest("hex");
      }
      next[url] = { src, hash, checkedAt: now.toISOString() };
      read += 1;
    } catch (err) {
      // The last photo stands, and the page goes to the back of the queue.
      failed += 1;
      next[url] = {
        src: pages[url]?.src ?? null,
        hash: pages[url]?.hash ?? null,
        checkedAt: now.toISOString(),
      };
      const message = err instanceof Error ? err.message.slice(0, 200) : "unknown";
      error ??= message;
      console.error(JSON.stringify({ zeffyPhoto: url, error: message }));
    }
  }
  await deps.save({ pages: next });
  return {
    read,
    failed,
    waiting: Math.max(0, queue.length - read - failed),
    ...(error ? { error } : {}),
  };
}

export function syncZeffyPhotos(now = new Date()): Promise<PhotoSyncResult> {
  return syncZeffyPhotosWith(
    {
      async listPages(at) {
        const rows = await prisma.classSession.findMany({
          where: { published: true, cancelledAt: null, endsAt: { gte: at } },
          select: { zeffyUrl: true },
        });
        return rows.flatMap((row) => (row.zeffyUrl ? [row.zeffyUrl] : []));
      },
      async load() {
        const row = await prisma.siteRecord.findUnique({ where: { id: RECORD_ID } });
        try {
          return normalizeZeffyPhotos(row ? JSON.parse(row.data) : null);
        } catch {
          return normalizeZeffyPhotos(null);
        }
      },
      async save(next) {
        const data = JSON.stringify(next);
        await prisma.siteRecord.upsert({
          where: { id: RECORD_ID },
          create: { id: RECORD_ID, collection: "zeffyPhotos", data },
          update: { data },
        });
      },
      fetch: (url) => fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) }),
    },
    now,
  );
}
