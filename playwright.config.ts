import { defineConfig, devices } from "@playwright/test";
import {
  LITE_PORT,
  LITE_PUBLISHABLE_KEY,
  LITE_SECRET_KEY,
  LITE_URL,
} from "./scripts/lite/config.mjs";

const port = Number(process.env.PORT ?? 3000);
const baseURL = `http://127.0.0.1:${port}`;

/**
 * Which back end the tests run against.
 *
 *   default            the Docker-free local stack (`scripts/lite`), started and stopped by
 *                      Playwright. Real Postgres and PostgREST, a stand-in for Supabase Auth.
 *   E2E_SUPABASE_URL   a real Supabase (local with Docker, or a test project). Set it
 *                      together with E2E_SUPABASE_PUBLISHABLE_KEY and E2E_SUPABASE_SECRET_KEY.
 */
const externalSupabase = process.env.E2E_SUPABASE_URL;
const supabaseUrl = externalSupabase ?? LITE_URL;
const publishableKey = externalSupabase
  ? (process.env.E2E_SUPABASE_PUBLISHABLE_KEY ?? "")
  : LITE_PUBLISHABLE_KEY;
const secretKey = externalSupabase ? (process.env.E2E_SUPABASE_SECRET_KEY ?? "") : LITE_SECRET_KEY;

// Read by tests/e2e/support/env.ts.
process.env.E2E_RESOLVED_SUPABASE_URL = supabaseUrl;
process.env.E2E_RESOLVED_PUBLISHABLE_KEY = publishableKey;
process.env.E2E_RESOLVED_SECRET_KEY = secretKey;
process.env.E2E_USES_LITE_STACK = externalSupabase ? "" : "1";

const liteStack = {
  command: `node scripts/lite/stack.mjs --port ${LITE_PORT} --site-url ${baseURL}`,
  url: `${LITE_URL}/__lite/health`,
  timeout: 120_000,
  reuseExistingServer: !process.env.CI,
};

/**
 * End-to-end tests run against a production build, as close to the real thing as possible.
 * From Phase 4 there is one file per SRS demo scenario in tests/e2e.
 *
 * Next.js keeps recently visited pages hidden in the DOM (Cache Components), so always
 * find elements with getByRole, which skips hidden content, or add
 * `.filter({ visible: true })` to other locators.
 */
export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL,
    locale: "hr-HR",
    timezoneId: "Europe/Zagreb",
    trace: "on-first-retry",
  },
  projects: [
    {
      // Creates the invented accounts (if missing) and signs each one in once. The saved
      // sessions are reused by the tests below.
      name: "setup",
      testMatch: /.*\.setup\.ts/,
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "desktop",
      dependencies: ["setup"],
      use: { ...devices["Desktop Chrome"] },
    },
    {
      // Employee screens are designed at 375 px first (BUILD_PHASES 3.4).
      name: "mobile",
      dependencies: ["setup"],
      use: { ...devices["Pixel 7"], viewport: { width: 375, height: 812 } },
    },
  ],
  webServer: [
    ...(externalSupabase ? [] : [liteStack]),
    {
      command: `npm run build && npm run start -- --port ${port}`,
      url: `${baseURL}/prijava`,
      timeout: 180_000,
      reuseExistingServer: !process.env.CI,
      env: {
        // Makes the developer component page (/dev/ui) part of this test build only.
        SHOW_UI_KIT: "1",
        // The partner laboratory's button "Demo" and the page it opens (demo-viewer.spec.ts).
        DEMO_VIEWER: "on",
        DEMO_URL: "/demo",
        // "Pošalji e-poštom" on Računi (invoice-email.spec.ts): the local stack stands in
        // for the e-mail service and keeps what it is handed.
        ...(externalSupabase
          ? {}
          : {
              RESEND_API_URL: `${supabaseUrl}/__lite/resend`,
              RESEND_API_KEY: "lite-local-only",
              EMAIL_FROM: "Dentalni laboratorij <racuni@lab.test>",
            }),
        NEXT_PUBLIC_SUPABASE_URL: supabaseUrl,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: publishableKey,
        SUPABASE_SECRET_KEY: secretKey,
        // Error reports go to the local stack, where a test reads what they hold.
        ...(externalSupabase ? {} : { ERROR_REPORT_URL: `${supabaseUrl}/__lite/reports` }),
      },
    },
  ],
});
