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

    // What the page says the application does: the four steps of a job, in their order,
    // each with what the job's history says of it.
    await expect(page.getByRole("heading", { level: 3 })).toHaveText([
      "Upit",
      "Izrada",
      "Isporuka",
      "Naplata",
    ]);
    await expect(page.getByText("Upit je prihvaćen. Posao je započet.")).toBeVisible();
    // The example is said to be one, and it names no patient.
    const example = page.getByRole("figure", { name: "Primjer posla u izradi" });
    await expect(example).toContainText("JOB-0142");
    await expect(example).toContainText("Primjer s izmišljenim podacima.");
    await expect(example).not.toContainText(/pacijent/i);
  });

  test("what a laboratory gets is on the first screen, before any scrolling", async ({ page }) => {
    // The owner, 2026-12-31: a visitor is to see the advantages within five seconds.
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: TITLE })).toBeInViewport({ ratio: 1 });
    const advantages = page.getByRole("list", { name: "Što dobivate" }).getByRole("listitem");
    await expect(advantages).toHaveText([
      /Znate gdje je svaki posao\./,
      /Doktor naručuje i prati sam\./,
      /Materijal i LOT uz svaki posao\./,
      /Računi i dugovanja po ordinaciji\./,
    ]);
    for (const advantage of await advantages.all()) {
      await expect(advantage).toBeInViewport({ ratio: 1 });
    }
    await expect(
      page.getByRole("navigation", { name: "Navigacija stranice" }).getByRole("link", {
        name: "Registracija",
      }),
    ).toBeInViewport({ ratio: 1 });
  });

  test("one job is shown as each of the four roles sees it", async ({ page }) => {
    await page.goto("/");
    const roles = page.getByRole("tablist", { name: "Uloga" });
    const role = (name: string) => roles.getByRole("tab", { name, exact: true });
    const view = page.getByRole("figure", { name: "Primjer: što od posla vidi odabrana uloga" });
    const hidden = view.getByText("Ne vidi", { exact: true });

    // The owner, who is chosen when the page opens, reads every row.
    await expect(role("Vlasnik")).toHaveAttribute("aria-selected", "true");
    await expect(hidden).toHaveCount(0);
    await expect(view).toContainText("Ana Primjer");
    await expect(view).toContainText("420,00 €");

    // An employee: the patient's name (the job is called by it) and no money. (The page
    // was prepared ahead; a press that
    // comes before it has come alive does nothing, so the first one is tried again.)
    await expect(async () => {
      await role("Zaposlenik").click();
      await expect(role("Zaposlenik")).toHaveAttribute("aria-selected", "true", { timeout: 1000 });
    }).toPass();
    await expect(hidden).toHaveCount(2);
    await expect(view).toContainText("Ana Primjer");
    await expect(view).not.toContainText("420,00 €");
    await expect(view).toContainText("Cirkonij, LOT ZR-0817");
    await expect(page.getByText("Cijene, račune, uplate i opis slučaja pacijenta.")).toBeVisible();

    // A doctor: the patient and what is owed, but nobody of the laboratory and no material.
    await role("Doktor").click();
    await expect(view).toContainText("Ana Primjer");
    await expect(view).toContainText("U izradi");
    await expect(view).not.toContainText("Marko T.");
    await expect(view).not.toContainText("LOT ZR-0817");

    // The accountant: the invoice and the clinic's name on it, nothing of the job.
    await role("Računovodstvo").click();
    await expect(hidden).toHaveCount(7);
    await expect(view).toContainText("R1 12/2027, 420,00 €");
    await expect(view).not.toContainText("JOB-0142");

    // The roles are tabs: the arrow keys move between them, round and round.
    await role("Računovodstvo").press("ArrowRight");
    await expect(role("Vlasnik")).toHaveAttribute("aria-selected", "true");
    await expect(role("Vlasnik")).toBeFocused();
    await expect(hidden).toHaveCount(0);
  });

  test("the example of amounts is closed until its button is pressed", async ({ page }) => {
    await page.goto("/");
    const money = page.getByRole("figure", { name: "Primjer: financije jedne ordinacije" });
    const show = money.getByRole("button", { name: "Prikaži iznose" });
    await expect(show).toHaveAttribute("aria-expanded", "false");
    await expect(money.getByText("Zatvoreno", { exact: true })).toHaveCount(3);
    await expect(money).not.toContainText("220,00 €");

    await expect(async () => {
      if (await show.isVisible()) await show.click();
      await expect(money.getByText("220,00 €")).toBeVisible({ timeout: 1000 });
    }).toPass();
    await expect(money.getByText("Zatvoreno", { exact: true })).toHaveCount(0);

    await money.getByRole("button", { name: "Sakrij iznose" }).click();
    await expect(money).not.toContainText("220,00 €");
    await expect(money.getByText("Zatvoreno", { exact: true })).toHaveCount(3);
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
