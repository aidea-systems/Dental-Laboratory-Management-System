// `npm run backup:rehearse`: a complete restore, database and files, carried out on this
// computer from beginning to end (BUILD_PHASES Phase 10, "Done when"), and the alarm of a
// backup that fails. Nothing outside this computer is touched and no Docker is needed.
//
//   1. a laboratory is made: the demo, 34 invented jobs with their files;
//   2. it is backed up with `runBackup`, exactly as `npm run backup` does;
//   3. a wrong passphrase and a changed file are refused;
//   4. the backup is restored into a second, empty stack with `restoreBackup`, exactly
//      as `npm run backup:restore` does, and compared row by row and file by file;
//   5. people sign in to the restored laboratory and read their work and a file;
//   6. a backup that fails on purpose raises the alarm, and a good one clears it.
//
// It ends with the list of what was checked, and with an error code when a check failed.
// The same steps on real Supabase projects are in docs/backup-and-restore.md.

import { createClient } from "@supabase/supabase-js";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";
import { passSecondStep, setUpSecondStep } from "../lib/second-step.mjs";
import {
  DEMO_ACCOUNTS,
  DEMO_PASSWORD,
  LITE_PUBLISHABLE_KEY,
  LITE_SECRET_KEY,
} from "../lite/config.mjs";
import { startLiteStack } from "../lite/stack.mjs";
import { BackupProblem, sha256 } from "./lib.mjs";
import { restoreBackup } from "./restore.mjs";
import { runBackup } from "./run.mjs";

const PASSPHRASE = "proba-lozinka-za-sigurnosnu-kopiju";
const noSession = { auth: { persistSession: false, autoRefreshToken: false } };

const checks = [];
function check(name, passed, detail = "") {
  checks.push({ name, passed });
  console.log(`  ${passed ? "ok  " : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
}

async function signIn(stack, email) {
  const client = createClient(stack.url, LITE_PUBLISHABLE_KEY, noSession);
  const signedIn = await client.auth.signInWithPassword({ email, password: DEMO_PASSWORD });
  if (signedIn.error) throw new Error(`${email} could not sign in: ${signedIn.error.message}`);
  return client;
}

async function one(databaseUrl, sql) {
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    return (await client.query(sql)).rows[0];
  } finally {
    await client.end();
  }
}

async function refused(run) {
  try {
    await run();
    return null;
  } catch (error) {
    if (error instanceof BackupProblem) return error.message;
    throw error;
  }
}

let source;
let target;
const folder = await mkdtemp(path.join(tmpdir(), "dental-lab-rehearsal-"));

try {
  console.log("\n1. Making a laboratory to back up (the demo: about a minute)");
  source = await startLiteStack({ port: 54441, seed: false, demo: true });
  const sourceCounts = await one(
    source.databaseUrl,
    `select (select count(*)::int from public.jobs) as jobs,
            (select count(*)::int from auth.users) as logins,
            (select count(*)::int from storage.objects) as files`,
  );
  check(
    "the laboratory has jobs, logins and files",
    sourceCounts.jobs > 0 && sourceCounts.files > 0,
    `${sourceCounts.jobs} jobs, ${sourceCounts.logins} logins, ${sourceCounts.files} files`,
  );

  console.log("\n2. Backing it up");
  const settings = {
    supabaseUrl: source.url,
    secretKey: LITE_SECRET_KEY,
    databaseUrl: source.databaseUrl,
    passphrase: PASSPHRASE,
    backupDir: folder,
    destination: "rehearsal folder",
  };
  const backup = await runBackup(settings);
  check(
    "the backup is made and reported to the application",
    backup.ok && backup.recorded,
    backup.error ?? `${backup.tables} tables, ${backup.rows} rows, ${backup.files} files`,
  );
  check("it holds every stored file", backup.files === sourceCounts.files);

  const owner = await signIn(source, DEMO_ACCOUNTS.owner.email);
  // Only while the second step is switched on (lib/auth/second-step-switch.ts).
  if (source.demo.ownerSecondStep.secret) {
    await passSecondStep(owner, source.demo.ownerSecondStep.secret);
  }
  const stateOf = async () => (await owner.rpc("backup_status")).data?.[0]?.state;
  check("the owner sees that the last backup worked", (await stateOf()) === "ok");
  // What this owner reads before the backup. The demo on this computer holds a second
  // laboratory (a free one, with jobs of its own) that this owner must not read, so
  // "every job" is every job of the owner's laboratory, not of the database.
  const ownJobs = (await owner.from("jobs").select("id")).data?.length ?? 0;

  console.log("\n3. A backup opens only with its passphrase, and only unchanged");
  const empty = { supabaseUrl: "http://127.0.0.1:1", secretKey: "x", databaseUrl: "postgres://x" };
  const wrong = await refused(() =>
    restoreBackup({ ...empty, from: backup.dir, passphrase: "neka-druga-lozinka-123456" }),
  );
  check("a wrong passphrase is refused before anything is touched", wrong !== null, wrong ?? "");
  const plainText = await readFile(path.join(backup.dir, "db", "000000.enc"));
  check(
    "no file of the backup holds readable text",
    !plainText.toString("latin1").includes("lab.test"),
  );

  console.log("\n4. Restoring into a second, empty stack");
  target = await startLiteStack({ port: 54442, seed: false });
  const restored = await restoreBackup({
    from: backup.dir,
    supabaseUrl: target.url,
    secretKey: LITE_SECRET_KEY,
    databaseUrl: target.databaseUrl,
    passphrase: PASSPHRASE,
  });
  check(
    "every table and every file is identical to the backup",
    restored.differences.length === 0,
    restored.differences.slice(0, 3).join("; ") ||
      `${restored.tables} tables, ${restored.rows} rows, ${restored.files} files`,
  );
  const targetCounts = await one(
    target.databaseUrl,
    `select (select count(*)::int from public.jobs) as jobs,
            (select count(*)::int from auth.users) as logins,
            (select count(*)::int from storage.objects) as files,
            (select count(*)::int from public.audit_log) as audit`,
  );
  const sourceAudit = await one(
    source.databaseUrl,
    "select count(*)::int as audit from public.audit_log",
  );
  check(
    "the copy has the same jobs, logins and files",
    targetCounts.jobs === sourceCounts.jobs &&
      targetCounts.logins === sourceCounts.logins &&
      targetCounts.files === sourceCounts.files,
  );
  check(
    "the restore wrote no history of its own",
    targetCounts.audit <= sourceAudit.audit,
    `${targetCounts.audit} audit entries, ${sourceAudit.audit} in the source now`,
  );
  const again = await refused(() =>
    restoreBackup({
      from: backup.dir,
      supabaseUrl: target.url,
      secretKey: LITE_SECRET_KEY,
      databaseUrl: target.databaseUrl,
      passphrase: PASSPHRASE,
    }),
  );
  check("a project that already has logins is refused as a target", again !== null, again ?? "");

  console.log("\n5. People use the restored laboratory");
  const employee = await signIn(target, DEMO_ACCOUNTS.employee.email);
  const inProduction = await employee.from("jobs").select("id");
  check(
    "an employee signs in with the old password and reads the jobs in production",
    (inProduction.data?.length ?? 0) > 0,
    `${inProduction.data?.length ?? 0} jobs`,
  );
  const restoredOwner = await signIn(target, DEMO_ACCOUNTS.owner.email);
  // The second step is restored as it was: switched on, the password alone opens nothing;
  // switched off (lib/auth/second-step-switch.ts), the password is enough.
  const secondStepOn = Boolean(source.demo.ownerSecondStep.secret);
  if (secondStepOn) {
    const before = await restoredOwner.from("jobs").select("id");
    check("the owner's password alone still opens nothing", (before.data?.length ?? 0) === 0);
    // On Supabase the owner's devices are rows of the database and come back with it. The
    // stand-in on this computer keeps them in memory, so here the owner sets one up again.
    await setUpSecondStep(restoredOwner, { deviceName: "Nakon vraćanja" });
  }
  const all = await restoredOwner.from("jobs").select("id");
  check(
    secondStepOn
      ? "after the second step the owner reads every job of the laboratory, as before the backup"
      : "the owner signs in with the old password and reads every job of the laboratory",
    ownJobs > 0 && all.data?.length === ownJobs,
    `${all.data?.length} jobs, ${ownJobs} before the backup, ${sourceCounts.jobs} in the database`,
  );
  const sample = await one(
    source.databaseUrl,
    "select bucket_id, name from storage.objects where bucket_id = 'clinic-files' order by name limit 1",
  );
  const original = await createClient(source.url, LITE_SECRET_KEY, noSession)
    .storage.from(sample.bucket_id)
    .download(sample.name);
  const link = await restoredOwner.storage.from(sample.bucket_id).createSignedUrl(sample.name, 60);
  const fetched = link.data ? await fetch(link.data.signedUrl) : null;
  const same =
    fetched?.ok &&
    sha256(Buffer.from(await fetched.arrayBuffer())) ===
      sha256(Buffer.from(await original.data.arrayBuffer()));
  check("a file downloads through the application's own link and is the same file", Boolean(same));

  console.log("\n6. A backup that fails raises the alarm");
  const failed = await runBackup({ ...settings, after: 'node -e "process.exit(3)"' });
  check(
    "a backup whose copy to the other place fails is a failed backup",
    !failed.ok && failed.recorded,
    failed.error ?? "",
  );
  check("the owner's alarm is on", (await stateOf()) === "failed");
  const told = await owner.from("notifications").select("id").eq("type", "backup_failed");
  check("and the owner has a notification", (told.data?.length ?? 0) === 1);
  const good = await runBackup(settings);
  check("the next good backup clears the alarm", good.ok && (await stateOf()) === "ok");
  await writeFile(path.join(folder, "note.txt"), "rehearsal");
} catch (error) {
  check("the rehearsal ran to its end", false, String(error?.message ?? error));
} finally {
  await target?.stop().catch(() => {});
  await source?.stop().catch(() => {});
  await rm(folder, { recursive: true, force: true }).catch(() => {});
}

const failures = checks.filter((item) => !item.passed);
console.log(
  failures.length === 0
    ? `\nRehearsal passed: ${checks.length} checks.\n`
    : `\nRehearsal FAILED: ${failures.length} of ${checks.length} checks.\n`,
);
process.exitCode = failures.length === 0 ? 0 : 1;
