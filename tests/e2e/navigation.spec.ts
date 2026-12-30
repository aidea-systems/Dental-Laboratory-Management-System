import { expect, test } from "@playwright/test";
import { authFile } from "./support/env";

// A click is answered at once (the owner's words of 2026-12-30: "when i click on
// navigations everything is really slow"). The pressed item of the menu is drawn as the
// current one, a bar runs along the top and the old page fades; all three go away when
// the new page is there. The answer of the server is held here, so "at once" is seen and
// not hoped for.

test.describe("moving between pages", () => {
  // A held request is hidden from the test once the service worker controls the page.
  test.use({ storageState: authFile("owner"), serviceWorkers: "block" });

  test("a click shows at once that it worked, and the signs go away when the page is there", async ({
    page,
  }) => {
    await page.goto("/vlasnik");
    const link = page
      .getByRole("navigation")
      .getByRole("link", { name: "Ordinacije", exact: true });
    await expect(link).toBeVisible();
    await expect(link).not.toHaveAttribute("data-active", "true");

    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(/\/vlasnik\/ordinacije(\?.*)?$/, async (route) => {
      await held;
      await route.continue();
    });

    await link.click();

    // The server has not answered, and the person already sees that the press worked.
    await expect(page.locator("html")).toHaveAttribute("data-navigating", "true");
    await expect(page.getByTestId("navigation-progress")).toBeVisible();
    await expect(link).toHaveAttribute("data-active", "true");
    // Only the look: what a screen reader is told still follows the address.
    await expect(link).not.toHaveAttribute("aria-current", "page");
    expect(new URL(page.url()).pathname).toBe("/vlasnik");

    release();

    await expect(page).toHaveURL(/\/vlasnik\/ordinacije$/);
    await expect(page.getByRole("heading", { level: 1, name: "Ordinacije" })).toBeVisible();
    await expect(page.locator('html[data-navigating="true"]')).toHaveCount(0);
    await expect(page.getByTestId("navigation-progress")).toHaveCount(0);
    await expect(link).toHaveAttribute("aria-current", "page");
    await expect(link).toHaveAttribute("data-active", "true");
  });
});
