import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.PORT ?? 3000);
const baseURL = `http://127.0.0.1:${port}`;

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
      name: "desktop",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      // Employee screens are designed at 375 px first (BUILD_PHASES 3.4).
      name: "mobile",
      use: { ...devices["Pixel 7"], viewport: { width: 375, height: 812 } },
    },
  ],
  webServer: {
    command: `npm run build && npm run start -- --port ${port}`,
    url: baseURL,
    timeout: 180_000,
    reuseExistingServer: !process.env.CI,
    env: {
      // Makes the developer component page (/dev/ui) part of this test build only.
      SHOW_UI_KIT: "1",
    },
  },
});
