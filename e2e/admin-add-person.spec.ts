import { test, expect } from "@playwright/test";
import { switchUser } from "./helpers";

test.describe("Admin → Members, Add a person", () => {
  test("an admin adds another admin, who opens the admin pages without onboarding", async ({
    page,
  }) => {
    await page.goto("/join");
    await switchUser(page, "Avery Admin");
    await page.getByRole("link", { name: "Admin", exact: true }).click();
    await page.getByRole("button", { name: "Add a person" }).click();

    const form = page.getByRole("form", { name: "Add a person" });
    await form.getByLabel("First name").fill("Pat");
    await form.getByLabel("Last name").fill("Rivera");
    await form.getByLabel("Email").fill("Pat.Rivera@example.com");
    await form.getByLabel("Role").selectOption("admin");
    await form.getByRole("button", { name: "Add person" }).click();
    await expect(form.getByRole("status")).toContainText("Added Pat Rivera (admin).");

    const row = page.getByRole("row").filter({ hasText: "pat.rivera@example.com" });
    await expect(row).toContainText("admin");
    await expect(row).toContainText("active");

    // The same email again is refused.
    await form.getByLabel("First name").fill("Pat");
    await form.getByLabel("Email").fill("pat.rivera@example.com");
    await form.getByRole("button", { name: "Add person" }).click();
    await expect(form.getByRole("alert")).toContainText("already belongs to Pat Rivera");

    // Pat has no profile, waiver or expectations on file. A member in that
    // state is sent to onboarding; an admin gets the page they asked for.
    await switchUser(page, "Pat Rivera");
    await page.getByRole("link", { name: "Admin", exact: true }).click();
    await expect(page.getByRole("button", { name: "Add a person" })).toBeVisible();
    await page.getByRole("banner").getByRole("link", { name: "Discover Burien" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Pat");
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test("an admin reads the sign-in email before it goes, and staff cannot send one", async ({
    page,
  }) => {
    await page.goto("/join");
    await switchUser(page, "Avery Admin");
    await page.getByRole("link", { name: "Admin", exact: true }).click();
    await page.getByRole("link", { name: "Sam Stafford" }).click();
    await page.getByRole("button", { name: "Email a sign-in link" }).click();
    const form = page.getByRole("form", { name: "Email a sign-in link" });
    await expect(form.getByLabel("Message")).toHaveValue(/^Hi Sam,[\s\S]*admin pages[\s\S]*Avery$/);
    await form.getByRole("button", { name: "Cancel" }).click();

    await switchUser(page, "Sam Stafford");
    await expect(page.getByRole("heading", { name: "Membership and access" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Email a sign-in link" })).toHaveCount(0);
  });

  test("opening an emailed link waits for the person to press Sign in", async ({ page }) => {
    let used = 0;
    await page.route("**/api/auth/callback/email**", (route) => {
      used += 1;
      return route.fulfill({ status: 200, contentType: "text/html", body: "signed in" });
    });
    await page.goto("/login/link?next=%2Fadmin%2Fmembers&token=abc&email=pat%40example.com");
    await expect(page.getByText("sign in as pat@example.com")).toBeVisible();
    expect(used).toBe(0);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByText("signed in")).toBeVisible();
    expect(used).toBe(1);

    await page.goto("/login/link?token=abc");
    await expect(page.getByRole("heading", { name: "This link is not complete" })).toBeVisible();
  });

  test("staff do not see the form", async ({ page }) => {
    await page.goto("/join");
    await switchUser(page, "Sam Stafford");
    await page.goto("/admin/members");
    await expect(page.getByLabel("Search")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("button", { name: "Add a person" })).toHaveCount(0);
  });
});
