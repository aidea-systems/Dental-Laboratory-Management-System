import { expect, test as setup } from "@playwright/test";
import { seedDemoAccounts } from "../../scripts/lib/accounts.mjs";
import {
  authFile,
  DEMO_ACCOUNTS,
  DEMO_CATALOGUE,
  DEMO_CLINIC,
  DEMO_PASSWORD,
  HOME,
  publishableKey,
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

  for (const role of Object.keys(DEMO_ACCOUNTS) as DemoRole[]) {
    const context = await browser.newContext({ baseURL });
    const page = await context.newPage();
    await signIn(page, DEMO_ACCOUNTS[role].email, DEMO_PASSWORD);
    // "All four roles log in and land on their own home screen" (Phase 1, done when).
    await expect(page, `${role} lands on ${HOME[role]}`).toHaveURL(new RegExp(`${HOME[role]}$`));
    await context.storageState({ path: authFile(role) });
    await context.close();
  }
});
