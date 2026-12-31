import { expect, test } from "@playwright/test";
import { authFile, HOME } from "./support/env";

// The public website at "/" (the owner, 2026-12-31): one page in Croatian that says what
// the platform is, with "Prijava" into the application and "Registracija", which opens a
// message to the contact address because nobody registers by themselves.

const CONTACT = "info@aidea-systems.com";
const TITLE = "Svaki posao laboratorija, od upita do računa.";

test.describe("a visitor who is not signed in", () => {
  test("reads the website, in Croatian, and finds the two buttons", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator("html")).toHaveAttribute("lang", "hr");
    await expect(page).toHaveTitle(
      "Dentalni laboratorij: poslovi, izrada i naplata na jednom mjestu",
    );
    await expect(page.getByRole("heading", { level: 1, name: TITLE })).toBeVisible();

    const nav = page.getByRole("navigation", { name: "Navigacija stranice" });
    await expect(nav.getByRole("link", { name: "Prijava" })).toHaveAttribute("href", "/prijava");
    // "Registracija" registers nobody: it opens the visitor's own mail program.
    await expect(nav.getByRole("link", { name: "Registracija" })).toHaveAttribute(
      "href",
      `mailto:${CONTACT}?subject=${encodeURIComponent("Zahtjev za pristup")}`,
    );
    // The address is also written out, for somebody whose mail program does not open.
    await expect(page.getByText(`Račune otvaramo mi. Pišite nam na ${CONTACT}.`)).toBeVisible();

    // What the page says the application does: the four steps of a job, in their order.
    const steps = page
      .getByRole("listitem")
      .filter({ has: page.getByRole("heading", { level: 3 }) });
    await expect(steps.filter({ hasText: /^01/ })).toContainText("Upit");
    await expect(steps.filter({ hasText: /^04/ })).toContainText("Naplata");
    // The example is said to be one, and it names no patient.
    const example = page.getByRole("figure", { name: "Primjer posla u izradi" });
    await expect(example).toContainText("JOB-0142");
    await expect(example).toContainText("Primjer s izmišljenim podacima.");
    await expect(example).not.toContainText(/pacijent/i);
  });

  test("the page fits a phone and is the one page a search engine may list", async ({ page }) => {
    await page.goto("/");
    // Nothing is wider than the screen (the header's two buttons and the name fit).
    const width = await page.evaluate(() => ({
      page: document.documentElement.scrollWidth,
      screen: document.documentElement.clientWidth,
    }));
    expect(width.page).toBeLessThanOrEqual(width.screen);

    const robots = page.locator('meta[name="robots"]');
    await expect(robots).toHaveAttribute("content", /index/);
    await expect(robots).not.toHaveAttribute("content", /noindex/);

    // Everything else stays out of search engines.
    const file = await page.request.get("/robots.txt");
    expect(file.status()).toBe(200);
    const rules = await file.text();
    expect(rules).toContain("Allow: /$");
    expect(rules).toContain("Disallow: /");
    await page.goto("/prijava");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  });

  test('"Prijava" leads to the login page', async ({ page }) => {
    await page.goto("/");
    await page
      .getByRole("navigation", { name: "Navigacija stranice" })
      .getByRole("link", { name: "Prijava" })
      .click();
    await expect(page).toHaveURL(/\/prijava$/);
    await expect(page.getByRole("heading", { level: 1, name: "Prijava" })).toBeVisible();
  });

  test("the website sets no cookie and asks for nothing of the application", async ({ page }) => {
    const asked: string[] = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/rest/")) {
        asked.push(url.pathname);
      }
    });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: TITLE })).toBeVisible();
    expect(await page.context().cookies()).toEqual([]);
    // The one question every page asks: whether a newer version of the app is out.
    expect(asked.filter((path) => path !== "/api/verzija")).toEqual([]);
  });
});

test.describe("somebody who is signed in", () => {
  test.use({ storageState: authFile("employee") });

  test("is sent from the website to their own home", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(new RegExp(`${HOME.employee}$`));
    await expect(page.getByRole("heading", { level: 1, name: TITLE })).toHaveCount(0);
  });
});
