import path from "node:path";
import { test, expect } from "@playwright/test";
import { switchUser } from "./helpers";

const PICTURE = path.join(process.cwd(), "public/images/promotions/dog-and-cat-neon-sign.jpg");

test.describe("staff add photos to classes and events", () => {
  test("a class photo shows on the class and the Events page, and can be removed", async ({
    page,
  }) => {
    await page.goto("/join");
    await switchUser(page, "Avery Admin");
    // The fixture UI keeps its data in the page, so move by links.
    await page.getByRole("link", { name: "Events", exact: true }).first().click();
    await page.getByRole("button", { name: "List", exact: true }).click();
    await page.getByRole("link", { name: "Add photos →" }).first().click();

    await page.getByLabel("Add photos").setInputFiles([PICTURE]);
    await expect(page.getByRole("status").filter({ hasText: "Photos saved." })).toBeVisible();
    await page.getByLabel(/What photo 1 shows/).fill("Two finished neon signs");
    await page.getByLabel(/What photo 1 shows/).blur();
    const picture = page.getByRole("img", { name: "Two finished neon signs" });
    await expect(picture).toBeVisible();

    await page.getByRole("link", { name: /View the public page/ }).click();
    await expect(page.getByRole("list", { name: /^Photos of/ }).getByRole("img")).toHaveCount(1);
    await page.getByRole("link", { name: "Events", exact: true }).first().click();
    await expect(page.getByRole("heading", { name: "See what’s coming up" })).toBeVisible();
    await expect(picture.first()).toBeVisible();
    expect(
      await picture.first().evaluate((img: HTMLImageElement) => img.naturalWidth),
    ).toBeGreaterThan(0);

    await page.getByRole("button", { name: "List", exact: true }).click();
    await page.getByRole("link", { name: "Edit class and photos →" }).first().click();
    await page.getByRole("button", { name: "Remove photo 1" }).click();
    await expect(picture).toHaveCount(0);
  });

  test("a new calendar event is saved together with its photo", async ({ page }) => {
    await page.goto("/join");
    await switchUser(page, "Avery Admin");
    await page.goto("/admin/notices?new");
    await page.getByLabel("Title").fill("Maker market");
    const soon = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    await page.getByLabel("Date", { exact: true }).fill(soon);
    await page.getByLabel("Add photos").setInputFiles([PICTURE]);
    await expect(page.getByRole("button", { name: "Remove photo 1" })).toBeVisible();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("Saved Maker market.");

    await page.getByRole("link", { name: "Events", exact: true }).first().click();
    await expect(page.getByRole("img", { name: "Maker market" }).first()).toBeVisible();
  });
});
