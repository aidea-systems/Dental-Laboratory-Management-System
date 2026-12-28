// `npm run backup`: one backup of the laboratory, database and files (BUILD_PHASES
// Phase 10, SRS 23.1). Meant to run every day on a schedule, outside the application
// (.github/workflows/backup.yml), and by hand whenever somebody wants one.
//
// It reads every table of the application and every stored file, encrypts them with the
// passphrase and writes them into a new folder under BACKUP_DIR. Then it runs
// BACKUP_AFTER, the command that copies the folder to another provider or account. Last,
// it tells the application what happened (`record_backup_run`): the owner sees the log,
// and an alarm when a backup failed or when none has come for longer than a day.
//
// Nothing is changed in the laboratory's data: the database is read in one read-only
// transaction (a single moment in time), and files are only downloaded.
//
// Environment (from .env.local, or from the scheduler's secrets):
//   NEXT_PUBLIC_SUPABASE_URL   the project
//   SUPABASE_SECRET_KEY        its secret key: downloads the files, reports the run
//   BACKUP_DATABASE_URL        the direct Postgres address of the same project
//   BACKUP_PASSPHRASE          at least 20 characters. Without it no backup can be opened:
//                              keep it where the backups are NOT kept
//   BACKUP_DIR                 the folder that receives the backup
//   BACKUP_AFTER               optional: a command run after the folder is written, with
//                              {dir} replaced by its path, e.g.
//                              rclone copy {dir} offsite:lab-backup/{name}
//   BACKUP_DESTINATION         optional: what the log calls the place, e.g. "Backblaze B2"

import { createClient } from "@supabase/supabase-js";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import {
  BackupProblem,
  columnsOf,
  deriveKey,
  encrypt,
  header,
  hostOf,
  listSequences,
  listStoredFiles,
  listTables,
  newSalt,
  number,
  prepareSession,
  readTable,
  sha256,
  tableChecksum,
} from "./lib.mjs";

const noSession = { auth: { persistSession: false, autoRefreshToken: false } };

function stamp(date) {
  return date
    .toISOString()
    .replace(/\.\d+Z$/, "Z")
    .replaceAll(":", "-");
}

/** Runs a shell command; resolves with its exit code. Its output goes to the terminal. */
function runCommand(command) {
  return new Promise((resolve) => {
    const child = spawn(command, { shell: true, stdio: "inherit" });
    child.on("error", () => resolve(-1));
    child.on("exit", (code) => resolve(code ?? -1));
  });
}

/**
 * Makes one backup. Never throws for a failed backup: the answer says what happened, and
 * the same is reported to the application's log when it can be reached.
 *
 * @returns {Promise<{ ok: boolean, dir: string | null, tables: number, rows: number, files: number, bytes: number, error: string | null, recorded: boolean }>}
 */
export async function runBackup({
  supabaseUrl,
  secretKey,
  databaseUrl,
  passphrase,
  backupDir,
  after,
  destination,
  log = () => {},
  now = () => new Date(),
}) {
  const startedAt = now();
  const totals = { tables: 0, rows: 0, files: 0, bytes: 0 };
  let dir = null;
  let step = "starting";
  let error = null;
  let database;

  try {
    if (!supabaseUrl || !secretKey || !databaseUrl || !backupDir) {
      throw new BackupProblem(
        "NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY, BACKUP_DATABASE_URL and BACKUP_DIR are needed.",
      );
    }
    const salt = newSalt();
    const key = deriveKey(passphrase, salt);
    const storage = createClient(supabaseUrl, secretKey, noSession).storage;

    dir = path.join(backupDir, `backup-${stamp(startedAt)}`);
    await mkdir(path.join(dir, "db"), { recursive: true });
    await mkdir(path.join(dir, "files"), { recursive: true });
    const seal = (name, plain) => writeFile(path.join(dir, name), encrypt(plain, key));

    step = "reading the database";
    database = new pg.Client({ connectionString: databaseUrl });
    await database.connect();
    await prepareSession(database);
    // One moment in time for every table: what is read is consistent with itself.
    await database.query("begin isolation level repeatable read read only");

    const manifest = {
      format: 1,
      startedAt: startedAt.toISOString(),
      source: hostOf(supabaseUrl),
      tables: [],
      sequences: await listSequences(database),
      files: [],
    };

    const tables = await listTables(database);
    for (const [index, table] of tables.entries()) {
      const columns = await columnsOf(database, table);
      const lines = await readTable(database, table, columns);
      const checksum = await tableChecksum(database, table, columns);
      if (String(lines.length) !== checksum.rows) {
        throw new BackupProblem(
          `The table ${table.schema}.${table.name} changed while it was read.`,
        );
      }
      const file = `db/${number(index)}.enc`;
      const plain = Buffer.from(lines.join("\n"));
      await seal(file, plain);
      manifest.tables.push({ ...table, columns, rows: lines.length, sum: checksum.sum, file });
      totals.tables += 1;
      totals.rows += lines.length;
      totals.bytes += plain.length;
    }
    log(`Database: ${totals.tables} tables, ${totals.rows} rows`);

    step = "copying the files";
    const stored = await listStoredFiles(database);
    await database.query("commit");
    for (const [index, object] of stored.entries()) {
      const downloaded = await storage.from(object.bucket).download(object.name);
      if (downloaded.error) {
        throw new BackupProblem(
          `A stored file could not be downloaded (${downloaded.error.name ?? "error"}).`,
        );
      }
      const bytes = Buffer.from(await downloaded.data.arrayBuffer());
      const file = `files/${number(index)}.enc`;
      await seal(file, bytes);
      manifest.files.push({
        bucket: object.bucket,
        name: object.name,
        contentType: object.content_type,
        size: bytes.length,
        sha256: sha256(bytes),
        file,
      });
      totals.files += 1;
      totals.bytes += bytes.length;
    }
    log(`Files: ${totals.files}`);

    step = "writing the list of contents";
    manifest.finishedAt = now().toISOString();
    manifest.totals = totals;
    await seal("manifest.enc", Buffer.from(JSON.stringify(manifest)));
    await writeFile(
      path.join(dir, "backup.json"),
      JSON.stringify(header(key, salt, startedAt.toISOString()), null, 2),
    );

    if (after) {
      step = "copying the backup away";
      const command = after.replaceAll("{dir}", dir).replaceAll("{name}", path.basename(dir));
      const code = await runCommand(command);
      if (code !== 0)
        throw new BackupProblem(`The command that copies the backup away ended with ${code}.`);
      log("Copied away");
    }
  } catch (caught) {
    // Only sentences written in this file reach the log; anything else is named by its
    // kind, because a database or network message can quote what it was handling.
    const reason =
      caught instanceof BackupProblem
        ? caught.message
        : `${caught?.code ?? caught?.name ?? "error"}`;
    error = `${step}: ${reason}`.slice(0, 500);
  } finally {
    await database?.end().catch(() => {});
  }

  // Say what happened where the owner reads it. A backup nobody hears about is the case
  // the application calls "missing" a day later.
  let recorded = false;
  if (supabaseUrl && secretKey) {
    try {
      const admin = createClient(supabaseUrl, secretKey, noSession);
      const reported = await admin.rpc("record_backup_run", {
        p_started_at: startedAt.toISOString(),
        p_status: error ? "failed" : "ok",
        p_table_count: totals.tables,
        p_row_count: totals.rows,
        p_file_count: totals.files,
        p_byte_count: totals.bytes,
        p_destination: destination || (after ? "another place (BACKUP_AFTER)" : "this folder only"),
        p_error: error ?? undefined,
      });
      recorded = !reported.error;
    } catch {
      recorded = false;
    }
  }

  return { ok: !error, dir, ...totals, error, recorded };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
  const envFile = path.join(projectRoot, ".env.local");
  if (existsSync(envFile)) process.loadEnvFile(envFile);

  const result = await runBackup({
    supabaseUrl: process.env.BACKUP_SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL,
    secretKey: process.env.BACKUP_SECRET_KEY ?? process.env.SUPABASE_SECRET_KEY,
    databaseUrl: process.env.BACKUP_DATABASE_URL,
    passphrase: process.env.BACKUP_PASSPHRASE,
    backupDir: process.env.BACKUP_DIR,
    after: process.env.BACKUP_AFTER,
    destination: process.env.BACKUP_DESTINATION,
    log: (line) => console.log(`  ${line}`),
  });

  if (result.ok) {
    console.log(
      `\nBackup made: ${result.tables} tables, ${result.rows} rows, ${result.files} files.\n  ${result.dir}\n`,
    );
  } else {
    console.error(`\nThe backup FAILED.\n  ${result.error}\n`);
  }
  if (!result.recorded) {
    console.error(
      "The application could not be told. Its owner will see a missing backup after a day.\n",
    );
  }
  // The exit code is set and the program is left to end by itself (see create-owner.mjs).
  process.exitCode = result.ok && result.recorded ? 0 : 1;
}
