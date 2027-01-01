import { readFileSync } from "node:fs";
import { test, expect, type Page } from "@playwright/test";
import { switchUser } from "./helpers";

/** A picture of the page as a phone shows it, to look at when it changes. */
async function shot(page: Page, name: string, atTheEnd = false) {
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 430, height: 900 });
  // The narrow page wraps the form into more lines, so scroll it again.
  if (atTheEnd) await readToTheEnd(page);
  await page.locator("main").screenshot({
    path: `test-results/pictures/${name}.jpg`,
    type: "jpeg",
    quality: 70,
    style: "header, div.fixed.bottom-0, nextjs-portal { display: none !important; }",
  });
  await page.setViewportSize(size);
}

async function toWaiver(page: Page) {
  await page.goto("/onboarding/profile");
  await switchUser(page, "Avery Brooks");
  await page.getByLabel("First name").fill("Avery");
  await page.getByLabel("Last name").fill("Brooks");
  await page.getByLabel("Phone", { exact: true }).fill("206-555-9999");
  await page.getByLabel("Emergency contact name").fill("Pat Brooks");
  await page.getByLabel("Emergency contact phone").fill("206-555-9998");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.waitForURL(/onboarding\/waiver/);
}

async function openMember(page: Page) {
  await switchUser(page, "Avery Admin");
  const primary = page.getByRole("navigation", { name: "Primary" });
  await primary.getByRole("link", { name: "Admin", exact: true }).click();
  await page.locator("main").getByRole("link", { name: "Members", exact: true }).first().click();
  await page.locator("main").getByRole("link", { name: "Avery Brooks" }).click();
  await expect(page.getByRole("heading", { name: "Under 18" })).toBeVisible();
}

async function readToTheEnd(page: Page) {
  await page.getByRole("region", { name: "Release form" }).evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await expect(page.getByText("You've reached the end.")).toBeVisible();
}

test("an adult reads the release form and signs it", async ({ page }) => {
  await toWaiver(page);
  await shot(page, "1-how-old");
  await page.getByRole("radio", { name: "18 or older" }).check();
  await expect(page.getByRole("heading", { name: "Discover Burien Makerspace Release Form" })).toBeVisible();
  await shot(page, "2-adult");
  await readToTheEnd(page);
  await page.getByLabel("Type your full name").fill("Avery Brooks");
  await page.getByRole("checkbox").check();
  await shot(page, "3-adult-signing", true);
  await page.getByRole("button", { name: "Sign", exact: true }).click();
  await page.waitForURL(/onboarding\/expectations/);
});

test("a teenager sends the form to a parent and waits", async ({ page }) => {
  const sent: unknown[] = [];
  await page.route("**/api/account/parent-waiver", async (route) => {
    sent.push(route.request().postDataJSON());
    await route.fulfill({ json: { ok: true } });
  });
  await toWaiver(page);
  await page.getByRole("radio", { name: "Under 18" }).check();
  await expect(page.getByRole("button", { name: "Sign", exact: true })).toHaveCount(0);
  await page.getByLabel("Your parent or guardian's email").fill("pat@example.com");
  await shot(page, "4-teen");
  await page.getByRole("button", { name: "Email my parent" }).click();
  await expect(page.getByRole("heading", { name: "A parent signs for you" })).toBeVisible();
  await expect(page.locator("main").getByRole("status")).toContainText("We emailed the form to pat@example.com");
  expect(sent).toEqual([{ email: "pat@example.com" }]);
  await shot(page, "5-teen-waiting");
});

test("a failed email says so, and paper still works", async ({ page }) => {
  await page.route("**/api/account/parent-waiver", (route) =>
    route.fulfill({ status: 502, json: { error: "The email could not be sent. Try again in a few minutes." } }),
  );
  await toWaiver(page);
  await page.getByRole("radio", { name: "Under 18" }).check();
  await page.getByLabel("Your parent or guardian's email").fill("pat@example.com");
  await page.getByRole("button", { name: "Email my parent" }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText("could not be sent");
  await expect(page.getByRole("heading", { name: "Or sign on paper" })).toBeVisible();
});

test("staff record a parent's paper form", async ({ page }) => {
  await toWaiver(page);
  await page.getByRole("radio", { name: "Under 18" }).check();
  await page.getByRole("button", { name: "We'll sign on paper" }).click();
  await expect(page.getByRole("heading", { name: "A parent signs for you" })).toBeVisible();

  await openMember(page);
  await page.getByLabel("Parent's name, as signed on paper").fill("Pat Brooks");
  await shot(page, "8-staff");
  await page.getByRole("button", { name: "Paper form received" }).click();
  await expect(page.getByText("A parent has signed the release form")).toBeVisible();
  await expect(page.getByText("Pat Brooks (parent, on paper)")).toBeVisible();
  await page.getByText("Read what was signed").click();
  await expect(page.getByText("GIVING UP IMPORTANT LEGAL RIGHTS")).toBeVisible();
});

test("a parent opens the link and signs", async ({ page }) => {
  const pages = JSON.parse(readFileSync("data/mock/content-pages.json", "utf8")) as {
    slug: string;
    version: string;
    title: string;
    html: string;
  }[];
  const { version, title, html } = pages.find((p) => p.slug === "waiver")!;
  const waiver = { version, title, html };
  let signed: Record<string, unknown> | null = null;
  await page.route("**/api/parent-waiver", async (route) => {
    const body = route.request().postDataJSON() as { token: string; sign?: Record<string, unknown> };
    if (body.token !== "good") {
      await route.fulfill({ status: 404, json: { error: "This link doesn't work any more." } });
      return;
    }
    if (body.sign) signed = body.sign;
    await route.fulfill({
      json: {
        minorName: "Avery Brooks",
        waiver,
        signed: signed
          ? { name: `${String(signed.name)} (parent, online)`, at: "2027-01-01T20:00:00.000Z" }
          : null,
      },
    });
  });
  await page.goto("/parent-waiver?m=u-avery&token=old");
  await expect(page.getByText("This link doesn't work any more.")).toBeVisible();

  await page.goto("/parent-waiver?m=u-avery&token=good");
  await expect(page.getByRole("heading", { name: "Sign for Avery Brooks" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign", exact: true })).toBeDisabled();
  await readToTheEnd(page);
  await page.getByRole("checkbox", { name: /parent or legal guardian/ }).check();
  await page.getByLabel("Your phone number").fill("206-555-9998");
  await page.getByLabel("Type your full name").fill("Pat Brooks");
  await page.getByRole("checkbox", { name: /I have read this form/ }).check();
  await shot(page, "6-parent", true);
  await page.getByRole("button", { name: "Sign", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Signed, thank you" })).toBeVisible();
  expect(signed).toEqual({
    name: "Pat Brooks",
    phone: "206-555-9998",
    guardian: true,
    agreed: true,
    version: "2027.1",
  });
  await shot(page, "7-parent-signed");
});
