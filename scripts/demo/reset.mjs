// `npm run demo:reset`: puts a HOSTED demo project back to the demo laboratory of seed.mjs.
//
// On this computer there is nothing to reset: the local stack forgets everything when it
// stops, so `npm run demo` is a clean demo every time.
//
// What it does, in this order, and it stops at the first step that fails:
//   1. reads the project from .env.local and checks that the Supabase CLI is linked to the
//      same one;
//   2. lists every login of the project and REFUSES if one of them is not a demo address
//      (guard.mjs). A project with a real account is a laboratory, not a demo;
//   3. asks a person to type the project's id. There is no flag that skips this;
//   4. removes the files of the private buckets through the Storage API;
//   5. runs `npx supabase db reset --remote`, which empties the database and applies the
//      migrations again. The CLI names its target and asks once more;
//   6. removes the demo logins that are left;
//   7. makes the demo laboratory again.
//
// It destroys everything in that project, which is the point of it. It has no way of
// touching a project other than the one named in .env.local, and it never runs without a
// keyboard.

import { createClient } from "@supabase/supabase-js";
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ask } from "../lib/prompt.mjs";
import { notDemoLogins, projectRefOf, refusal } from "./guard.mjs";
import { seedDemo } from "./seed.mjs";

const BUCKETS = ["clinic-files", "documents", "internal-files", "logos"];
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

/** A reason to stop that is the user's to read, shown without a stack trace. */
class Stop extends Error {}

async function allLogins(admin) {
  const users = [];
  for (let page = 1; ; page += 1) {
    const listed = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (listed.error) throw new Stop(`Could not list the logins: ${listed.error.message}`);
    users.push(...listed.data.users);
    if (listed.data.users.length < 200) return users;
  }
}

/** Every object under a folder of a bucket, folders followed to the bottom. */
async function objectsIn(storage, folder = "") {
  const paths = [];
  for (let offset = 0; ; offset += 1000) {
    const listed = await storage.list(folder, { limit: 1000, offset });
    if (listed.error) throw new Stop(`Could not list the files: ${listed.error.message}`);
    for (const entry of listed.data) {
      const full = folder ? `${folder}/${entry.name}` : entry.name;
      // A folder has no id of its own.
      if (entry.id === null) paths.push(...(await objectsIn(storage, full)));
      else paths.push(full);
    }
    if (listed.data.length < 1000) return paths;
  }
}

async function emptyBuckets(admin) {
  const existing = await admin.storage.listBuckets();
  if (existing.error) throw new Stop(`Could not list the buckets: ${existing.error.message}`);
  let removed = 0;
  for (const bucket of BUCKETS) {
    if (!existing.data.some((row) => row.id === bucket)) continue;
    const storage = admin.storage.from(bucket);
    const paths = await objectsIn(storage);
    for (let index = 0; index < paths.length; index += 100) {
      const gone = await storage.remove(paths.slice(index, index + 100));
      if (gone.error) throw new Stop(`Could not remove files of ${bucket}: ${gone.error.message}`);
    }
    removed += paths.length;
  }
  return removed;
}

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: projectRoot, stdio: "inherit", shell: true });
    child.on("error", reject);
    child.on("exit", (code) => resolve(code ?? 1));
  });
}

async function main() {
  const envFile = path.join(projectRoot, ".env.local");
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!url || !publishableKey || !secretKey) {
    throw new Stop(
      "NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY and SUPABASE_SECRET_KEY " +
        "are needed in .env.local. Nothing was changed.",
    );
  }

  const linkedFile = path.join(projectRoot, "supabase", ".temp", "project-ref");
  const linkedRef = existsSync(linkedFile) ? readFileSync(linkedFile, "utf8") : null;

  // The address is judged before anything is asked of the project.
  const early = refusal({ url, linkedRef, users: [] });
  if (early) throw new Stop(early);

  const admin = createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const users = await allLogins(admin);
  const refused = refusal({ url, linkedRef, users });
  if (refused) throw new Stop(refused);

  const ref = projectRefOf(url);
  if (!process.stdin.isTTY) {
    throw new Stop("A reset is confirmed by a person at a keyboard. Nothing was changed.");
  }
  console.log(
    [
      "",
      `Demo reset of the Supabase project ${ref}`,
      "",
      `  It holds ${users.length} demo ${users.length === 1 ? "login" : "logins"} and no other.`,
      "  EVERYTHING in it will be removed: every table, every file, every login.",
      "  Then the migrations are applied again and the demo laboratory is made.",
      "",
    ].join("\n"),
  );
  const typed = await ask(`Type the project's id (${ref}) to go on, or anything else to stop: `);
  if (typed.trim() !== ref) throw new Stop("Stopped. Nothing was changed.");

  console.log("\n1/4  Removing the files");
  const removed = await emptyBuckets(admin);
  console.log(`     ${removed} removed`);

  console.log("\n2/4  Resetting the database (the Supabase CLI asks once more)\n");
  const code = await run("npx", ["supabase", "db", "reset", "--remote"]);
  if (code !== 0) {
    throw new Stop(
      "The database was not reset (the Supabase CLI stopped). The files of the demo are " +
        "already removed; run this command again to finish.",
    );
  }

  console.log("\n3/4  Removing the demo logins that are left");
  const left = await allLogins(admin);
  // Checked again, one by one: only a demo address is ever deleted.
  if (notDemoLogins(left).length > 0) {
    throw new Stop("A login that is not a demo account appeared during the reset. Stopped.");
  }
  for (const user of left) {
    const gone = await admin.auth.admin.deleteUser(user.id);
    if (gone.error) throw new Stop(`Could not remove ${user.email}: ${gone.error.message}`);
  }
  console.log(`     ${left.length} removed`);

  console.log("\n4/4  Making the demo laboratory");
  const demo = await seedDemo({
    url,
    publishableKey,
    secretKey,
    log: (line) => console.log(`     ${line}`),
  });

  const lines = ["", `The demo is ready: ${demo.jobs} jobs, all invented.`, ""];
  for (const [state, count] of Object.entries(demo.summary.states)) {
    lines.push(`  ${String(count).padStart(2)}  ${state}`);
  }
  lines.push("", "  The accounts (the password is DEMO_PASSWORD in scripts/lite/config.mjs):");
  for (const account of demo.accounts) {
    lines.push(`    ${account.role.padEnd(15)} ${account.email.padEnd(24)} ${account.name}`);
  }
  // Only while the second step is switched on (lib/auth/second-step-switch.ts).
  if (demo.ownerSecondStep.secret) {
    lines.push(
      "",
      "  The owner signs in in two steps. Add this key to an authenticator app (as a new",
      "  account, typed by hand) on the phone of whoever presents the demo:",
      `    ${demo.ownerSecondStep.secret}`,
      "  It belongs to a demo project with invented data only, and it is shown this once.",
    );
    if (demo.clinicSecondSteps.length > 0) {
      lines.push(
        "",
        "  The people of a clinic sign in in two steps too. The key of each, for the same",
        "  authenticator app (one account per address):",
        ...demo.clinicSecondSteps.map(
          (device) => `    ${device.email.padEnd(24)} ${device.secret}`,
        ),
      );
    }
  }
  console.log(lines.join("\n"), "\n");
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
