// `npm run local`: the demo laboratory and the development server, in one command.
//
// `npm run dev` alone reads `.env.local`, which on the owner's computer points at the hosted
// project: a page then shows whatever that database has, and fails where the code is ahead
// of its migrations. This starts the Docker-free stack with the demo (every start is a
// clean demo, all invented) and the development server pointed at it. `.env.local` is not
// read for the three Supabase values and is not changed: what is set here wins over the
// file.
//
// On top of the demo it makes five obračuni to try the feature on, O-90 and on
// (`scripts/demo/test-statements.mjs`). They are for trying things out on this computer
// and are not part of the demo that the hosted project gets.
//
//   node scripts/lite/local.mjs [--port 3000] [--stack-port 54421]

import { spawn } from "node:child_process";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  DEMO_ACCOUNTS,
  DEMO_ADMIN,
  DEMO_FREE_LABORATORY,
  DEMO_PASSWORD,
  DEMO_SECOND_LABORATORY,
  LITE_PORT,
  LITE_PUBLISHABLE_KEY,
  LITE_SECRET_KEY,
} from "./config.mjs";
import { addTestStatements } from "../demo/test-statements.mjs";
import { startLiteStack } from "./stack.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

function argument(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index > -1 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

/** Whether something already listens on the port. */
function taken(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: "127.0.0.1" });
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
  });
}

const port = Number(argument("port", 3000));
const stackPort = Number(argument("stack-port", LITE_PORT));

for (const [what, number, flag] of [
  ["the application", port, "--port"],
  ["the local stack", stackPort, "--stack-port"],
]) {
  if (await taken(number)) {
    console.error(
      `\nPort ${number} (${what}) is in use: another \`npm run dev\`, \`npm run demo\` or ` +
        `\`npm run local\` is probably still running. Stop it (Ctrl+C in its window) and run ` +
        `\`npm run local\` again. If something else holds the port: ` +
        `npm run local -- ${flag} ${number + 100}\n`,
    );
    process.exit(1);
  }
}

console.log("\nMaking the demo laboratory. This takes about a minute.");
let stack;
try {
  stack = await startLiteStack({
    port: stackPort,
    siteUrl: `http://localhost:${port}`,
    seed: true,
    demo: true,
    log: (line) => console.log(`  ${line}`),
  });
} catch (error) {
  console.error(`\nThe local stack could not start:\n  ${error.message}\n`);
  process.exit(1);
}

const tryOut = [];
try {
  await addTestStatements({ url: stack.url, log: (line) => tryOut.push(line) });
} catch (error) {
  // The demo itself is fine without them.
  tryOut.length = 0;
  tryOut.push("", `The five obračuni for trying out could not be made:\n  ${error.message}`, "");
}

const lines = [
  "",
  `The demo laboratory is ready: ${stack.demo.jobs} jobs, all invented. Nothing here touches the hosted project.`,
  "",
  `  Open  http://localhost:${port}`,
  `  Every account has the password ${DEMO_PASSWORD}`,
  "",
];
for (const account of stack.demo.accounts) {
  lines.push(
    `    ${account.role.padEnd(15)} ${account.email.padEnd(24)} ${account.name}${account.clinic ? `, ${account.clinic}` : ""}`,
  );
}
lines.push(
  "",
  "  An owner, the administrator and the people of a clinic sign in in two steps. The",
  "  code an authenticator app would show:",
  `    owner               ${stack.url}/__lite/code`,
  `    administrator       ${stack.url}/__lite/code?email=${DEMO_ADMIN.email}`,
  `    owner 2             ${stack.url}/__lite/code?email=${DEMO_SECOND_LABORATORY.owner.email}`,
  `    owner (free tier)   ${stack.url}/__lite/code?email=${DEMO_FREE_LABORATORY.owner.email}`,
  `    doctor              ${stack.url}/__lite/code?email=${DEMO_ACCOUNTS.dentist.email}`,
  "    any other doctor    the same address, with that doctor's e-mail after email=",
  "",
  `  E-mails are not sent. Read them at ${stack.url}/__lite/outbox`,
  `  Invoices "sent" from Računi are kept at ${stack.url}/__lite/sent-emails`,
  "  Stop with Ctrl+C. All data is discarded when it stops.",
  ...tryOut.slice(0, -1),
  "",
);
console.log(lines.join("\n"));

const next = spawn(
  process.execPath,
  [path.join(root, "node_modules", "next", "dist", "bin", "next"), "dev", "--port", String(port)],
  {
    cwd: root,
    stdio: "inherit",
    env: {
      ...process.env,
      NEXT_PUBLIC_SUPABASE_URL: stack.url,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: LITE_PUBLISHABLE_KEY,
      SUPABASE_SECRET_KEY: LITE_SECRET_KEY,
      // The partner laboratory's button "Demo" and the page it opens: here both are this
      // same site, whose data are all invented.
      DEMO_VIEWER: "on",
      DEMO_URL: "/demo",
      // "Pošalji e-poštom" on Računi: the stack stands in for the e-mail service and keeps
      // what it is handed (read it at /__lite/sent-emails). Nothing is sent to anybody.
      RESEND_API_URL: `${stack.url}/__lite/resend`,
      RESEND_API_KEY: "lite-local-only",
      EMAIL_FROM: "Dentalni laboratorij <racuni@lab.test>",
    },
  },
);

let stopping = false;
async function shutdown(code) {
  if (stopping) return;
  stopping = true;
  if (next.exitCode === null) next.kill();
  await stack.stop().catch(() => {});
  process.exit(code);
}
next.on("exit", (code) => void shutdown(code ?? 0));
process.on("SIGINT", () => void shutdown(0));
process.on("SIGTERM", () => void shutdown(0));
