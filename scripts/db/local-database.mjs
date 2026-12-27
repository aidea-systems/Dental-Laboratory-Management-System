// A real Postgres 17 started from Node, with no Docker. It exists so that migrations and
// the pgTAP permission tests can be run on a machine that has no container runtime.
//
// It is NOT Supabase: there is no Auth server, no REST API and no Storage. A small SQL file
// (supabase-shim.sql) stands in for the roles and the auth schema. The reference remains
// `npm run test:db` against real local Supabase.

import EmbeddedPostgres from "embedded-postgres";
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

export const projectRoot = path.resolve(here, "../..");
export const migrationsDir = path.join(projectRoot, "supabase", "migrations");
export const testsDir = path.join(projectRoot, "supabase", "tests");

const PGTAP_VERSION = "1.3.4";
const pgtapUrl = `https://raw.githubusercontent.com/theory/pgtap/v${PGTAP_VERSION}/sql/pgtap.sql.in`;
export const cacheDir = path.join(projectRoot, "node_modules", ".cache", "dental-lab");

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.unref();
    probe.on("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      probe.close(() => resolve(typeof address === "object" && address ? address.port : 0));
    });
  });
}

/** pgTAP is plain SQL. It is downloaded once and kept in node_modules/.cache. */
async function pgtapSql() {
  const cached = path.join(cacheDir, `pgtap-${PGTAP_VERSION}.sql`);
  try {
    return await readFile(cached, "utf8");
  } catch {
    // Not cached yet.
  }

  const response = await fetch(pgtapUrl);
  if (!response.ok) {
    throw new Error(
      `Could not download pgTAP ${PGTAP_VERSION} (${response.status}) from ${pgtapUrl}`,
    );
  }
  const template = await response.text();
  const shortVersion = PGTAP_VERSION.split(".").slice(0, 2).join(".");
  const sql = template
    .replaceAll("__OS__", process.platform)
    .replaceAll("__VERSION__", shortVersion);

  await mkdir(cacheDir, { recursive: true });
  await writeFile(cached, sql);
  return sql;
}

/** Every .sql file in a directory, in name order (the order migrations are applied in). */
export async function sqlFiles(directory) {
  const names = await readdir(directory).catch(() => []);
  return names
    .filter((name) => name.endsWith(".sql"))
    .sort()
    .map((name) => path.join(directory, name));
}

/** Turns a Postgres error position (a character offset) into a line number. */
export function lineOf(sql, position) {
  const offset = Number(position);
  if (!Number.isFinite(offset) || offset < 1) return undefined;
  return sql.slice(0, offset - 1).split("\n").length;
}

const DATA_DIR_PREFIX = "dental-lab-pg-";

/** True when the database that owns this data directory still appears to be running. */
async function inUse(directory) {
  try {
    const pid = Number(
      (await readFile(path.join(directory, "postmaster.pid"), "utf8")).split("\n")[0],
    );
    if (!Number.isInteger(pid) || pid <= 0) return false;
    process.kill(pid, 0); // Signal 0 only asks whether the process exists.
    return true;
  } catch (error) {
    // EPERM: the process exists but belongs to someone else. Anything else: not running.
    return error?.code === "EPERM";
  }
}

/**
 * A run that was killed (not stopped) leaves its data directory behind. Remove those, and
 * only those: a directory whose database is still running is left alone.
 */
async function removeStaleDataDirs() {
  const names = await readdir(tmpdir()).catch(() => []);
  for (const name of names.filter((entry) => entry.startsWith(DATA_DIR_PREFIX))) {
    const directory = path.join(tmpdir(), name);
    if (await inUse(directory)) continue;
    // Younger than five minutes: it may belong to a database that is starting right now.
    const age = Date.now() - ((await stat(directory).catch(() => null))?.mtimeMs ?? Date.now());
    if (age < 5 * 60_000) continue;
    await rm(directory, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * Starts a throwaway database, makes it look enough like Supabase, installs pgTAP and
 * applies every migration. Call `stop()` when done: it deletes the data directory.
 */
export async function startLocalDatabase() {
  await removeStaleDataDirs();
  const databaseDir = await mkdtemp(path.join(tmpdir(), DATA_DIR_PREFIX));
  const port = await freePort();
  const serverLog = [];

  const server = new EmbeddedPostgres({
    databaseDir,
    port,
    user: "postgres",
    password: "postgres",
    persistent: false,
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    onLog: (message) => serverLog.push(String(message)),
    onError: (message) => serverLog.push(String(message)),
  });

  await server.initialise();
  await server.start();

  async function connect() {
    const client = server.getPgClient("postgres", "127.0.0.1");
    await client.connect();
    return client;
  }

  async function stop() {
    await server.stop().catch(() => {});
    await rm(databaseDir, { recursive: true, force: true }).catch(() => {});
  }

  async function run(label, sql) {
    const client = await connect();
    try {
      await client.query(sql);
    } catch (error) {
      const line = lineOf(sql, error.position);
      error.message = `${label}${line ? `:${line}` : ""}: ${error.message}`;
      throw error;
    } finally {
      await client.end();
    }
  }

  try {
    await run("supabase-shim.sql", await readFile(path.join(here, "supabase-shim.sql"), "utf8"));
    await run("pgtap", `set search_path to extensions;\n${await pgtapSql()}`);
    for (const file of await sqlFiles(migrationsDir)) {
      await run(path.basename(file), await readFile(file, "utf8"));
    }
  } catch (error) {
    await stop();
    throw error;
  }

  return { connect, stop, port, serverLog, user: "postgres", password: "postgres" };
}
