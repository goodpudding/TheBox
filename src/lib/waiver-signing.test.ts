import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { loadFixtures } from "./data/load-fixtures";
import { waiverText } from "./waiver-signing";

const dir = path.join(process.cwd(), "migrations");
const waiver = loadFixtures().contentPages.find((p) => p.category === "waiver")!;

/** The live chain up to the release form, with whatever is on the site before it. */
function migrate(before: (db: DatabaseSync) => void): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  const at = files.indexOf("0029_waiver_2027.sql");
  for (const file of files.slice(0, at)) db.exec(readFileSync(path.join(dir, file), "utf8"));
  before(db);
  db.exec(readFileSync(path.join(dir, files[at]!), "utf8"));
  return db;
}

function site(db: DatabaseSync, version: string) {
  db.exec(`DELETE FROM "ContentPage" WHERE "category" = 'waiver'`);
  db.prepare(
    `INSERT INTO "ContentPage" ("id","slug","title","html","category","version","updatedAt") VALUES ('content-waiver','waiver','Old','<p>Old text</p>','waiver',?,'2026-12-01T00:00:00.000Z')`,
  ).run(version);
  // Every required column gets a filler value; only the version matters here.
  const columns = db.prepare(`PRAGMA table_info("OrgSettings")`).all() as {
    name: string;
    type: string;
    notnull: number;
    dflt_value: string | null;
  }[];
  const row = columns
    .filter((c) => c.name === "currentWaiverVersion" || (c.notnull && c.dflt_value === null))
    .map((c) => ({
      name: c.name,
      value: c.name === "currentWaiverVersion" ? version : /INT|REAL|BOOL/i.test(c.type) ? 0 : "x",
    }));
  db.prepare(
    `INSERT INTO "OrgSettings" (${row.map((c) => `"${c.name}"`).join(",")}) VALUES (${row.map(() => "?").join(",")})`,
  ).run(...row.map((c) => c.value));
}

const settings = (db: DatabaseSync) =>
  db.prepare(`SELECT "currentWaiverVersion" AS v FROM "OrgSettings"`).all() as { v: string }[];

describe("the release form", () => {
  it("replaces 2026.2 on the live site and keeps the old text", () => {
    const db = migrate((d) => site(d, "2026.2"));
    expect(
      db
        .prepare(
          `SELECT "slug", "title", "html", "version", "published" FROM "ContentPage" WHERE "category" = 'waiver' ORDER BY "slug"`,
        )
        .all(),
    ).toEqual([
      { slug: "waiver", title: waiver.title, html: waiver.html, version: "2027.1", published: 1 },
      { slug: "waiver-2026-2", title: "Old", html: "<p>Old text</p>", version: "2026.2", published: 0 },
    ]);
    expect(settings(db)).toEqual([{ v: "2027.1" }]);
  });

  it("leaves a waiver staff have already replaced alone", () => {
    const db = migrate((d) => site(d, "2027.5"));
    expect(
      db.prepare(`SELECT "slug", "version" FROM "ContentPage" WHERE "category" = 'waiver'`).all(),
    ).toEqual([{ slug: "waiver", version: "2027.5" }]);
    expect(settings(db)).toEqual([{ v: "2027.5" }]);
  });

  it("has nothing in it that only makes sense on paper", () => {
    expect(waiver.html).not.toMatch(/over please|page 2|_{3}/i);
    expect(waiver.html.match(/<p>/g)).toHaveLength(8);
  });
});

describe("waiverText", () => {
  it("is the same text under the same id, and another text under another", async () => {
    const page = { version: "2027.1", title: "Form", html: "<p>One</p>" };
    const a = await waiverText(page, "2027-01-01T00:00:00.000Z");
    const again = await waiverText(page, "2027-02-01T00:00:00.000Z");
    const typo = await waiverText({ ...page, html: "<p>Ones</p>" }, "2027-02-01T00:00:00.000Z");
    expect(again.id).toBe(a.id);
    expect(typo.id).not.toBe(a.id);
    expect(a.id).toMatch(/^2027\.1-[0-9a-f]{20}$/);
  });
});
