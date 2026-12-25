import { test, expect } from "@playwright/test";
import { switchUser } from "./helpers";

// 9 AM on Nov 4: the fixture classes for November are ahead.
const NOW = new Date("2026-11-04T09:00:00-08:00");

test.describe("the home page for a visitor", () => {
  test("lists the next classes with a way to sign up, and leads to all of them", async ({
    page,
  }) => {
    await page.clock.install({ time: NOW });
    await page.goto("/");
    const section = page.locator("section").filter({ hasText: "Coming up next" });
    await expect(section.getByRole("heading", { level: 3 }).first()).toBeVisible({
      timeout: 15_000,
    });
    expect(await section.getByRole("heading", { level: 3 }).count()).toBeGreaterThan(2);
    await expect(section.getByRole("link", { name: /^sign (up|in)/i }).first()).toBeVisible();
    await section.getByRole("link", { name: "See all classes and events" }).click();
    await expect(page).toHaveURL(/\/events$/);
  });

  test("shows a promotion staff add, until they hide it", async ({ page }) => {
    await page.goto("/join");
    await switchUser(page, "Avery Admin");
    await page.goto("/admin/promotions");
    await page.getByRole("button", { name: "Add a promotion" }).click();
    await page.getByLabel("What it promotes").selectOption({ label: "Any page" });
    await page.getByLabel("Title").fill("Spring open house");
    await page.getByLabel("Link", { exact: true }).fill("/sale");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("status")).toContainText("Saved Spring open house.");
    const cards = page.getByRole("list", { name: "Featured" });
    await expect(cards).toContainText("Spring open house");
    await expect(
      cards.getByRole("link", { name: "See details: Spring open house" }),
    ).toHaveAttribute("href", "/sale");

    await page.getByRole("button", { name: "Hide Spring open house" }).click();
    await expect(page.getByRole("status")).toContainText("Hid Spring open house.");
    await expect(cards.filter({ hasText: "Spring open house" })).toHaveCount(0);
  });
});

test.describe("the events page on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("starts with the list, not the month grid", async ({ page }) => {
    await page.clock.install({ time: NOW });
    await page.goto("/events");
    await expect(page.getByRole("button", { name: "List", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByRole("listitem").first()).toBeVisible();
  });
});
