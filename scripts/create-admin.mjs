// `npm run setup:admin`: creates a system administrator, the account that opens accounts
// for laboratories and manages all of them (the owner, 2026-12-31). It reads nothing of a
// laboratory's work: no jobs, patients, files or money. There is no other way to become
// one: nobody registers by themselves and nobody is invited as an administrator.
//
// Run it yourself, at your own keyboard. The password is typed without being shown and is
// never written to disk; do not pass it to anybody, and do not paste it into a chat. At
// the first sign-in the administrator sets up the second step (a code from a phone), as
// the owner of a laboratory does.
//
// It needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY, read from .env.local or from
// the environment.
//
// Without a keyboard (a deployment script), pass everything in the environment instead:
// ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD.

import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createAdmin } from "./lib/accounts.mjs";
import { ask } from "./lib/prompt.mjs";

// This account can deactivate every other one, so it gets the longer minimum.
const ADMIN_PASSWORD_MIN_LENGTH = 12;

const NOTHING_CREATED = "Nothing was created.";

/** A reason to stop that is the user's to fix, shown without a stack trace. */
class Stop extends Error {}

async function main() {
  const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const envFile = path.join(projectRoot, ".env.local");
  if (existsSync(envFile)) process.loadEnvFile(envFile);

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secretKey) {
    throw new Stop(
      "NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY are needed.\n" +
        "Copy .env.example to .env.local and fill it in, then run this again.",
    );
  }

  let fullName = process.env.ADMIN_NAME;
  let email = process.env.ADMIN_EMAIL;
  let password = process.env.ADMIN_PASSWORD;

  if (!fullName || !email || !password) {
    if (!process.stdin.isTTY) {
      throw new Stop(
        "No keyboard available. Set ADMIN_NAME, ADMIN_EMAIL and ADMIN_PASSWORD instead.",
      );
    }
    console.log(`\nCreating a system administrator on ${url}\n`);
    fullName = await ask("Full name: ");
    email = await ask("E-mail: ");
    password = await ask(
      `Password (at least ${ADMIN_PASSWORD_MIN_LENGTH} characters, not shown): `,
      { hidden: true },
    );
    const repeated = await ask("Password again: ", { hidden: true });
    if (password !== repeated) {
      throw new Stop(`The two passwords are not the same. ${NOTHING_CREATED}`);
    }
  }

  fullName = fullName.trim();
  email = email.trim().toLowerCase();
  if (!fullName) throw new Stop(`A name is required. ${NOTHING_CREATED}`);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    throw new Stop(`That is not an e-mail address. ${NOTHING_CREATED}`);
  }
  if (password.length < ADMIN_PASSWORD_MIN_LENGTH) {
    throw new Stop(
      `The password needs at least ${ADMIN_PASSWORD_MIN_LENGTH} characters. ${NOTHING_CREATED}`,
    );
  }

  try {
    await createAdmin({ url, secretKey, email, password, fullName });
  } catch (error) {
    const message = String(error?.message ?? error);
    // If the clean-up after a refusal failed, the full message says what was left behind.
    if (error?.leftover) throw new Stop(`The administrator could not be created.\n${message}`);
    if (message.includes("email_exists") || message.includes("already been registered")) {
      throw new Stop(`An account with that e-mail address already exists. ${NOTHING_CREATED}`);
    }
    if (message.includes("bootstrap_admin") || message.includes("PGRST202")) {
      throw new Stop(
        "This database does not know the system administrator yet: its migrations " +
          `(20270122100000 and 20270122110000) have not been applied. ${NOTHING_CREATED}`,
      );
    }
    throw new Stop(`The administrator could not be created.\n${message}`);
  }

  console.log(
    `\nThe system administrator ${email} is ready. Sign in at /prijava: the first time, ` +
      "the application asks you to set up the code from your phone.\n",
  );
}

// The exit code is set and the program is left to end by itself: ending it by force right
// after a network call crashes Node on Windows.
try {
  await main();
} catch (error) {
  if (!(error instanceof Stop)) throw error;
  console.error(`\n${error.message}\n`);
  process.exitCode = 1;
}
