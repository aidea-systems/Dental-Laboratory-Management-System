// `npm run setup:owner`: creates the laboratory owner. Run it once for each Supabase
// project (local, demo, production). There is no other way to become an owner: public
// registration always creates a dentist who waits for approval, and nobody can be invited
// as owner. The database refuses a second owner.
//
// It needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY, read from .env.local or from
// the environment. The password is typed without being shown and is never written to disk.
//
// Without a keyboard (for example in a deployment script), pass everything in the
// environment instead: OWNER_NAME, OWNER_EMAIL, OWNER_PASSWORD.

import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createOwner } from "./lib/accounts.mjs";
import { ask } from "./lib/prompt.mjs";

// The owner can see everything, so this account gets a longer minimum than the others.
const OWNER_PASSWORD_MIN_LENGTH = 12;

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

  let fullName = process.env.OWNER_NAME;
  let email = process.env.OWNER_EMAIL;
  let password = process.env.OWNER_PASSWORD;

  if (!fullName || !email || !password) {
    if (!process.stdin.isTTY) {
      throw new Stop(
        "No keyboard available. Set OWNER_NAME, OWNER_EMAIL and OWNER_PASSWORD instead.",
      );
    }
    console.log(`\nCreating the laboratory owner on ${url}\n`);
    fullName = await ask("Full name: ");
    email = await ask("E-mail: ");
    password = await ask(
      `Password (at least ${OWNER_PASSWORD_MIN_LENGTH} characters, not shown): `,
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
  if (password.length < OWNER_PASSWORD_MIN_LENGTH) {
    throw new Stop(
      `The password needs at least ${OWNER_PASSWORD_MIN_LENGTH} characters. ${NOTHING_CREATED}`,
    );
  }

  try {
    await createOwner({ url, secretKey, email, password, fullName });
  } catch (error) {
    const message = String(error?.message ?? error);
    // If the clean-up after a refusal failed, the full message says what was left behind.
    if (error?.leftover) throw new Stop(`The owner could not be created.\n${message}`);
    if (message.includes("owner_exists")) {
      throw new Stop(`This laboratory already has an owner. ${NOTHING_CREATED}`);
    }
    if (message.includes("email_exists") || message.includes("already been registered")) {
      throw new Stop(`An account with that e-mail address already exists. ${NOTHING_CREATED}`);
    }
    throw new Stop(`The owner could not be created.\n${message}`);
  }

  console.log(`\nThe owner account for ${email} is ready. Sign in at /prijava.\n`);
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
