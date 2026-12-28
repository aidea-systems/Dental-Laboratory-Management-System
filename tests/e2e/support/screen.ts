import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect, type Browser, type Locator, type Page } from "@playwright/test";
import { authFile, signIn } from "./env";
import type { OwnDentist } from "./jobs";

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

/** The link of a job or an inquiry in a list: its name begins with the number. */
export const rowOf = (scope: Page | Locator, number: string) =>
  scope.getByRole("link", { name: new RegExp("^" + number + "(?!\\d)") });

export const JOB_NUMBER = /^JOB-\d{4,}$/;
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
  await expect(page).toHaveURL(/\/doktor$/);
}
