import { test, expect } from "@playwright/test";
import { switchUser } from "./helpers";

/** The 2nd Wednesday of the month after next, so it is always ahead of us. */
function secondWednesday(): string {
  const now = new Date();
  const first = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 2, 1));
  const day = 8 + ((3 - first.getUTCDay() + 7) % 7);
  return new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), day))
    .toISOString()
    .slice(0, 10);
}

test.describe("staff put events on the Events calendar", () => {
  test("a repeating event shows without a way to sign up, and can be taken off", async ({
    page,
  }) => {
    await page.goto("/join");
    await switchUser(page, "Avery Admin");
    await page.goto("/admin/notices");

    await page.getByRole("button", { name: "Add an event" }).click();
    await page.getByLabel("Title").fill("Knitting circle business meeting");
    await page.getByLabel("Date", { exact: true }).fill(secondWednesday());
    await page.getByLabel("Starts").fill("18:00");
    await page.getByLabel("Ends").fill("17:00");
    await page.getByLabel("Repeats").selectOption({ label: "2nd Wednesday of every month" });
    await page.getByLabel("Note (optional)").fill("The front room is in use.");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "end time" })).toBeVisible();

    await page.getByLabel("Ends").fill("20:00");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("status")).toContainText(
      "Saved Knitting circle business meeting.",
    );

    // The fixture UI keeps its data in the page, so move by links.
    await page.getByRole("link", { name: "Events", exact: true }).first().click();
    await page.getByRole("button", { name: "Notices" }).click();
    await page.getByRole("button", { name: "List", exact: true }).click();
    const rows = page
      .getByRole("listitem")
      .filter({ hasText: "Knitting circle business meeting" });
    await expect(rows.first()).toContainText("6:00 – 8:00 PM");
    await expect(rows.first()).toContainText("The front room is in use.");
    expect(await rows.count()).toBeGreaterThan(1);
    await expect(rows.getByRole("link", { name: /register|sign in/i })).toHaveCount(0);

    // Staff get back to it from the calendar.
    await rows.first().getByRole("link", { name: "Edit event" }).click();
    await expect(page.getByLabel("Title")).toHaveValue("Knitting circle business meeting");
    await page.getByRole("button", { name: "Cancel" }).click();
    page.on("dialog", (dialog) => void dialog.accept());
    await page.getByRole("button", { name: /^Delete Knitting circle/ }).click();
    await expect(page.getByRole("status")).toContainText("Deleted Knitting circle");
  });

  test("the board meeting can be changed, skipped once, and deleted", async ({ page }) => {
    await page.goto("/join");
    await switchUser(page, "Avery Admin");
    await page.goto("/admin/notices");
    page.on("dialog", (dialog) => void dialog.accept());

    await page.getByRole("button", { name: /^Edit Board meeting/ }).click();
    await page.getByLabel("Ends").fill("19:30");
    const dates = page.getByRole("group", { name: "Coming dates" }).getByRole("checkbox");
    await dates.nth(1).uncheck();
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("status")).toContainText("Saved Board meeting.");
    await expect(
      page.getByRole("listitem").filter({ hasText: "Board meeting" }),
    ).toContainText("7:30 PM");

    await page.getByRole("button", { name: /^Edit Board meeting/ }).click();
    await expect(dates.nth(0)).toBeChecked();
    await expect(dates.nth(1)).not.toBeChecked();
    await page.getByRole("button", { name: "Cancel" }).click();

    await page.getByRole("button", { name: /^Delete Board meeting/ }).click();
    await expect(page.getByRole("status")).toContainText("Deleted Board meeting.");
    await expect(page.getByRole("button", { name: /^Edit Board meeting/ })).toHaveCount(0);
  });

  test("a visitor sees no way to add or edit", async ({ page }) => {
    await page.goto("/events");
    await page.getByRole("button", { name: "List", exact: true }).click();
    await expect(page.getByRole("listitem").first()).toBeVisible();
    await expect(page.getByRole("link", { name: /add an event|edit event/i })).toHaveCount(0);
  });
});
