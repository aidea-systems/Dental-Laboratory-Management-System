import { expect, request as apiRequest, test } from "@playwright/test";
import { authFile } from "./support/env";
import { button, heading, shown } from "./support/screen";

// Phase 9: "Installable PWA with icon and update handling. Do not cache job data or files
// on the device." (SRS 24).
//
// What a browser can check is checked here: the manifest and the icons, the service worker
// and what it keeps, the page shown without a connection, the notice of a new version and
// the help on the profile page. Putting the application on the home screen of a real
// Android phone and of a real iPhone is done by hand (OWNER_TODO.md).

test.describe("the installed application", () => {
  test("the manifest, the icons, the service worker and the offline page are there for a browser that is not signed in", async ({
    baseURL,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "The same files for every screen");
    const visitor = await apiRequest.newContext({ baseURL });

    const manifest = await visitor.get("/manifest.webmanifest", { maxRedirects: 0 });
    expect(manifest.status()).toBe(200);
    const made = (await manifest.json()) as {
      name: string;
      short_name: string;
      start_url: string;
      display: string;
      lang: string;
      icons: { src: string; sizes: string; type: string; purpose?: string }[];
    };
    expect(made.name).toBe("Dentalni laboratorij");
    expect(made.short_name).toBe("Laboratorij");
    // Where each account is sent on to its home: "/" itself is the public website.
    expect(made.start_url).toBe("/ulaz");
    expect(made.display).toBe("standalone");
    expect(made.lang).toBe("hr");
    expect(made.icons.map((icon) => `${icon.sizes} ${icon.purpose}`)).toEqual([
      "192x192 any",
      "512x512 any",
      "512x512 maskable",
    ]);
    for (const icon of made.icons) {
      const picture = await visitor.get(icon.src, { maxRedirects: 0 });
      expect(picture.status(), icon.src).toBe(200);
      expect(picture.headers()["content-type"], icon.src).toBe("image/png");
    }

    // The service worker: served as a script, never from a cache, with a strict policy.
    const worker = await visitor.get("/sw.js", { maxRedirects: 0 });
    expect(worker.status()).toBe(200);
    expect(worker.headers()["content-type"]).toContain("application/javascript");
    expect(worker.headers()["cache-control"]).toContain("no-store");
    expect(worker.headers()["content-security-policy"]).toBe(
      "default-src 'self'; script-src 'self'",
    );

    const offline = await visitor.get("/offline.html", { maxRedirects: 0 });
    expect(offline.status()).toBe(200);
    expect(await offline.text()).toContain("Nema veze s internetom");

    // Nothing else is open: the version of the build answers signed-in visitors only.
    const version = await visitor.get("/api/verzija", { maxRedirects: 0 });
    expect(version.status()).toBe(307);
    await visitor.dispose();
  });

  test("the login page names the manifest and the icon for an iPhone", async ({ browser }) => {
    const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const page = await context.newPage();
    await page.goto("/prijava");
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
      "href",
      /\/manifest\.webmanifest/,
    );
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
      "href",
      /apple-icon/,
    );
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#0f766e");
    await context.close();
  });

  test.describe("for the owner", () => {
    test.use({ storageState: authFile("owner") });

    test("without a connection the application says so in Croatian, and it has kept nothing of the laboratory on the device", async ({
      page,
      context,
    }) => {
      test.setTimeout(120_000);
      await page.goto("/vlasnik");
      // The service worker is registered by the application and takes the page over.
      await page.evaluate(async () => {
        await navigator.serviceWorker.ready;
      });
      await expect
        .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
        .toBe(true);

      // Use the application: lists, a board, the materials. Whatever is fetched, nothing of
      // it may end up in the device's cache.
      for (const address of [
        "/vlasnik/poslovi",
        "/vlasnik/poslovi/statusi",
        "/vlasnik/materijali",
      ]) {
        await page.goto(address);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      }
      const kept = await page.evaluate(async () => {
        const addresses: string[] = [];
        for (const name of await caches.keys()) {
          const cache = await caches.open(name);
          for (const entry of await cache.keys()) addresses.push(new URL(entry.url).pathname);
        }
        return addresses.sort();
      });
      expect(kept).toEqual(["/icons/icon-192.png", "/offline.html"]);
      // Nothing in the browser's other stores either, beyond what the application itself
      // documents (drafts of text, by account).
      const databases = await page.evaluate(async () =>
        (await indexedDB.databases()).map((database) => database.name),
      );
      expect(databases).toEqual([]);

      // The connection goes: the next page is the offline page, not the browser's error.
      await context.setOffline(true);
      await page.goto("/vlasnik/poslovi").catch(() => {});
      await expect(page.getByRole("heading", { name: "Nema veze s internetom" })).toBeVisible();
      await expect(
        page.getByText("Podaci o poslovima i datoteke ne čuvaju se na uređaju.", { exact: false }),
      ).toBeVisible();

      // It comes back: "Pokušaj ponovno" opens the page that was asked for.
      await context.setOffline(false);
      await page.getByRole("button", { name: "Pokušaj ponovno" }).click();
      await expect(heading(page, "Poslovi")).toBeVisible();
    });
  });

  test.describe("a new version", () => {
    // The answer of the server is replaced below; a service worker would hide the request
    // from the test.
    test.use({ storageState: authFile("employee"), serviceWorkers: "block" });

    test("an open application says that a newer version is running and refreshes when asked, never by itself", async ({
      page,
    }) => {
      // The build that is running: no notice.
      const asked = page.waitForResponse("**/api/verzija");
      await page.goto("/zaposlenik");
      const answer = (await (await asked).json()) as { version: string };
      expect(answer.version).not.toBe("");
      await expect(heading(page, "Moji poslovi")).toBeVisible();
      await expect(page.getByText("Dostupna je nova verzija aplikacije.")).toHaveCount(0);

      // The server now runs something newer.
      await page.route("**/api/verzija", (route) =>
        route.fulfill({ json: { version: `${answer.version}-novija` } }),
      );
      await page.reload();
      const notice = page
        .getByRole("status")
        .filter({ hasText: "Dostupna je nova verzija aplikacije." });
      await expect(notice).toBeVisible();
      // The page under it stays as it is, and can be used.
      await expect(heading(page, "Moji poslovi")).toBeVisible();

      // "Osvježi" loads the page again.
      await Promise.all([page.waitForEvent("load"), button(notice, "Osvježi").click()]);
      await expect(heading(page, "Moji poslovi")).toBeVisible();
    });
  });

  test.describe("the profile page", () => {
    test.use({ storageState: authFile("employee") });

    test("explains how to put the application on the home screen", async ({ page }, testInfo) => {
      await page.goto("/zaposlenik/profil");
      await expect(
        page.getByRole("heading", { name: "Aplikacija na početnom zaslonu" }),
      ).toBeVisible();
      // A browser that offers to install gets a button; otherwise the steps for the device.
      const offer = button(page, "Instaliraj aplikaciju");
      const steps = shown(
        page,
        testInfo.project.name === "mobile" ? /^Na Androidu:/ : /^Na računalu:/,
      );
      await expect(offer.or(steps).first()).toBeVisible();
    });
  });
});
