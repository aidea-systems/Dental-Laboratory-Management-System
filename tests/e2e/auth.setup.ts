import { expect, test as setup } from "@playwright/test";
import { seedDemoAccounts } from "../../scripts/lib/accounts.mjs";
import { resetSecondStep } from "../../scripts/lib/second-step.mjs";
import { totpCode } from "../../scripts/lite/totp.mjs";
import {
  authFile,
  DEMO_ACCOUNTS,
  DEMO_CATALOGUE,
  DEMO_CLINIC,
  DEMO_PASSWORD,
  HOME,
  OWNER_SECOND_STEP,
  publishableKey,
  rememberOwnerSecret,
  secretKey,
  signIn,
  supabaseUrl,
  type DemoRole,
} from "./support/env";

// Runs once before the other tests. All accounts are invented (the .test domain cannot
// receive mail).
setup("create the demo accounts and sign each one in", async ({ browser, baseURL }) => {
  setup.setTimeout(120_000);

  // Does nothing when the accounts are already there (the local stack creates them itself).
  await seedDemoAccounts({
    url: supabaseUrl,
    publishableKey,
    secretKey,
    accounts: DEMO_ACCOUNTS,
    password: DEMO_PASSWORD,
    clinicName: DEMO_CLINIC,
    catalogue: DEMO_CATALOGUE,
  });

  // The owner starts every run as an owner who has lost the phone: the recovery script's
  // own function removes the devices (Phase 10, "a recovery procedure"), and the owner
  // sets a new one up on screen below. That is the first sign-in of a new owner too.
  await resetSecondStep({ url: supabaseUrl, secretKey, email: DEMO_ACCOUNTS.owner.email });

  for (const role of Object.keys(DEMO_ACCOUNTS) as DemoRole[]) {
    const context = await browser.newContext({ baseURL });
    const page = await context.newPage();
    await signIn(page, DEMO_ACCOUNTS[role].email, DEMO_PASSWORD);
    if (role === "owner" && OWNER_SECOND_STEP) {
      // The password alone leads to the set-up, and to nothing else.
      await expect(page).toHaveURL(/\/dva-koraka$/);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Prijava u dva koraka");
      await page.goto("/vlasnik");
      await expect(page).toHaveURL(/\/dva-koraka$/);

      await expect(page.getByLabel("Naziv uređaja")).toHaveValue("Mobitel");
      await page.getByRole("button", { name: "Započni postavljanje" }).click();
      await expect(page.getByRole("img", { name: "QR kod za aplikaciju za kodove" })).toBeVisible();
      // What an authenticator app would do with the key: remember it and show a code.
      const secret = (await page.getByTestId("second-step-secret").innerText()).trim();
      rememberOwnerSecret(secret);
      await page.getByLabel("Kod iz aplikacije").fill(totpCode(secret));
      await page.getByRole("button", { name: "Potvrdi i uključi" }).click();
    }
    // "All four roles log in and land on their own home screen" (Phase 1, done when).
    await expect(page, `${role} lands on ${HOME[role]}`).toHaveURL(new RegExp(`${HOME[role]}$`));
    await context.storageState({ path: authFile(role) });
    await context.close();
  }
});
