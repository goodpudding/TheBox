import { test, expect } from "@playwright/test";
import { switchUser } from "./helpers";

test("a teenager waits until staff record the parent's paper waiver", async ({ page }) => {
  await page.goto("/onboarding/profile");
  await switchUser(page, "Avery Brooks");
  await page.getByLabel("First name").fill("Avery");
  await page.getByLabel("Last name").fill("Brooks");
  await page.getByLabel("Phone", { exact: true }).fill("206-555-9999");
  await page.getByLabel("Emergency contact name").fill("Pat Brooks");
  await page.getByLabel("Emergency contact phone").fill("206-555-9998");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.waitForURL(/onboarding\/waiver/);
  await page.getByRole("radio", { name: "Under 18" }).check();
  await expect(page.getByRole("button", { name: "Sign waiver" })).toHaveCount(0);
  await page.getByRole("button", { name: "I'm under 18, continue" }).click();
  await expect(page.getByRole("heading", { name: "A parent signs for you" })).toBeVisible();

  await switchUser(page, "Avery Admin");
  const primary = page.getByRole("navigation", { name: "Primary" });
  await primary.getByRole("link", { name: "Admin", exact: true }).click();
  await page.locator("main").getByRole("link", { name: "Members", exact: true }).first().click();
  await page.locator("main").getByRole("link", { name: "Avery Brooks" }).click();
  await expect(page.getByRole("heading", { name: "Under 18" })).toBeVisible();
  await page.getByLabel("Parent's name, as signed").fill("Pat Brooks");
  await page.getByRole("button", { name: "Parent's waiver received" }).click();
  await expect(page.getByText("The parent's paper waiver is recorded")).toBeVisible();
  await expect(page.getByText("Pat Brooks (parent, on paper)")).toBeVisible();
});
