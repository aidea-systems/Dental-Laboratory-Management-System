import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import {
  apiSignIn,
  authFile,
  DEMO_ACCOUNTS,
  DEMO_PASSWORD,
  secretKey,
  supabaseUrl,
} from "./support/env";

// Phase 10: the log of backups and the alarm.
//
// "Done when: a deliberately failed backup triggers the alert." The backup itself is a
// script (`npm run backup`; `npm run backup:rehearse` makes one, restores it and breaks
// one on purpose). Here: what the owner sees when the script reports a failure, and that
// nobody else sees or writes the log.
//
// The state of the backups is one for the whole laboratory, so the test that changes it
// runs on the desktop project only, and leaves a good backup behind.

/** What the backup script does when it is done: the server's own key, one function. */
function report(status: "ok" | "failed", error?: string) {
  const server = createClient(supabaseUrl, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return server.rpc("record_backup_run", {
    p_started_at: new Date(Date.now() - 60_000).toISOString(),
    p_status: status,
    p_table_count: 39,
    p_row_count: 1500,
    p_file_count: 6,
    p_byte_count: 2_500_000,
    p_destination: "proba: drugi pružatelj",
    p_error: error,
  });
}

test.describe("the owner", () => {
  test.use({ storageState: authFile("owner") });

  test("is told when a backup fails, and no longer when the next one works", async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "one test at a time changes the state");

    const reason = `copying the backup away: proba ${Date.now()}`;
    expect((await report("failed", reason)).error).toBeNull();

    // The alarm is on the first screen the owner sees.
    await page.goto("/vlasnik");
    const alarm = page.getByRole("region", { name: "Sigurnosne kopije" });
    await expect(alarm).toContainText("Posljednja sigurnosna kopija nije uspjela");
    await expect(alarm).toContainText("Javite to osobi koja održava sustav");
    await alarm.getByRole("link", { name: "Otvori sigurnosne kopije" }).click();

    // The log names the failure and its reason.
    await expect(page).toHaveURL(/\/vlasnik\/postavke\/sigurnosne-kopije$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sigurnosne kopije");
    const log = page.getByRole("list", { name: "Dnevnik kopija" });
    const failed = log.getByRole("listitem").filter({ hasText: reason });
    await expect(failed).toContainText("Nije uspjela");
    await expect(failed).toContainText("Odredište: proba: drugi pružatelj");

    // And among the notifications, which lead to the same page.
    await page.goto("/vlasnik/obavijesti");
    const notice = page.getByRole("link", { name: /Sigurnosna kopija nije uspjela/ }).first();
    await expect(notice).toBeVisible();
    await notice.click();
    await expect(page).toHaveURL(/\/vlasnik\/postavke\/sigurnosne-kopije$/);

    // The next backup works: the alarm is off, the failure stays in the log.
    expect((await report("ok")).error).toBeNull();
    await page.reload();
    await expect(page.getByRole("region", { name: "Sigurnosne kopije" })).toContainText(
      "Posljednja kopija je uspjela",
    );
    await expect(log.getByRole("listitem").filter({ hasText: reason })).toHaveCount(1);
    await page.goto("/vlasnik");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Dobar dan");
    await expect(page.getByText("Posljednja sigurnosna kopija nije uspjela")).toHaveCount(0);

    // The page is reached from the settings.
    await page.goto("/vlasnik/postavke");
    await page.getByRole("link", { name: /Sigurnosne kopije/ }).click();
    await expect(page).toHaveURL(/\/vlasnik\/postavke\/sigurnosne-kopije$/);
  });
});

test("nobody else reads the log of backups or writes to it", async ({ browser, baseURL }) => {
  for (const role of ["employee", "dentist", "accountant"] as const) {
    const api = await apiSignIn(DEMO_ACCOUNTS[role].email, DEMO_PASSWORD);
    const rows = await api.from("backup_runs").select("id");
    expect(rows.data ?? [], `${role} reads the log`).toEqual([]);
    const status = await api.rpc("backup_status");
    expect(status.error?.code, `${role} asks for the state`).toBe("42501");
    const forged = await api.rpc("record_backup_run", {
      p_started_at: new Date().toISOString(),
      p_status: "ok",
    });
    expect(forged.error?.code, `${role} reports a backup`).toBe("42501");
    const written = await api
      .from("backup_runs")
      .insert({ started_at: new Date().toISOString(), status: "ok" });
    expect(written.error, `${role} writes the log`).not.toBeNull();
  }

  // The owner reads it but cannot write it either: only the script does.
  const owner = await apiSignIn(DEMO_ACCOUNTS.owner.email, DEMO_PASSWORD);
  const forged = await owner.rpc("record_backup_run", {
    p_started_at: new Date().toISOString(),
    p_status: "ok",
  });
  expect(forged.error?.code).toBe("42501");

  // The page is the owner's.
  const context = await browser.newContext({ baseURL, storageState: authFile("employee") });
  const page = await context.newPage();
  await page.goto("/vlasnik/postavke/sigurnosne-kopije");
  await expect(page).toHaveURL(/\/zaposlenik$/);
  await context.close();
});
