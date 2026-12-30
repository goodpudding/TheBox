import { test, expect } from "@playwright/test";
import { switchUser } from "./helpers";

// Made up. The real code is only ever typed on the live site.
const CODE = "TEST-CODE-1";

test("members see the class code staff set, and lapsed members do not", async ({ page }) => {
  await page.goto("/join");
  await switchUser(page, "Avery Admin");
  await page.goto("/admin/settings");
  const form = page.locator("#member-class-code");
  await form.getByLabel("Code", { exact: true }).fill(CODE);
  await form.getByRole("button", { name: "Save member code" }).click();
  await expect(form.getByRole("status")).toContainText(`Active members now see ${CODE}.`);

  // The fixture UI keeps its data in the page, so go by links, not a reload.
  const card = page.getByRole("region", { name: "Your member discount code" });
  await page.getByRole("link", { name: "Events", exact: true }).first().click();
  await expect(page).toHaveURL(/\/events$/);
  await switchUser(page, "Maya Chen");
  await expect(card).toContainText(CODE);
  await switchUser(page, "Alex Rivera");
  await expect(card).toHaveCount(0);
  await switchUser(page, "Guest");
  await expect(card).toHaveCount(0);

  await switchUser(page, "Maya Chen");
  await page.getByRole("button", { name: /^You/ }).click();
  await page.getByRole("menuitem", { name: "Dashboard" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(card).toContainText(CODE);
});
