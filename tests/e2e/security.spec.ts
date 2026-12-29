import { expect, test } from "@playwright/test";
import { authFile, OWNER_SECOND_STEP, supabaseUrl } from "./support/env";

// Phase 10: security headers, and error monitoring without patient data.

const PATIENT = "Ivana Izmišljena";

async function reports(): Promise<Record<string, unknown>[]> {
  const response = await fetch(`${supabaseUrl}/__lite/reports`);
  return ((await response.json()) as string[]).map(
    (body) => JSON.parse(body) as Record<string, unknown>,
  );
}

/**
 * A word no other test has. Letters only: a report has every run of three digits taken
 * out of it, so a marker with digits in it would sometimes not be found again.
 */
function letters(prefix: string): string {
  const random = Array.from({ length: 14 }, () =>
    String.fromCharCode(97 + Math.floor(Math.random() * 26)),
  );
  return prefix + random.join("");
}

test("every answer carries the security headers", async ({ request }) => {
  for (const path of [
    "/prijava",
    "/manifest.webmanifest",
    "/api/verzija",
    "/nema-takve-stranice",
  ]) {
    const response = await request.get(path, { maxRedirects: 0 });
    const headers = response.headers();
    const policy = headers["content-security-policy"] ?? "";
    expect(policy, path).toContain("default-src 'self'");
    expect(policy, path).toContain("frame-ancestors 'none'");
    expect(policy, path).toContain("object-src 'none'");
    expect(policy, path).toContain("form-action 'self'");
    expect(policy, path).not.toContain("unsafe-eval");
    // The one address besides the application's own: its Supabase project.
    expect(policy, path).toContain(`connect-src 'self' ${new URL(supabaseUrl).origin}`);
    expect(headers["x-frame-options"], path).toBe("DENY");
    expect(headers["x-content-type-options"], path).toBe("nosniff");
    expect(headers["referrer-policy"], path).toBe("same-origin");
    expect(headers["strict-transport-security"], path).toContain("max-age=");
    expect(headers["permissions-policy"], path).toContain("camera=()");
  }
  // The service worker keeps its own, stricter policy.
  const worker = await request.get("/sw.js");
  expect(worker.headers()["content-security-policy"]).toBe("default-src 'self'; script-src 'self'");
});

test.describe("signed in", () => {
  test.use({ storageState: authFile("owner") });

  test("the policy blocks nothing the application itself does", async ({ page }) => {
    const blocked: string[] = [];
    page.on("console", (message) => {
      if (/Content Security Policy|Refused to/i.test(message.text())) blocked.push(message.text());
    });
    await page.addInitScript(() => {
      document.addEventListener("securitypolicyviolation", (event) => {
        console.error(`Refused to load ${event.blockedURI} (${event.violatedDirective})`);
      });
    });
    for (const path of [
      "/vlasnik",
      "/vlasnik/poslovi",
      "/vlasnik/materijali",
      "/vlasnik/postavke/izvoz",
      // The QR picture of the second step is a `data:` address (while it is switched on).
      ...(OWNER_SECOND_STEP ? ["/vlasnik/profil/dva-koraka"] : []),
    ]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    }
    expect(blocked).toEqual([]);

    // And it does block what is not the application's: a script from another address.
    const refused = await page.evaluate(
      () =>
        new Promise<string>((resolve) => {
          document.addEventListener("securitypolicyviolation", (event) =>
            resolve(event.violatedDirective),
          );
          const script = document.createElement("script");
          script.src = "https://elsewhere.invalid/script.js";
          document.head.append(script);
        }),
    );
    expect(refused).toContain("script-src");
  });

  test("an error in the browser is reported without anything of the data", async ({ page }) => {
    await page.goto("/vlasnik");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const marker = letters("Proba");
    const sent = page.waitForResponse("**/api/greska");
    await page.evaluate(
      ({ marker, patient }) => {
        setTimeout(() => {
          throw new RangeError(
            `${marker} failed for "${patient}" 3f2b8c1e-1111-4222-8333-444455556666 ana@lab.test`,
          );
        }, 0);
      },
      { marker, patient: PATIENT },
    );
    expect((await sent).status()).toBe(204);

    await expect
      .poll(async () =>
        (await reports()).filter((report) => String(report.message).includes(marker)),
      )
      .toHaveLength(1);
    const report = (await reports()).find((entry) => String(entry.message).includes(marker));
    expect(report).toMatchObject({
      source: "browser",
      name: "RangeError",
      message: `${marker} failed for "[…]" [id] [email]`,
      route: "/vlasnik",
      // The role of who saw it, never who.
      role: "owner",
    });
    const whole = JSON.stringify(report);
    expect(whole).not.toContain("Ivana");
    expect(whole).not.toContain("ana@lab.test");
    expect(whole).not.toContain("3f2b8c1e");
    expect(whole).not.toMatch(/vlasnik@|"email"|"id"|cookie/);
  });
});

test("a visitor who is not signed in cannot file a report", async ({ request }) => {
  const marker = letters("Stranac");
  const response = await request.post("/api/greska", {
    data: { name: "Error", message: marker, stack: [], route: "/prijava", release: "" },
    maxRedirects: 0,
  });
  expect(response.status()).not.toBe(204);
  expect((await reports()).some((report) => String(report.message).includes(marker))).toBe(false);
});
