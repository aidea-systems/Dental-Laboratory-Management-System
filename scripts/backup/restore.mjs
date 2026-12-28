// `npm run backup:restore -- --from <folder>`: puts a backup into an EMPTY project
// (BUILD_PHASES Phase 10: "a complete restore, database and files"). The whole procedure,
// step by step, is in docs/backup-and-restore.md.
//
// The target must already have the application's tables: apply the same migrations to it
// first. It must hold no login. The restore refuses anything else, so it cannot be
// pointed at the laboratory's live project by mistake.
//
// What it does:
//   1. opens the backup with the passphrase;
//   2. checks that the target has the same tables and columns, and no login;
//   3. writes every table in one transaction, with triggers off (rows go back exactly as
//      they were: no audit entry, no notification, no new number is made);
//   4. compares every table with the backup: number of rows and checksum;
//   5. uploads every file and compares its SHA-256 with the backup.
// It ends with a report, and with an error code when anything differs.
//
// Environment: its own names, on purpose, so that the settings of the live project in
// .env.local are never used as the target:
//   RESTORE_SUPABASE_URL, RESTORE_SECRET_KEY, RESTORE_DATABASE_URL, BACKUP_PASSPHRASE

import { createClient } from "@supabase/supabase-js";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { ask } from "../lib/prompt.mjs";
import {
  BackupProblem,
  columnsOf,
  decrypt,
  hostOf,
  keyFromHeader,
  prepareSession,
  sha256,
  tableChecksum,
  tableName,
  writeTable,
} from "./lib.mjs";

const noSession = { auth: { persistSession: false, autoRefreshToken: false } };

/**
 * @returns {Promise<{ tables: number, rows: number, files: number, differences: string[] }>}
 */
export async function restoreBackup({
  from,
  supabaseUrl,
  secretKey,
  databaseUrl,
  passphrase,
  log = () => {},
}) {
  if (!from || !supabaseUrl || !secretKey || !databaseUrl) {
    throw new BackupProblem(
      "A backup folder (--from), RESTORE_SUPABASE_URL, RESTORE_SECRET_KEY and RESTORE_DATABASE_URL are needed.",
    );
  }
  const headFile = path.join(from, "backup.json");
  if (!existsSync(headFile)) throw new BackupProblem(`${from} is not a backup folder.`);
  const key = keyFromHeader(JSON.parse(await readFile(headFile, "utf8")), passphrase);
  const open = async (name) => decrypt(await readFile(path.join(from, name)), key);
  const manifest = JSON.parse((await open("manifest.enc")).toString("utf8"));
  log(
    `Backup of ${manifest.startedAt} from ${manifest.source}: ${manifest.tables.length} tables, ${manifest.files.length} files`,
  );

  const database = new pg.Client({ connectionString: databaseUrl });
  await database.connect();
  const differences = [];
  let rows = 0;
  try {
    await prepareSession(database);

    // The target is empty of people, and shaped like the source.
    const logins = await database.query("select count(*)::int as count from auth.users");
    if (logins.rows[0].count > 0) {
      throw new BackupProblem(
        `The target (${hostOf(supabaseUrl)}) already has ${logins.rows[0].count} login(s). ` +
          "A backup is restored into an empty project only. Nothing was changed.",
      );
    }
    for (const table of manifest.tables) {
      const exists = await database.query("select to_regclass($1) as found", [tableName(table)]);
      if (!exists.rows[0].found) {
        throw new BackupProblem(
          `The target has no table ${table.schema}.${table.name}. Apply the migrations of the ` +
            "version the backup was made with, then run this again. Nothing was changed.",
        );
      }
      const there = await columnsOf(database, table);
      const known = new Map(there.map((column) => [column.name, column.type]));
      const missing = table.columns.filter((column) => known.get(column.name) !== column.type);
      // Supabase may add a column to its own tables of logins; the application's own
      // tables must match exactly.
      const extra =
        table.schema === "auth"
          ? []
          : there.filter((column) => !table.columns.some((kept) => kept.name === column.name));
      if (missing.length > 0 || extra.length > 0) {
        throw new BackupProblem(
          `The table ${table.schema}.${table.name} has other columns in the target ` +
            `(${[...missing, ...extra].map((column) => column.name).join(", ")}). Apply the ` +
            "migrations of the version the backup was made with. Nothing was changed.",
        );
      }
    }

    log("Writing the database");
    await database.query("begin");
    // Rows go back as they were: no trigger writes history, numbers or notifications.
    await database.query("set local session_replication_role = replica");
    for (const table of manifest.tables) await database.query(`delete from ${tableName(table)}`);
    for (const table of manifest.tables) {
      const text = (await open(table.file)).toString("utf8");
      const lines = text === "" ? [] : text.split("\n");
      await writeTable(database, table, table.columns, lines);
      rows += lines.length;
    }
    for (const sequence of manifest.sequences) {
      if (sequence.last_value === null) continue;
      await database.query("select setval($1::regclass, $2::bigint, true)", [
        tableName(sequence),
        sequence.last_value,
      ]);
    }
    await database.query("commit");

    log("Comparing the database with the backup");
    for (const table of manifest.tables) {
      const now = await tableChecksum(database, table, table.columns);
      if (now.rows !== String(table.rows) || now.sum !== table.sum) {
        differences.push(
          `table ${table.schema}.${table.name}: ${now.rows} rows now, ${table.rows} in the backup` +
            (now.rows === String(table.rows) ? " (same number, other content)" : ""),
        );
      }
    }

    log("Uploading the files");
    const storage = createClient(supabaseUrl, secretKey, noSession).storage;
    for (const file of manifest.files) {
      const bytes = await open(file.file);
      if (sha256(bytes) !== file.sha256) {
        differences.push(`file ${file.bucket}/${file.name}: damaged in the backup`);
        continue;
      }
      const uploaded = await storage.from(file.bucket).upload(file.name, bytes, {
        contentType: file.contentType,
        upsert: true,
      });
      if (uploaded.error) {
        differences.push(
          `file ${file.bucket}/${file.name}: not uploaded (${uploaded.error.message})`,
        );
        continue;
      }
      // Read back what Storage now holds: the restore proves itself.
      const back = await storage.from(file.bucket).download(file.name);
      const same =
        !back.error && sha256(Buffer.from(await back.data.arrayBuffer())) === file.sha256;
      if (!same) differences.push(`file ${file.bucket}/${file.name}: differs after the upload`);
    }
    const stored = await database.query(
      "select count(*)::int as count from storage.objects where name is not null",
    );
    if (stored.rows[0].count !== manifest.files.length) {
      differences.push(
        `Storage holds ${stored.rows[0].count} files, the backup ${manifest.files.length}`,
      );
    }
  } catch (error) {
    await database.query("rollback").catch(() => {});
    throw error;
  } finally {
    await database.end().catch(() => {});
  }

  return { tables: manifest.tables.length, rows, files: manifest.files.length, differences };
}

function argument(name) {
  const index = process.argv.indexOf(`--${name}`);
  return index > -1 ? process.argv[index + 1] : undefined;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
  const envFile = path.join(projectRoot, ".env.local");
  if (existsSync(envFile)) process.loadEnvFile(envFile);

  try {
    const supabaseUrl = process.env.RESTORE_SUPABASE_URL;
    const host = hostOf(supabaseUrl ?? "");
    if (supabaseUrl && !process.argv.includes("--yes")) {
      if (!process.stdin.isTTY) {
        throw new BackupProblem(
          "A restore is confirmed by a person at a keyboard. Nothing was changed.",
        );
      }
      console.log(`\nRestoring a backup INTO ${host}. That project must be empty.\n`);
      const typed = await ask(`Type the address (${host}) to go on, or anything else to stop: `);
      if (typed.trim() !== host) throw new BackupProblem("Stopped. Nothing was changed.");
    }
    const result = await restoreBackup({
      from: argument("from"),
      supabaseUrl,
      secretKey: process.env.RESTORE_SECRET_KEY,
      databaseUrl: process.env.RESTORE_DATABASE_URL,
      passphrase: process.env.BACKUP_PASSPHRASE,
      log: (line) => console.log(`  ${line}`),
    });
    if (result.differences.length > 0) {
      console.error(`\nRestored, but NOT identical to the backup:`);
      for (const line of result.differences) console.error(`  ${line}`);
      console.error("");
      process.exitCode = 1;
    } else {
      console.log(
        `\nRestored and checked: ${result.tables} tables (${result.rows} rows) and ${result.files} files are identical to the backup.\n`,
      );
    }
  } catch (error) {
    if (!(error instanceof BackupProblem)) throw error;
    console.error(`\n${error.message}\n`);
    process.exitCode = 1;
  }
}
