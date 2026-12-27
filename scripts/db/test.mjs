// Runs the pgTAP files in supabase/tests against a throwaway Postgres, without Docker.
//
//   npm run test:db:lite                 all files
//   npm run test:db:lite -- accounts     only files whose name contains "accounts"
//
// This is the quick, Docker-free check. `npm run test:db` (real local Supabase) is the
// reference and is what CI runs.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { lineOf, sqlFiles, startLocalDatabase, testsDir } from "./local-database.mjs";

/** Collects every line of text returned by a multi-statement query: that is the TAP output. */
function tapLines(results) {
  const lines = [];
  for (const result of [results].flat()) {
    for (const row of result?.rows ?? []) {
      for (const value of Object.values(row)) {
        if (typeof value === "string") lines.push(...value.split("\n"));
      }
    }
  }
  return lines;
}

function judge(lines) {
  const planLine = lines.find((line) => /^1\.\.\d+/.test(line));
  const planned = planLine ? Number(planLine.slice(3)) : undefined;
  const tests = lines.filter((line) => /^(not ok|ok)\b/.test(line));
  const failed = tests.filter((line) => line.startsWith("not ok"));
  // A skipped test is reported as passed. Count them, so a silent skip cannot hide.
  const skipped = tests.filter((line) => /^ok\b.*# SKIP/i.test(line)).length;
  const problems = [];

  if (planned === undefined) problems.push("no plan found: the file must call plan(n)");
  else if (planned !== tests.length) {
    problems.push(`planned ${planned} tests but ran ${tests.length}`);
  }
  for (const line of lines) {
    if (line.startsWith("not ok") || line.startsWith("#")) problems.push(line);
  }

  return {
    passed: failed.length === 0 && problems.length === 0,
    ran: tests.length,
    skipped,
    problems,
  };
}

const filter = process.argv[2];
const files = (await sqlFiles(testsDir)).filter(
  (file) => !filter || path.basename(file).includes(filter),
);

if (files.length === 0) {
  console.error(filter ? `No test file matches "${filter}".` : "No test files in supabase/tests.");
  process.exit(1);
}

let database;
try {
  database = await startLocalDatabase();
} catch (error) {
  console.error(`\nCould not prepare the database:\n  ${error.message}\n`);
  process.exit(1);
}

let failures = 0;
let total = 0;
let skippedTotal = 0;

for (const file of files) {
  const name = path.basename(file);
  const sql = await readFile(file, "utf8");
  const client = await database.connect();
  try {
    const outcome = judge(tapLines(await client.query(sql)));
    total += outcome.ran;
    skippedTotal += outcome.skipped;
    if (outcome.passed) {
      const skipNote = outcome.skipped ? `, ${outcome.skipped} skipped` : "";
      console.log(`  ok    ${name} (${outcome.ran}${skipNote})`);
    } else {
      failures += 1;
      console.log(`  FAIL  ${name}`);
      for (const problem of outcome.problems) console.log(`          ${problem}`);
    }
  } catch (error) {
    failures += 1;
    const line = lineOf(sql, error.position);
    console.log(`  FAIL  ${name}${line ? `:${line}` : ""}`);
    console.log(`          ${error.message}`);
    if (error.where) console.log(`          ${String(error.where).split("\n")[0]}`);
  } finally {
    await client.end().catch(() => {});
  }
}

await database.stop();

console.log(
  failures === 0
    ? `\n${files.length} file(s), ${total} tests passed${skippedTotal ? ` (${skippedTotal} of them skipped)` : ""}.`
    : `\n${failures} of ${files.length} file(s) failed.`,
);
process.exitCode = failures === 0 ? 0 : 1;
