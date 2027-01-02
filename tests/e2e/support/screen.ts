import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, type Browser, type Locator, type Page } from "@playwright/test";
import { authFile, passSecondStepOnScreen, signIn } from "./env";
import type { OwnDentist, OwnEmployee } from "./jobs";

// What the scenario tests use to find things on a page and to hand files to it.
//
// Next.js keeps the pages visited earlier in the document, hidden, and they hold the same
// words (a status, a clinic name). `getByRole` skips them; every other locator here adds
// `.filter({ visible: true })`.

export const alertWith = (scope: Page | Locator, text: string) =>
  scope.getByRole("alert").filter({ hasText: text });
export const button = (scope: Page | Locator, name: string) =>
  scope.getByRole("button", { name, exact: true });
export const field = (scope: Page | Locator, name: string) =>
  scope.getByRole("textbox", { name, exact: true });
export const choice = (scope: Page | Locator, name: string) =>
  scope.getByRole("combobox", { name, exact: true });
export const heading = (page: Page, name: string | RegExp) =>
  page.getByRole("heading", { level: 1, name });
export const section = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true });
export const dialogNamed = (page: Page, name: string) => page.getByRole("dialog", { name });

/** Text in the main part of the page that is on screen. */
export const shown = (page: Page, text: string | RegExp, exact = true) =>
  page.getByRole("main").getByText(text, { exact }).filter({ visible: true });

/**
 * The link of a job or an inquiry in a list. A job is called by its patient, with the
 * number beside (the owner, 2027-01-01), so the link's name holds the number as a word
 * and goes on after it (the status, the work type). A button or a link that acts on the
 * job ("Završi fazu JOB-0001, Ana Primjer") ends with the number or has a comma after
 * it, and is not the job's link.
 */
export const rowOf = (scope: Page | Locator, number: string) =>
  scope.getByRole("link", {
    name: new RegExp("(?<![\\w-])" + number + "(?![\\d,])(?=\\s+\\S)"),
  });

export const JOB_NUMBER = /^JOB-\d{4,}$/;

/**
 * The number of the job whose page is shown. The title is the patient's name with the
 * number beside it (the owner, 2027-01-01); a job without a patient has the number alone.
 */
export async function shownJobNumber(page: Page): Promise<string> {
  const title = heading(page, /JOB-\d{4,}/);
  await expect(title).toBeVisible();
  return /JOB-\d{4,}/.exec(await title.innerText())?.[0] ?? "";
}
export const NO_SCREEN = "No screen involved: once is enough";

/** Chooses the option whose text contains `text` (a template is listed with its stage count). */
export async function chooseContaining(select: Locator, text: string) {
  const value = await select.locator("option", { hasText: text }).first().getAttribute("value");
  expect(value, `an option containing "${text}"`).toBeTruthy();
  await select.selectOption(value as string);
}

export interface InventedFile {
  name: string;
  mimeType: string;
  buffer: Buffer;
}

/** A file of random bytes. An STL file reaches a browser without a useful type, as here. */
export const invented = (name: string, size: number, mimeType = "application/octet-stream") =>
  ({ name, mimeType, buffer: randomBytes(size) }) satisfies InventedFile;

/** A real picture, one pixel large. Never a real photograph. */
export const ONE_PIXEL_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

/** Presses an "add" button and gives the device's file chooser these files. */
export async function choose(page: Page, opener: Locator, files: InventedFile[]) {
  const chooser = page.waitForEvent("filechooser");
  await opener.click();
  await (await chooser).setFiles(files);
}

/** Presses a download button and reads what the browser saved. */
export async function download(page: Page, opener: Locator) {
  const started = page.waitForEvent("download");
  await opener.click();
  const saved = await started;
  return { name: saved.suggestedFilename(), bytes: await readFile(await saved.path()) };
}

/** A second window, signed in as the laboratory's owner (the shared demo account). */
export async function ownerWindow(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ storageState: authFile("owner") });
  return context.newPage();
}

/** Signs a test's own dentist in on the login page, as a person would. */
export async function signInDentist(page: Page, dentist: OwnDentist) {
  await signIn(page, dentist.email, dentist.password);
  // The people of a clinic sign in in two steps: the password, then a code.
  await passSecondStepOnScreen(page, dentist.email);
  await expect(page).toHaveURL(/\/doktor$/);
}

/** Signs a test's own employee in on the login page: "Moji poslovi" is what they see first. */
export async function signInEmployee(page: Page, employee: OwnEmployee) {
  await signIn(page, employee.email, employee.password);
  await expect(page).toHaveURL(/\/zaposlenik$/);
  await expect(heading(page, "Moji poslovi")).toBeVisible();
}

/** A new window in which nobody is signed in yet. */
export async function freshWindow(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  return context.newPage();
}

/** The item of the main navigation: the bar at the bottom of a phone, the column elsewhere. */
export const navLink = (page: Page, name: string) =>
  page
    .getByRole("navigation", { name: "Glavni izbornik" })
    .getByRole("link", { name, exact: true });

/** The card of a job on an employee's list. */
export const jobCard = (page: Page, number: string) =>
  page
    .getByRole("main")
    .getByRole("listitem")
    .filter({ has: rowOf(page, number) });

/**
 * Searches the owner's list of jobs (or the archive), as a person would: the list is
 * shared by every test and comes in pages, so a test looks for its own job by its number
 * or by a name only it uses.
 */
export async function searchJobs(page: Page, text: string) {
  await page.getByRole("searchbox", { name: "Pretraga" }).fill(text);
  await button(page, "Traži").click();
  await expect(page).toHaveURL(/[?&]q=/);
}

/** The tabs above the owner's lists of jobs: "Popis", "Statusi", "Faze", "Kalendar", "Upiti", "Arhiva". */
export const jobsTab = (page: Page, name: string | RegExp) =>
  page
    .getByRole("navigation", { name: "Poslovi i upiti" })
    .getByRole("link", { name, exact: true });

/** A success message: the toast that confirms an action. */
export const statusWith = (page: Page, text: string) =>
  page.getByRole("status").filter({ hasText: text });
