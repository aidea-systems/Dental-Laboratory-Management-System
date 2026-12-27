// Downloads (once) and runs PostgREST, the same program that serves /rest/v1 on Supabase.
// Running the real thing means Row Level Security is tested exactly as an API call hits it.

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { access, chmod, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { cacheDir, projectRoot } from "../db/local-database.mjs";

const VERSION = "v14.18";

const ASSETS = {
  "win32-x64": "windows-x86-64.zip",
  "linux-x64": "linux-static-x86-64.tar.xz",
  "darwin-arm64": "macos-aarch64.tar.xz",
  "darwin-x64": "macos-x86-64.tar.xz",
};

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: "ignore" });
    child.on("error", reject);
    child.on("exit", (code) =>
      code === 0 ? resolve() : reject(new Error(`${command} exited with code ${code}`)),
    );
  });
}

async function ensureBinary() {
  const asset = ASSETS[`${process.platform}-${process.arch}`];
  if (!asset) {
    throw new Error(
      `No PostgREST download for ${process.platform}-${process.arch}. Use Docker and "npm run db:start" instead.`,
    );
  }

  const directory = path.join(cacheDir, `postgrest-${VERSION}`);
  const binary = path.join(directory, process.platform === "win32" ? "postgrest.exe" : "postgrest");
  try {
    await access(binary);
    return binary;
  } catch {
    // Not downloaded yet.
  }

  const url = `https://github.com/PostgREST/postgrest/releases/download/${VERSION}/postgrest-${VERSION}-${asset}`;
  console.log(`Downloading PostgREST ${VERSION} (once)...`);
  const response = await fetch(url);
  if (!response.ok)
    throw new Error(`Could not download PostgREST (${response.status}) from ${url}`);

  await mkdir(directory, { recursive: true });
  const archive = path.join(directory, asset);
  await writeFile(archive, Buffer.from(await response.arrayBuffer()));

  // Windows ships bsdtar, which also unpacks zip files. Git Bash's own tar does not, so
  // name the system one explicitly.
  const tar =
    process.platform === "win32"
      ? path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe")
      : "tar";
  await run(tar, ["-xf", archive, "-C", directory]);
  await rm(archive, { force: true });
  if (process.platform !== "win32") await chmod(binary, 0o755);
  return binary;
}

/** The folders with libpq, which the Windows and macOS builds of PostgREST load at start. */
function postgresLibraryDirs() {
  const packageDir = {
    "win32-x64": "windows-x64",
    "darwin-arm64": "darwin-arm64",
    "darwin-x64": "darwin-x64",
  }[`${process.platform}-${process.arch}`];
  if (!packageDir) return [];
  const native = path.join(projectRoot, "node_modules", "@embedded-postgres", packageDir, "native");
  return [path.join(native, "bin"), path.join(native, "lib")].filter((directory) =>
    existsSync(directory),
  );
}

async function waitUntilReady(port, child, output) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) break;
    try {
      const response = await fetch(`http://127.0.0.1:${port}/`, { method: "HEAD" });
      if (response.status < 500) return;
    } catch {
      // Not listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  const reason =
    child.exitCode !== null
      ? `It exited with code ${child.exitCode}.`
      : "It did not answer in time.";
  throw new Error(`PostgREST did not start. ${reason}\n${output.join("")}`);
}

/**
 * @param {object} options
 * @param {number} options.databasePort
 * @param {number} options.port        where PostgREST listens (loopback only)
 * @param {string} options.jwtSecret   at least 32 characters
 */
export async function startPostgrest({ databasePort, port, jwtSecret }) {
  const binary = await ensureBinary();
  const libraryDirs = postgresLibraryDirs();
  const output = [];

  const child = spawn(binary, [], {
    env: {
      ...process.env,
      PATH: [...libraryDirs, process.env.PATH ?? ""].join(path.delimiter),
      DYLD_LIBRARY_PATH: [...libraryDirs, process.env.DYLD_LIBRARY_PATH ?? ""].join(path.delimiter),
      PGRST_DB_URI: `postgres://authenticator:postgres@127.0.0.1:${databasePort}/postgres`,
      PGRST_DB_SCHEMAS: "public",
      PGRST_DB_EXTRA_SEARCH_PATH: "public, extensions",
      PGRST_DB_ANON_ROLE: "anon",
      PGRST_JWT_SECRET: jwtSecret,
      PGRST_SERVER_HOST: "127.0.0.1",
      PGRST_SERVER_PORT: String(port),
      PGRST_DB_POOL: "10",
      PGRST_LOG_LEVEL: "warn",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (chunk) => output.push(String(chunk)));
  child.stderr.on("data", (chunk) => output.push(String(chunk)));

  try {
    await waitUntilReady(port, child, output);
  } catch (error) {
    child.kill();
    throw error;
  }

  return {
    port,
    output,
    stop: () =>
      new Promise((resolve) => {
        if (child.exitCode !== null) return resolve();
        child.once("exit", () => resolve());
        child.kill();
      }),
  };
}
