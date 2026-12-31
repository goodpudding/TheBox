import { test, expect, type Page } from "@playwright/test";
import { switchUser } from "./helpers";

/** What the site hears from Zeffy: one option where the family's amount is typed. */
async function sellFamilyTotal(page: Page) {
  await page.route("**/api/memberships", (route) =>
    route.fulfill({
      json: {
        source: "zeffy",
        configured: true,
        paymentUrl: null,
        products: [
          {
            id: "mp-family",
            tier: "household_addon",
            name: "Household Add-on – Family total, Monthly",
            summary: "",
            priceCents: 0,
            billingInterval: "monthly",
            shopAccess: true,
            phase: 1,
            visibleOnJoin: true,
            joinable: true,
            highlight: false,
            sortOrder: 10,
            isAddOn: true,
            zeffyUrl: "https://www.zeffy.com/ticketing/example",
          },
        ],
      },
    }),
  );
}

/** A picture of the page as a phone shows it, to look at when it changes. */
async function shot(page: Page, name: string) {
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 430, height: 900 });
  await page.locator("main").screenshot({
    path: `test-results/pictures/${name}.jpg`,
    type: "jpeg",
    quality: 70,
    // The menu bar stays on top of what is under it, and the user switcher only
    // exists in development.
    style: "header, div.fixed.bottom-0, nextjs-portal { display: none !important; }",
  });
  await page.setViewportSize(size);
}

async function addPerson(page: Page, first: string, last: string, community = false) {
  await page.getByLabel("First name").fill(first);
  await page.getByLabel("Last name").fill(last);
  await page.getByLabel("Their own email").fill(`${first.toLowerCase()}@example.com`);
  await page.getByRole("radio", { name: community ? /^Community Rate/ : /^Adult/ }).check();
  await page.getByRole("checkbox", { name: /18 or older/ }).check();
  await page.getByRole("button", { name: "Add to my family" }).click();
  await expect(page.locator("main").getByRole("status")).toContainText(`${first} is on your list.`);
}

test.describe("family", () => {
  test("a member adds everyone at home and sees one amount to pay", async ({ page }) => {
    await sellFamilyTotal(page);
    await page.goto("/family");
    await switchUser(page, "Maya Chen");
    await expect(page.getByRole("heading", { name: "Family", exact: true })).toBeVisible();
    await expect(page.getByText("Teenagers can join on their own at the student price.")).toBeVisible();
    const first = page.locator("main li").first();
    await expect(first).toContainText("Maya Chen");
    await expect(first).toContainText("full price · $40 a month");
    await shot(page, "1-first-person");

    await addPerson(page, "Ana", "Chen");
    await addPerson(page, "Ben", "Chen");
    await addPerson(page, "Cam", "Chen");
    await addPerson(page, "Rosa", "Chen", true);
    await expect(page.getByRole("heading", { name: "$110 a month for the whole family" })).toBeVisible();
    await expect(page.getByText("4 additional people at 50%")).toBeVisible();
    await expect(page.getByText("type $70")).toBeVisible();
    await expect(page.getByRole("link", { name: "Pay $70 a month on Zeffy" })).toHaveAttribute(
      "href",
      "https://www.zeffy.com/ticketing/example",
    );
    await expect(page.getByText("Not paid yet")).toHaveCount(4);
    await shot(page, "2-list-and-amount");

    page.once("dialog", (dialog) => void dialog.accept());
    await page.getByRole("button", { name: "Take Cam off" }).click();
    await expect(page.getByRole("heading", { name: "$90 a month for the whole family" })).toBeVisible();
  });

  test("someone added later waits for the rest, and the others keep their access", async ({ page }) => {
    await sellFamilyTotal(page);
    await page.goto("/family");
    await switchUser(page, "Nova Park");
    await expect(page.getByRole("heading", { name: "$60 a month for the whole family" })).toBeVisible();
    await expect(page.getByText("Everyone is paid for.", { exact: false })).toBeVisible();
    await addPerson(page, "Rosa", "Park", true);
    await expect(page.getByRole("heading", { name: "$70 a month for the whole family" })).toBeVisible();
    const people = page.locator("main li").filter({ hasText: "@example.com" });
    await expect(people.filter({ hasText: "Skye" }).getByText("Paid", { exact: true })).toBeVisible();
    await expect(people.filter({ hasText: "Rosa" }).getByText("Not paid yet")).toBeVisible();
    await expect(page.getByText("type $10")).toBeVisible();
    await shot(page, "3-added-later");
  });

  test("a Maker+ family sees the one credit they share", async ({ page }) => {
    await sellFamilyTotal(page);
    await page.goto("/admin/members");
    await switchUser(page, "Avery Admin");
    await page.locator("main").getByRole("link", { name: "Nova Park" }).click();
    await page.getByLabel("Membership", { exact: true }).selectOption({ label: "Maker Pro" });
    await page.getByRole("button", { name: "Save membership and access" }).click();
    await expect(page.getByText("Saved.")).toBeVisible();
    await page.getByLabel("Amount (USD)").fill("50");
    await page.getByRole("button", { name: "Grant / adjust" }).click();
    await expect(page.locator("main").getByText("$50.00").first()).toBeVisible();

    await switchUser(page, "Nova Park");
    await page
      .getByRole("navigation", { name: "Primary" })
      .getByRole("button", { name: /^You/ })
      .click();
    await page.getByRole("menuitem", { name: "Family" }).click();
    await expect(page.locator("main li").first()).toContainText("Maker+, full price · $75 a month");
    await expect(page.getByText("Shared Maker+ credit: $50.00")).toBeVisible();
    await expect(page.getByRole("heading", { name: "$95 a month for the whole family" })).toBeVisible();
    await shot(page, "4-maker-plus");
  });

  test("someone without a membership of their own can't start one", async ({ page }) => {
    await page.goto("/family");
    await switchUser(page, "Kai Nakamura");
    await expect(page.getByText("You need a running membership of your own first.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Add to my family" })).toHaveCount(0);
  });

  test("the Join page and the menu lead to it", async ({ page }) => {
    await page.goto("/join");
    await switchUser(page, "Maya Chen");
    const card = page.locator("article").filter({ has: page.getByRole("heading", { name: "Family", exact: true }) });
    await expect(card).toContainText("$20 a month, or $10 at the Community Rate");
    await card.getByRole("link", { name: "Add your family" }).click();
    await expect(page).toHaveURL(/\/family$/);
    await page
      .getByRole("navigation", { name: "Primary" })
      .getByRole("button", { name: /^You/ })
      .click();
    await expect(page.getByRole("menuitem", { name: "Family" })).toBeVisible();
  });
});
