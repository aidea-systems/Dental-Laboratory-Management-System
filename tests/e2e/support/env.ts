import { OWNER_SECOND_STEP } from "../../../lib/auth/second-step-switch";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { expect, type Page, type TestInfo } from "@playwright/test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { finishSignIn } from "../../../scripts/lib/second-step.mjs";
import { liteTotpSecret, totpCode } from "../../../scripts/lite/totp.mjs";
import {
  DEMO_ACCOUNTS,
  DEMO_ADMIN,
  DEMO_CATALOGUE,
  DEMO_CLINIC,
  DEMO_LABORATORY,
  DEMO_PASSWORD,
  DEMO_SECOND_LABORATORY,
} from "../../../scripts/lite/config.mjs";

export { DEMO_ACCOUNTS, DEMO_ADMIN, DEMO_CATALOGUE, DEMO_CLINIC, DEMO_PASSWORD };
/**
 * The stack starts with two laboratories: the one every test works in, and this one,
 * which is empty and has an owner of its own. So nothing in these tests can lean on
 * "the one laboratory there is". A test never changes it; a laboratory a test needs is
 * one it opens itself, as the administrator.
 */
export { DEMO_SECOND_LABORATORY };
/** The name of the laboratory every test works in, as the administrator gave it. */
export { DEMO_LABORATORY };
// On: after the password the owner types a code (lib/auth/second-step-switch.ts).
export { OWNER_SECOND_STEP };

export type DemoRole = keyof typeof DEMO_ACCOUNTS;

/** Set by playwright.config.ts. */
export const supabaseUrl = process.env.E2E_RESOLVED_SUPABASE_URL ?? "";
export const publishableKey = process.env.E2E_RESOLVED_PUBLISHABLE_KEY ?? "";
export const secretKey = process.env.E2E_RESOLVED_SECRET_KEY ?? "";
export const usesLiteStack = process.env.E2E_USES_LITE_STACK === "1";

/** Where each demo account must land after signing in. */
export const HOME: Record<DemoRole, string> = {
  owner: "/vlasnik",
  employee: "/zaposlenik",
  accountant: "/racunovodstvo",
  dentist: "/doktor",
  pending: "/ceka-odobrenje",
};

export const authFile = (role: DemoRole) => `playwright/.auth/${role}.json`;

/** The invented system administrator: where it lands, and its signed-in browser state. */
export const ADMIN_HOME = "/admin";
export const ADMIN_AUTH_FILE = "playwright/.auth/admin.json";

/** An address that cannot exist (.test is reserved) and is different for every test run. */
export function uniqueEmail(prefix: string, testInfo: TestInfo): string {
  const stamp = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
  return `${prefix}.${testInfo.project.name}.${stamp}@lab.test`;
}

/** A name no other test uses: tests run side by side against one database. */
export function uniqueName(prefix: string, testInfo: TestInfo): string {
  const stamp = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
  return `${prefix} ${testInfo.project.name} ${stamp}`;
}

/** A Supabase client like the one any visitor could build from the public key. */
export function apiClient(): SupabaseClient {
  return createClient(supabaseUrl, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

// The owner signs in in two steps (Phase 10), and so do the system administrator and the
// people of a clinic. The set-up test gives each of the shared invented accounts a
// device and keeps its key here, by address, where every worker finds it; a code is made
// from the key the way an authenticator app makes it.
const SECRETS_FILE = path.join("playwright", ".auth", "second-step.json");

function secrets(): Record<string, string> {
  if (!existsSync(SECRETS_FILE)) return {};
  return JSON.parse(readFileSync(SECRETS_FILE, "utf8")) as Record<string, string>;
}

/** Called by the set-up test only, which runs alone: nothing else writes this file. */
export function rememberSecret(email: string, secret: string) {
  mkdirSync(path.dirname(SECRETS_FILE), { recursive: true });
  writeFileSync(SECRETS_FILE, JSON.stringify({ ...secrets(), [email]: secret }));
}

export const rememberOwnerSecret = (secret: string) =>
  rememberSecret(DEMO_ACCOUNTS.owner.email, secret);

function secretOf(email: string): string {
  const secret = secrets()[email];
  if (!secret) throw new Error(`${email} has no device yet: the set-up test has not run.`);
  return secret;
}

// The keys of the devices this worker set up for accounts of its tests' own.
const ownSecrets = new Map<string, string>();

/**
 * The key of the first device of an account of the tests: the one this worker set up,
 * the one the set-up test kept, or the one the local stack gives the first device of an
 * address (it makes its keys from the address, so another worker can find it too).
 */
export function secretFor(email: string): string {
  return ownSecrets.get(email) ?? secrets()[email] ?? liteTotpSecret(email);
}

/** The six digits the demo owner's authenticator app shows right now. */
export const ownerCode = () => totpCode(secretOf(DEMO_ACCOUNTS.owner.email));

/** The same for the invented system administrator. */
export const adminCode = () => totpCode(secretOf(DEMO_ADMIN.email));

/** A code that is certainly not the right one: the right one, plus one. */
export const wrongOwnerCode = () => String((Number(ownerCode()) + 1) % 1_000_000).padStart(6, "0");

/**
 * Signs in over the API, exactly as a hand-written script outside the application would.
 * For an owner, the administrator and a clinic's person that is two steps: the password,
 * then a code. An account of a test's own that has no device yet gets its first one
 * here, which is what that person's first sign-in is.
 */
export async function apiSignIn(email: string, password: string): Promise<SupabaseClient> {
  const client = apiClient();
  const { error } = await client.auth.signInWithPassword({ email, password });
  expect(error, `API sign-in for ${email}`).toBeNull();
  const device = await finishSignIn(client, { secret: secretFor(email), deviceName: "Testovi" });
  if (device?.fresh) ownSecrets.set(email, device.secret);
  return client;
}

/**
 * The second step on screen, after the password, for any account of the tests that signs
 * in in two steps: the code where the account has a device, the whole set-up where it
 * has none yet (a person's first sign-in).
 */
export async function passSecondStepOnScreen(page: Page, email: string) {
  if (!OWNER_SECOND_STEP) return;
  await expect(page).toHaveURL(/\/dva-koraka/);
  const code = page.getByLabel("Kod iz aplikacije");
  const start = page.getByRole("button", { name: "Započni postavljanje" });
  await expect(code.or(start).first()).toBeVisible();
  if (await start.isVisible()) {
    await start.click();
    // What an authenticator app would do with the key: remember it and show a code.
    const secret = (await page.getByTestId("second-step-secret").innerText()).trim();
    ownSecrets.set(email, secret);
    await code.fill(totpCode(secret));
    await page.getByRole("button", { name: "Potvrdi i uključi" }).click();
  } else {
    await code.fill(totpCode(secretFor(email)));
    await page.getByRole("button", { name: "Potvrdi", exact: true }).click();
  }
}

/** The administrator's second step on screen, after the password. */
export async function typeAdminCode(page: Page) {
  if (!OWNER_SECOND_STEP) return;
  await expect(page).toHaveURL(/\/dva-koraka/);
  await page.getByLabel("Kod iz aplikacije").fill(adminCode());
  await page.getByRole("button", { name: "Potvrdi", exact: true }).click();
}

/** The owner's second step on screen, after the password: the code and "Potvrdi". */
export async function typeOwnerCode(page: Page) {
  // Nothing to type while the second step is switched off.
  if (!OWNER_SECOND_STEP) return;
  await expect(page).toHaveURL(/\/dva-koraka/);
  await page.getByLabel("Kod iz aplikacije").fill(ownerCode());
  await page.getByRole("button", { name: "Potvrdi", exact: true }).click();
}

export async function signIn(page: Page, email: string, password: string) {
  await page.goto("/prijava");
  await page.getByLabel("E-pošta").fill(email);
  await page.getByLabel("Lozinka", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Prijavi se" }).click();
}

/**
 * The newest password-reset link sent to an address. The local stack keeps e-mails in
 * memory; a real local Supabase delivers them to Mailpit.
 */
export async function latestRecoveryLink(email: string): Promise<string> {
  if (usesLiteStack) {
    const response = await fetch(`${supabaseUrl}/__lite/outbox`);
    const messages = (await response.json()) as { to: string; type: string; link: string }[];
    const message = messages.filter((item) => item.to === email && item.type === "recovery").at(-1);
    if (!message) throw new Error(`No recovery e-mail for ${email}`);
    return message.link;
  }

  // NOT YET VERIFIED against a real Supabase: written from the Mailpit API documentation.
  const mailpit = process.env.E2E_MAILPIT_URL ?? "http://127.0.0.1:54324";
  const search = await fetch(`${mailpit}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`);
  const found = (await search.json()) as { messages: { ID: string }[] };
  const id = found.messages[0]?.ID;
  if (!id) throw new Error(`No e-mail for ${email} in Mailpit`);
  const message = (await (await fetch(`${mailpit}/api/v1/message/${id}`)).json()) as {
    HTML: string;
  };
  const link = /href="([^"]*\/auth\/confirm[^"]*)"/.exec(message.HTML)?.[1];
  if (!link) throw new Error("The e-mail has no confirmation link");
  return link.replaceAll("&amp;", "&");
}
