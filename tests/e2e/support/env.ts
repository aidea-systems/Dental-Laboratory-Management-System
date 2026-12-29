import { OWNER_SECOND_STEP } from "../../../lib/auth/second-step-switch";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { expect, type Page, type TestInfo } from "@playwright/test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { passSecondStep } from "../../../scripts/lib/second-step.mjs";
import { totpCode } from "../../../scripts/lite/totp.mjs";
import {
  DEMO_ACCOUNTS,
  DEMO_CATALOGUE,
  DEMO_CLINIC,
  DEMO_PASSWORD,
} from "../../../scripts/lite/config.mjs";

export { DEMO_ACCOUNTS, DEMO_CATALOGUE, DEMO_CLINIC, DEMO_PASSWORD };
// Off for the MVP: the owner signs in with the password alone (lib/auth/second-step-switch.ts).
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

// The owner signs in in two steps (Phase 10). The set-up test gives the demo owner a
// device on screen and keeps its key here, where every worker finds it; a code is made
// from the key the way an authenticator app makes it.
const OWNER_SECRET_FILE = path.join("playwright", ".auth", "owner-second-step.json");

export function rememberOwnerSecret(secret: string) {
  mkdirSync(path.dirname(OWNER_SECRET_FILE), { recursive: true });
  writeFileSync(OWNER_SECRET_FILE, JSON.stringify({ secret }));
}

function ownerSecret(): string {
  if (!existsSync(OWNER_SECRET_FILE)) {
    throw new Error("The demo owner has no device yet: the set-up test has not run.");
  }
  return (JSON.parse(readFileSync(OWNER_SECRET_FILE, "utf8")) as { secret: string }).secret;
}

/** The six digits the demo owner's authenticator app shows right now. */
export const ownerCode = () => totpCode(ownerSecret());

/** A code that is certainly not the right one: the right one, plus one. */
export const wrongOwnerCode = () => String((Number(ownerCode()) + 1) % 1_000_000).padStart(6, "0");

/**
 * Signs in over the API, exactly as a hand-written script outside the application would.
 * For the demo owner that is two steps: the password, then a code.
 */
export async function apiSignIn(email: string, password: string): Promise<SupabaseClient> {
  const client = apiClient();
  const { error } = await client.auth.signInWithPassword({ email, password });
  expect(error, `API sign-in for ${email}`).toBeNull();
  if (OWNER_SECOND_STEP && email === DEMO_ACCOUNTS.owner.email) {
    await passSecondStep(client, ownerSecret());
  }
  return client;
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
