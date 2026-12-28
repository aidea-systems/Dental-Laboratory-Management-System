// `npm run owner:reset-second-step`: the way back for an owner who has lost every device
// that gives the code of the second step (BUILD_PHASES Phase 10, "a recovery procedure").
//
// It removes the owner's devices with the secret key. The owner's sessions end; at the
// next sign-in the password leads to the set-up of a new device. The password is not
// changed and nothing of the laboratory is touched.
//
// Who may run it: whoever maintains the system and holds the secret key, AFTER making sure
// that it really is the owner who asks (in person, or a call to the number on record: an
// e-mail is not enough, because a stolen mailbox is exactly what the second step is for).
// The whole procedure is in docs/second-step-recovery.md.
//
// It needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY, read from .env.local or from
// the environment, and a person at the keyboard who types the owner's address twice.

import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ask } from "./lib/prompt.mjs";
import { resetSecondStep } from "./lib/second-step.mjs";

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
  if (!process.stdin.isTTY) {
    throw new Stop("This is confirmed by a person at a keyboard. Nothing was changed.");
  }

  console.log(
    [
      "",
      `Removing the owner's devices for the second step on ${url}`,
      "",
      "  Do this only after you have made sure, in person or by a call to the number you",
      "  already have, that it is the owner who asks. The owner will set a new device up",
      "  at the next sign-in. The password stays as it is.",
      "",
    ].join("\n"),
  );
  const email = (await ask("The owner's e-mail address: ")).trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    throw new Stop("That is not an e-mail address. Nothing was changed.");
  }
  const again = (await ask("Type it once more to go on: ")).trim().toLowerCase();
  if (again !== email) throw new Stop("The two addresses differ. Nothing was changed.");

  let result;
  try {
    result = await resetSecondStep({ url, secretKey, email });
  } catch (error) {
    throw new Stop(String(error?.message ?? error));
  }

  if (result.removed === 0) {
    console.log(`\n${result.email} has no device set up. Nothing was changed.\n`);
    return;
  }
  console.log(
    [
      "",
      `Removed ${result.removed} ${result.removed === 1 ? "device" : "devices"} of ${result.email}.`,
      "The owner signs in with the password and sets a new device up straight away.",
      "Write this down in the maintenance log: the date, who asked, how you checked.",
      "",
    ].join("\n"),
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
