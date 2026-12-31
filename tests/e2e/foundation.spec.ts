import { expect, test } from "@playwright/test";

// Phase 0: the project runs, speaks Croatian, and the base components behave in a real
// browser. The SRS demo scenarios get their own files from Phase 4 onward.

test.describe("app shell", () => {
  test("the page where a visitor signs in is in Croatian", async ({ page }) => {
    // Nobody is signed in, so the address that sends each account home leads to the
    // login page. ("/" is the public website: tests/e2e/site.spec.ts.)
    await page.goto("/ulaz");
    await expect(page).toHaveURL(/\/prijava$/);
    await expect(page.locator("html")).toHaveAttribute("lang", "hr");
    await expect(page).toHaveTitle("Prijava · Dentalni laboratorij");
    await expect(page.getByRole("heading", { level: 1, name: "Prijava" })).toBeVisible();
  });

  test("an unknown address shows a Croatian page with a way back", async ({ page }) => {
    // /dev is open to signed-out visitors, so this reaches the not-found page itself.
    const response = await page.goto("/dev/ova-stranica-ne-postoji");
    expect(response?.status()).toBe(404);
    await expect(page.getByText("Stranica ne postoji")).toBeVisible();

    // "The start" for somebody who is not signed in is the website.
    await page.getByRole("link", { name: "Na početnu stranicu" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Svaki posao laboratorija, od upita do računa.",
      }),
    ).toBeVisible();
  });

  test("search engines are told to stay away", async ({ page }) => {
    await page.goto("/prijava");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  });
});

test.describe("base components", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/dev/ui");
    await expect(page.getByRole("heading", { level: 1, name: "UI komponente" })).toBeVisible();
  });

  test("dates and numbers use the Croatian format", async ({ page }) => {
    await expect(page.getByTestId("sample-date")).toHaveText("27.12.2026.");
    await expect(page.getByText("1.234,50 €")).toBeVisible();
    await expect(page.getByText("27.12.2026. 14:05")).toBeVisible();
  });

  test("a decimal comma is accepted and an ambiguous dot is refused", async ({ page }) => {
    const quantity = page.getByRole("textbox", { name: "Količina" });
    await expect(quantity).toHaveValue("2,5");
    await expect(page.getByTestId("decimal-result")).toHaveText("Vrijednost: 2,5 g");

    await quantity.fill("1.500");
    await expect(quantity).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByText("Nije jasno što znači točka u ovom broju.")).toBeVisible();
    await expect(page.getByTestId("decimal-result")).toHaveText("Vrijednost: –");

    await quantity.fill("1500");
    await expect(quantity).not.toHaveAttribute("aria-invalid", "true");
    await expect(page.getByTestId("decimal-result")).toHaveText("Vrijednost: 1.500 g");
  });

  test("touch targets are at least 48 px", async ({ page }) => {
    for (const name of ["Glavna radnja", "Sporedna radnja", "Otvori dijalog"]) {
      const box = await page.getByRole("button", { name, exact: true }).boundingBox();
      expect(box?.height, `button "${name}"`).toBeGreaterThanOrEqual(48);
    }
    for (const name of ["Naziv ordinacije", "Prioritet"]) {
      const control = page.getByLabel(name, { exact: true }).filter({ visible: true });
      const box = await control.boundingBox();
      expect(box?.height, `field "${name}"`).toBeGreaterThanOrEqual(48);
    }
  });

  test("a dialog is truly modal, confirms and closes", async ({ page }) => {
    const opener = page.getByRole("button", { name: "Otvori dijalog" });
    await opener.click();

    const dialog = page.getByRole("dialog", { name: "Arhivirati posao JOB-0001?" });
    await expect(dialog).toBeVisible();
    // :modal means the browser has made the rest of the page inert and trapped focus.
    expect(await dialog.evaluate((element) => element.matches(":modal"))).toBe(true);
    await expect(page.locator("html")).toHaveAttribute("data-modal-open", "true");

    await dialog.getByRole("button", { name: "Arhiviraj posao" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.locator("html")).not.toHaveAttribute("data-modal-open", "true");
    await expect(page.getByRole("status").filter({ hasText: "Posao je arhiviran." })).toBeVisible();
  });

  test("Esc closes a dialog and focus returns to the button that opened it", async ({ page }) => {
    const opener = page.getByRole("button", { name: "Otvori dijalog" });
    await opener.click();
    const dialog = page.getByRole("dialog", { name: "Arhivirati posao JOB-0001?" });
    await expect(dialog).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();

    // It can be opened again after being closed.
    await opener.click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Odustani" }).click();
    await expect(dialog).toBeHidden();
  });

  test("a tap outside closes a dialog", async ({ page }) => {
    await page.getByRole("button", { name: "Otvori dijalog" }).click();
    const dialog = page.getByRole("dialog", { name: "Arhivirati posao JOB-0001?" });
    await expect(dialog).toBeVisible();

    await page.mouse.click(5, 5);
    await expect(dialog).toBeHidden();
  });

  test("a bottom sheet opens, takes input and closes", async ({ page }) => {
    await page.getByRole("button", { name: "Otvori donji panel" }).click();
    const sheet = page.getByRole("dialog", { name: "Završi fazu" });
    await expect(sheet).toBeVisible();

    await sheet.getByRole("textbox", { name: "Napomena o radu" }).fill("Brušenje završeno.");
    await sheet.getByRole("button", { name: "Završi fazu" }).click();

    await expect(sheet).toBeHidden();
    await expect(page.getByRole("status").filter({ hasText: "Faza je završena." })).toBeVisible();
  });

  test("an error message is announced as an alert and can be closed", async ({ page }) => {
    await page.getByRole("button", { name: "Pokaži grešku" }).click();
    const alert = page.getByRole("alert").filter({ hasText: "Spremanje nije uspjelo." });
    await expect(alert).toBeVisible();
    await expect(alert).toContainText("Provjerite vezu i pokušajte ponovno.");

    await alert.getByRole("button", { name: "Zatvori" }).click();
    await expect(alert).toBeHidden();
  });

  test("a loading button cannot be tapped twice", async ({ page }) => {
    const save = page.getByRole("button", { name: "Spremi s čekanjem" });
    await save.click();
    await expect(save).toBeDisabled();
    await expect(page.getByRole("status").filter({ hasText: "Spremljeno." })).toBeVisible();
    await expect(save).toBeEnabled();
  });
});

test.describe("phone layout", () => {
  test("nothing scrolls sideways at 375 px", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile", "phone layout only");
    await page.goto("/dev/ui");
    await expect(page.getByRole("heading", { level: 1, name: "UI komponente" })).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("a bottom sheet sits at the bottom edge of the screen", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile", "phone layout only");
    await page.goto("/dev/ui");
    await page.getByRole("button", { name: "Otvori donji panel" }).click();

    const sheet = page.getByRole("dialog", { name: "Završi fazu" });
    await expect(sheet).toBeVisible();
    // Wait for the slide-up animation to finish before measuring.
    await expect
      .poll(async () => {
        const box = await sheet.boundingBox();
        return box ? Math.round(box.y + box.height) : 0;
      })
      .toBe(812);
    const box = await sheet.boundingBox();
    expect(box?.width).toBe(375);
  });
});
