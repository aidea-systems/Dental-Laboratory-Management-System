import { expect, test, type Browser } from "@playwright/test";
import {
  apiClient,
  apiSignIn,
  DEMO_ACCOUNTS,
  DEMO_PASSWORD,
  ownerCode,
  OWNER_SECOND_STEP,
  passSecondStepOnScreen,
  signIn,
  wrongOwnerCode,
} from "./support/env";
import { newClinicWithDentist, ownerApi } from "./support/jobs";
import { alertWith } from "./support/screen";

// Phase 10: login rate limits. Five wrong tries for one account from one address, and
// that account waits from that address; a visitor from elsewhere is not kept out, and
// nobody but the server reads or resets the counter.
//
// Every test here comes from a network address of its own (the local server takes the
// address from the header, as the hosting platform's proxy would set it), so the tries
// it wastes are never counted against another test.

const WAIT = /Previše pokušaja\. Pričekajte \d+ minut[aeu] pa pokušajte ponovno\./;

function inventedAddress(): string {
  const part = () => 1 + Math.floor(Math.random() * 250);
  return `10.${part()}.${part()}.${part()}`;
}

async function visitor(browser: Browser, baseURL: string | undefined) {
  const context = await browser.newContext({
    baseURL,
    locale: "hr-HR",
    extraHTTPHeaders: { "x-forwarded-for": inventedAddress() },
  });
  return { context, page: await context.newPage() };
}

test("five wrong passwords, and the account waits from that address only", async ({
  browser,
  baseURL,
}, testInfo) => {
  const dentist = await newClinicWithDentist(await ownerApi(), testInfo);
  const guesser = await visitor(browser, baseURL);

  for (let attempt = 1; attempt <= 5; attempt += 1) {
    await signIn(guesser.page, dentist.email, `kriva-lozinka-${attempt}`);
    await expect(alertWith(guesser.page, "E-pošta ili lozinka nisu točni")).toBeVisible();
  }
  // Now even the right password has to wait, and the answer says for how long.
  await signIn(guesser.page, dentist.email, dentist.password);
  await expect(guesser.page.getByRole("alert").filter({ hasText: WAIT })).toBeVisible();
  await expect(guesser.page).toHaveURL(/\/prijava$/);
  await guesser.page.goto("/doktor");
  await expect(guesser.page).toHaveURL(/\/prijava/);
  // Another account from the same address is not held back by this one's count.
  await signIn(guesser.page, "netko.drugi@lab.test", "kriva-lozinka");
  await expect(alertWith(guesser.page, "E-pošta ili lozinka nisu točni")).toBeVisible();

  // The dentist, from their own address, signs in as always.
  const real = await visitor(browser, baseURL);
  await signIn(real.page, dentist.email, dentist.password);
  await passSecondStepOnScreen(real.page, dentist.email);
  await expect(real.page).toHaveURL(/\/doktor$/);

  await guesser.context.close();
  await real.context.close();
});

test("five wrong codes of the second step, and the owner's code waits from that address", async ({
  browser,
  baseURL,
}) => {
  test.skip(!OWNER_SECOND_STEP, "the owner's second step is switched off");
  const { context, page } = await visitor(browser, baseURL);
  await signIn(page, DEMO_ACCOUNTS.owner.email, DEMO_PASSWORD);
  await expect(page).toHaveURL(/\/dva-koraka$/);

  for (let attempt = 1; attempt <= 5; attempt += 1) {
    await page.getByLabel("Kod iz aplikacije").fill(wrongOwnerCode());
    await page.getByRole("button", { name: "Potvrdi", exact: true }).click();
    await expect(alertWith(page, "Kod nije ispravan ili je istekao")).toBeVisible();
    // The message of the try before must not be taken for this one's.
    await page.reload();
  }
  await page.getByLabel("Kod iz aplikacije").fill(ownerCode());
  await page.getByRole("button", { name: "Potvrdi", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: WAIT })).toBeVisible();
  await page.goto("/vlasnik");
  await expect(page).toHaveURL(/\/dva-koraka$/);
  await context.close();
});

test("the sixth request for a password reset to one address waits", async ({
  browser,
  baseURL,
}) => {
  const { context, page } = await visitor(browser, baseURL);
  const email = `nitko.${Date.now().toString(36)}${Math.floor(Math.random() * 1e6)}@lab.test`;
  for (let request = 1; request <= 5; request += 1) {
    await page.goto("/zaboravljena-lozinka");
    await page.getByLabel("E-pošta").fill(email);
    await page.getByRole("button", { name: "Pošalji poveznicu" }).click();
    await expect(page.getByText("Ako račun s tom e-poštom postoji")).toBeVisible();
  }
  await page.goto("/zaboravljena-lozinka");
  await page.getByLabel("E-pošta").fill(email);
  await page.getByRole("button", { name: "Pošalji poveznicu" }).click();
  await expect(page.getByRole("alert").filter({ hasText: WAIT })).toBeVisible();
  await context.close();
});

test("nobody reads the counter or clears it", async () => {
  const hash = "a".repeat(64);
  const callers = [
    apiClient(),
    await ownerApi(),
    await apiSignIn(DEMO_ACCOUNTS.employee.email, DEMO_PASSWORD),
    await apiSignIn(DEMO_ACCOUNTS.dentist.email, DEMO_PASSWORD),
    await apiSignIn(DEMO_ACCOUNTS.accountant.email, DEMO_PASSWORD),
  ];
  for (const api of callers) {
    const rows = await api.from("login_attempts").select("id").limit(1);
    expect(rows.data ?? []).toEqual([]);
    expect(rows.error?.code).toBe("42501");
    const asked = await api.rpc("login_wait", {
      p_kind: "password",
      p_subject: hash,
      p_origin: hash,
    });
    expect(asked.error?.code).toBe("42501");
    const cleared = await api.rpc("record_login_attempt", {
      p_kind: "password",
      p_subject: hash,
      p_origin: hash,
      p_succeeded: true,
    });
    expect(cleared.error?.code).toBe("42501");
  }
});
