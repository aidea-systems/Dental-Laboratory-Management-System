// `npm run lite`: a local back end without Docker, so the application can be run and tested
// before a Supabase project (or Docker) exists.
//
//   real Postgres 17  +  real PostgREST  +  stand-ins for Supabase Auth and Storage
//
// The application talks to it exactly as it talks to Supabase: same URL shape, same keys in
// the same headers. It is for development and tests only. Everything is discarded on stop.
//
//   node scripts/lite/stack.mjs [--port 54421] [--site-url http://localhost:3000] [--no-seed] [--demo]
//
// With --demo (`npm run demo`) it also holds the demo laboratory of scripts/demo/seed.mjs.
// Every start is a clean demo: stopping and starting again is the reset.

import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { createServer as createTcpServer } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { startLocalDatabase } from "../db/local-database.mjs";
import { seedDemo } from "../demo/seed.mjs";
import { seedDemoAccounts } from "../lib/accounts.mjs";
import { createAuth, signJwt } from "./auth.mjs";
import {
  DEMO_ACCOUNTS,
  DEMO_ADMIN,
  DEMO_LABORATORY,
  DEMO_SECOND_LABORATORY,
  DEMO_CATALOGUE,
  DEMO_CLINIC,
  DEMO_FREE_LABORATORY,
  DEMO_PASSWORD,
  DEMO_VIEWER,
  LITE_JWT_SECRET,
  LITE_PORT,
  LITE_PUBLISHABLE_KEY,
  LITE_SECRET_KEY,
} from "./config.mjs";
import { startPostgrest } from "./postgrest.mjs";
import { createStorage } from "./storage.mjs";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS",
  "access-control-allow-headers":
    "authorization, apikey, content-type, prefer, range, accept-profile, content-profile, x-client-info, x-supabase-api-version, " +
    // Resumable uploads (the TUS protocol) to the stand-in for Storage.
    "cache-control, x-upsert, tus-resumable, upload-length, upload-metadata, upload-offset, upload-defer-length, upload-concat, x-http-method-override",
  "access-control-expose-headers":
    "content-range, content-profile, location, tus-resumable, upload-offset, upload-length, upload-metadata, upload-expires",
};

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createTcpServer();
    probe.unref();
    probe.on("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      probe.close(() => resolve(typeof address === "object" && address ? address.port : 0));
    });
  });
}

function readBody(request, limit = 2_000_000) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    request.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error("Request body too large"));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => resolve(Buffer.concat(chunks)));
    request.on("error", reject);
  });
}

/**
 * @param {object} [options]
 * @param {number} [options.port]
 * @param {string} [options.siteUrl] where the Next.js application runs (used in e-mail links)
 * @param {boolean} [options.seed]   create the demo accounts
 * @param {boolean} [options.demo]   also create the demo laboratory (clinics, jobs, materials)
 * @param {(line: string) => void} [options.log]
 */
export async function startLiteStack({
  port = LITE_PORT,
  siteUrl = "http://localhost:3000",
  seed = true,
  demo = false,
  log = () => {},
} = {}) {
  const apiUrl = `http://127.0.0.1:${port}`;
  const database = await startLocalDatabase();
  let postgrest;
  let pool;
  /** What the application sent to "error monitoring" (`/__lite/reports`). */
  const reports = [];
  /** The e-mails the application handed to "Resend" (`/__lite/resend`), newest last. */
  const sentEmails = [];
  // For measuring how fast a page is (`/__lite/delay`, `/__lite/requests`): this stack
  // answers in a millisecond, a hosted database in tens. With a delay every answer of
  // Auth, the API and Storage waits that long, so a page that asks five things one after
  // another is five times slower than one that asks them together, as it is for real.
  let delayMs = Number(process.env.LITE_DELAY_MS ?? 0) || 0;
  const asked = [];
  let server;

  async function stop() {
    await new Promise((resolve) => (server ? server.close(() => resolve()) : resolve()));
    server?.closeAllConnections?.();
    await postgrest?.stop();
    await pool?.end().catch(() => {});
    await database.stop();
  }

  try {
    postgrest = await startPostgrest({
      databasePort: database.port,
      port: await freePort(),
      jwtSecret: LITE_JWT_SECRET,
    });

    pool = new pg.Pool({
      host: "127.0.0.1",
      port: database.port,
      user: database.user,
      password: database.password,
      database: "postgres",
      max: 5,
    });
    // A connection that is idle when the database stops ends with an error of its own;
    // without a listener that error would end the whole process with a stack trace.
    pool.on("error", () => {});

    const auth = createAuth({
      pool,
      jwtSecret: LITE_JWT_SECRET,
      secretKey: LITE_SECRET_KEY,
      issuer: `${apiUrl}/auth/v1`,
      siteUrl,
    });

    const storage = createStorage({
      pool,
      jwtSecret: LITE_JWT_SECRET,
      publishableKey: LITE_PUBLISHABLE_KEY,
      secretKey: LITE_SECRET_KEY,
      publicUrl: `${apiUrl}/storage/v1`,
    });

    // On Supabase the gateway turns an API key into a database role. Do the same here.
    const serviceRoleToken = () =>
      signJwt(
        { role: "service_role", iss: "lite", exp: Math.floor(Date.now() / 1000) + 300 },
        LITE_JWT_SECRET,
      );

    async function forwardToPostgrest(request, response, pathAndQuery, body) {
      const apiKey = String(request.headers.apikey ?? "");
      if (apiKey !== LITE_PUBLISHABLE_KEY && apiKey !== LITE_SECRET_KEY) {
        response.writeHead(401, { ...CORS, "content-type": "application/json" });
        response.end(JSON.stringify({ message: "Invalid API key" }));
        return;
      }

      const headers = {};
      for (const [name, value] of Object.entries(request.headers)) {
        if (["host", "connection", "content-length", "apikey", "authorization"].includes(name))
          continue;
        if (typeof value === "string") headers[name] = value;
      }
      const given = String(request.headers.authorization ?? "").replace(/^bearer\s+/i, "");
      if (given === LITE_SECRET_KEY || (!given && apiKey === LITE_SECRET_KEY)) {
        headers.authorization = `Bearer ${serviceRoleToken()}`;
      } else if (given && given !== LITE_PUBLISHABLE_KEY) {
        headers.authorization = `Bearer ${given}`;
      }

      const upstream = await fetch(`http://127.0.0.1:${postgrest.port}${pathAndQuery}`, {
        method: request.method,
        headers,
        body: ["GET", "HEAD"].includes(request.method ?? "GET") ? undefined : body,
      });
      const payload = Buffer.from(await upstream.arrayBuffer());
      const responseHeaders = { ...CORS };
      for (const [name, value] of upstream.headers) {
        if (
          ["transfer-encoding", "connection", "content-encoding", "content-length"].includes(name)
        )
          continue;
        responseHeaders[name] = value;
      }
      response.writeHead(upstream.status, responseHeaders);
      response.end(request.method === "HEAD" ? undefined : payload);
    }

    let ready = false;

    server = createServer(async (request, response) => {
      try {
        const url = new URL(request.url ?? "/", apiUrl);

        if (request.method === "OPTIONS") {
          response.writeHead(204, CORS);
          response.end();
          return;
        }

        if (url.pathname === "/__lite/health") {
          response.writeHead(ready ? 200 : 503, { "content-type": "application/json" });
          response.end(JSON.stringify({ ready }));
          return;
        }
        // The code an authenticator app would show for an account, so that a developer
        // can pass the owner's second step without a phone. Local stack only.
        if (url.pathname === "/__lite/code") {
          const codes = await auth.codesOf(
            url.searchParams.get("email") ?? DEMO_ACCOUNTS.owner.email,
          );
          response.writeHead(200, { "content-type": "application/json" });
          response.end(JSON.stringify({ codes }));
          return;
        }
        // Moves the closing of a job into the past, so that a retention period can be
        // seen to end without waiting for years. Local stack only: nothing in the
        // application, and nobody signed in to it, can change these dates.
        if (url.pathname === "/__lite/age-job") {
          const number = url.searchParams.get("number") ?? "";
          const years = Number(url.searchParams.get("years"));
          if (!/^JOB-[0-9]{4,}$/.test(number) || !Number.isInteger(years) || years < 1) {
            response.writeHead(400, { "content-type": "application/json" });
            response.end(JSON.stringify({ message: "number=JOB-0001&years=6" }));
            return;
          }
          const moved = await pool.query(
            `with aged as (
               update public.jobs
               set completed_at = completed_at - make_interval(years => $2),
                   closed_at = closed_at - make_interval(years => $2)
               where number = $1
               returning id
             ), delivered as (
               update public.deliveries d
               set delivered_at = d.delivered_at - make_interval(years => $2)
               from aged where d.job_id = aged.id and d.is_current
             )
             select count(*)::int as jobs from aged`,
            [number, years],
          );
          response.writeHead(200, { "content-type": "application/json" });
          response.end(JSON.stringify({ jobs: moved.rows[0].jobs }));
          return;
        }
        // Moves the dates of an invoice into the past, so that an invoice can be seen to
        // be overdue without waiting for weeks. Local stack only: the dates of a made
        // invoice are facts that no account, the owner included, can change.
        if (url.pathname === "/__lite/age-invoice") {
          const id = url.searchParams.get("id") ?? "";
          const days = Number(url.searchParams.get("days"));
          if (!/^[0-9a-f-]{36}$/i.test(id) || !Number.isInteger(days) || days < 1 || days > 3650) {
            response.writeHead(400, { "content-type": "application/json" });
            response.end(JSON.stringify({ message: "id=<invoice id>&days=30" }));
            return;
          }
          const client = await pool.connect();
          let invoices = 0;
          try {
            await client.query("begin");
            await client.query("alter table public.invoices disable trigger invoices_keep_facts");
            const moved = await client.query(
              `update public.invoices
               set issue_date = issue_date - $2::int,
                   delivery_date = delivery_date - $2::int,
                   due_date = due_date - $2::int
               where id = $1`,
              [id, days],
            );
            invoices = moved.rowCount ?? 0;
            await client.query("alter table public.invoices enable trigger invoices_keep_facts");
            await client.query("commit");
          } catch (error) {
            await client.query("rollback");
            throw error;
          } finally {
            client.release();
          }
          response.writeHead(200, { "content-type": "application/json" });
          response.end(JSON.stringify({ invoices }));
          return;
        }
        // Makes a clinic's purchase order from an invoice, as `create_clinic_order` made
        // one until 2027-01-02 (an order is now made from a job). Such orders stay and
        // stay downloadable, so the tests need one. Local stack only: no account can
        // write the table.
        if (url.pathname === "/__lite/old-order") {
          const id = url.searchParams.get("invoice") ?? "";
          if (!/^[0-9a-f-]{36}$/i.test(id)) {
            response.writeHead(400, { "content-type": "application/json" });
            response.end(JSON.stringify({ message: "invoice=<invoice id>" }));
            return;
          }
          const made = await pool.query(
            `insert into public.purchase_orders (invoice_id, clinic_id, number, order_date)
             select i.id, i.clinic_id, private.next_order_number(i.clinic_id, i.issue_date),
                    i.issue_date
             from public.invoices i
             where i.id = $1 and i.kind = 'r1' and i.source = 'created' and i.voided_at is null
             returning number`,
            [id],
          );
          response.writeHead(made.rowCount === 1 ? 200 : 404, {
            "content-type": "application/json",
          });
          response.end(JSON.stringify({ number: made.rows[0]?.number ?? null }));
          return;
        }
        // Says which number the next obračun of this year gets, so that test obračuni can be
        // told from the demo's own ("O-90" and on: `npm run demo:obracuni`). Local stack
        // only: the series is the database's, and no account can move it. It only moves
        // forward, so no number is ever given twice.
        if (url.pathname === "/__lite/statement-number") {
          const next = Number(url.searchParams.get("next"));
          if (!Number.isInteger(next) || next < 1 || next > 1_000_000) {
            response.writeHead(400, { "content-type": "application/json" });
            response.end(JSON.stringify({ message: "next=<the number the next obračun gets>" }));
            return;
          }
          const moved = await pool.query(
            `insert into public.counters as c (key, laboratory_id, value)
             values (
               'statement_' || to_char(private.today(), 'YYYY'),
               (select private.only_laboratory()),
               $1::bigint - 1
             )
             on conflict (laboratory_id, key) do update set value = excluded.value
               where c.value < excluded.value
             returning c.value`,
            [next],
          );
          if (moved.rowCount === 0) {
            response.writeHead(409, { "content-type": "application/json" });
            response.end(
              JSON.stringify({ message: "An obračun with that number or a later one exists." }),
            );
            return;
          }
          response.writeHead(200, { "content-type": "application/json" });
          response.end(JSON.stringify({ next }));
          return;
        }
        // Stands in for Resend (RESEND_API_URL): takes a message as the real service does
        // and keeps it here instead of sending it anywhere. Of an attachment it keeps the
        // name, the size and whether it is a PDF, never the bytes. Like the real one, the
        // same Idempotency-Key twice is one message. Two addresses are for the tests of
        // what the owner is told: "odbijeno@…" is refused, "nedostupno@…" finds the
        // service down.
        if (url.pathname === "/__lite/resend/emails" && request.method === "POST") {
          const json = (status, body) => {
            response.writeHead(status, { "content-type": "application/json" });
            response.end(JSON.stringify(body));
          };
          if (!/^Bearer \S+/.test(request.headers.authorization ?? "")) {
            return json(401, { name: "missing_api_key", message: "Missing API key" });
          }
          let mail;
          try {
            mail = JSON.parse((await readBody(request, 60 * 1024 * 1024)).toString("utf8"));
          } catch {
            return json(422, { name: "validation_error", message: "Invalid JSON" });
          }
          const to = Array.isArray(mail.to) ? mail.to : [mail.to];
          if (!mail.from || to.length === 0 || !to.every((one) => typeof one === "string")) {
            return json(422, { name: "validation_error", message: "Missing from or to" });
          }
          if (to.some((one) => one.startsWith("odbijeno@"))) {
            return json(422, { name: "validation_error", message: "Invalid to" });
          }
          if (to.some((one) => one.startsWith("nedostupno@"))) {
            return json(503, { name: "application_error", message: "Unavailable" });
          }
          const key = request.headers["idempotency-key"] ?? null;
          const earlier = key ? sentEmails.find((one) => one.idempotencyKey === key) : null;
          if (earlier) return json(200, { id: earlier.id });
          const id = `lite-${randomUUID()}`;
          sentEmails.push({
            id,
            idempotencyKey: key,
            from: mail.from,
            to,
            subject: mail.subject ?? "",
            text: mail.text ?? "",
            attachments: (mail.attachments ?? []).map((file) => {
              const bytes = Buffer.from(String(file.content ?? ""), "base64");
              return {
                filename: file.filename,
                bytes: bytes.length,
                pdf: bytes.subarray(0, 5).toString("latin1") === "%PDF-",
              };
            }),
            at: new Date().toISOString(),
          });
          if (sentEmails.length > 500) sentEmails.shift();
          return json(200, { id });
        }
        // What was handed to it (`?clear=1` empties the list).
        if (url.pathname === "/__lite/sent-emails") {
          response.writeHead(200, { "content-type": "application/json" });
          response.end(JSON.stringify(sentEmails));
          if (url.searchParams.get("clear")) sentEmails.length = 0;
          return;
        }
        // Stands in for an error-monitoring service: keeps the reports the application
        // sends (ERROR_REPORT_URL), so a test can read what a report holds.
        if (url.pathname === "/__lite/reports") {
          if (request.method === "POST") {
            reports.push((await readBody(request, 20_000)).toString("utf8"));
            if (reports.length > 200) reports.shift();
            response.writeHead(204);
            response.end();
            return;
          }
          response.writeHead(200, { "content-type": "application/json" });
          response.end(JSON.stringify(reports));
          return;
        }
        // How far away the database is: `/__lite/delay?ms=100`. Local stack only.
        if (url.pathname === "/__lite/delay") {
          const given = url.searchParams.get("ms");
          const ms = Number(given);
          if (given !== null && Number.isFinite(ms) && ms >= 0 && ms <= 5000) delayMs = ms;
          response.writeHead(200, { "content-type": "application/json" });
          response.end(JSON.stringify({ ms: delayMs }));
          return;
        }
        // What was asked of Auth, the API and Storage, in order (`?clear=1` empties it):
        // the method, the path and when it came and went. Nothing of what was sent.
        if (url.pathname === "/__lite/requests") {
          response.writeHead(200, { "content-type": "application/json" });
          response.end(JSON.stringify(asked));
          if (url.searchParams.get("clear")) asked.length = 0;
          return;
        }
        if (url.pathname === "/__lite/outbox") {
          response.writeHead(200, { "content-type": "application/json" });
          response.end(JSON.stringify(auth.outbox));
          return;
        }

        const entry = { method: request.method, path: url.pathname, from: Date.now(), to: null };
        asked.push(entry);
        if (asked.length > 5000) asked.shift();
        response.once("finish", () => {
          entry.to = Date.now();
        });
        if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));

        // Files can be large: Storage reads its own request bodies.
        if (url.pathname.startsWith("/storage/v1/")) {
          for (const [name, value] of Object.entries(CORS)) response.setHeader(name, value);
          await storage.handle(
            request,
            response,
            url.pathname.slice("/storage/v1".length),
            url.searchParams,
          );
          return;
        }

        const body = await readBody(request);

        if (url.pathname.startsWith("/auth/v1/")) {
          for (const [name, value] of Object.entries(CORS)) response.setHeader(name, value);
          await auth.handle(
            request,
            response,
            url.pathname.slice("/auth/v1".length),
            url.searchParams,
            body,
          );
          return;
        }
        if (url.pathname.startsWith("/rest/v1/") || url.pathname === "/rest/v1") {
          const rest = url.pathname.slice("/rest/v1".length) || "/";
          await forwardToPostgrest(request, response, `${rest}${url.search}`, body);
          return;
        }

        response.writeHead(404, { "content-type": "application/json" });
        response.end(
          JSON.stringify({
            message: "The local stack serves /auth/v1, /rest/v1 and /storage/v1 only.",
          }),
        );
      } catch (error) {
        if (!response.headersSent) response.writeHead(500, { "content-type": "application/json" });
        response.end(JSON.stringify({ message: String(error?.message ?? error) }));
      }
    });

    await new Promise((resolve, reject) => {
      server.once("error", (error) =>
        reject(
          error.code === "EADDRINUSE"
            ? new Error(`Port ${port} is in use. Is the local stack already running?`)
            : error,
        ),
      );
      server.listen(port, "127.0.0.1", resolve);
    });

    // The demo makes the accounts itself: it needs the owner's full session.
    if (seed && !demo) {
      await seedDemoAccounts({
        url: apiUrl,
        publishableKey: LITE_PUBLISHABLE_KEY,
        secretKey: LITE_SECRET_KEY,
        accounts: DEMO_ACCOUNTS,
        password: DEMO_PASSWORD,
        clinicName: DEMO_CLINIC,
        catalogue: DEMO_CATALOGUE,
        viewer: DEMO_VIEWER,
        sysAdmin: DEMO_ADMIN,
        laboratoryName: DEMO_LABORATORY,
        secondLaboratory: DEMO_SECOND_LABORATORY,
      });
    }
    let demoData;
    if (demo) {
      demoData = await seedDemo({
        url: apiUrl,
        publishableKey: LITE_PUBLISHABLE_KEY,
        secretKey: LITE_SECRET_KEY,
        log,
        sysAdmin: DEMO_ADMIN,
        secondLaboratory: DEMO_SECOND_LABORATORY,
        freeLaboratory: DEMO_FREE_LABORATORY,
      });
    }
    ready = true;
    // The address of the database itself: the backup and the restore read and write it
    // directly, as they do on a Supabase project.
    const databaseUrl = `postgres://${database.user}:${database.password}@127.0.0.1:${database.port}/postgres`;
    return { url: apiUrl, stop, demo: demoData, databaseUrl };
  } catch (error) {
    await stop().catch(() => {});
    throw error;
  }
}

function argument(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index > -1 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const port = Number(argument("port", LITE_PORT));
  const siteUrl = argument("site-url", "http://localhost:3000");
  const seed = !process.argv.includes("--no-seed");
  const demo = process.argv.includes("--demo");

  let stack;
  try {
    if (demo) console.log("\nMaking the demo laboratory. This takes about a minute.");
    stack = await startLiteStack({
      port,
      siteUrl,
      seed,
      demo,
      log: (line) => console.log(`  ${line}`),
    });
  } catch (error) {
    console.error(`\nThe local stack could not start:\n  ${error.message}\n`);
    process.exit(1);
  }

  const lines = [
    "",
    "Local stack is running (no Docker). It stands in for Supabase on this computer only.",
    "",
    "  To look at the application with this data, stop this and run `npm run local`: it",
    "  starts this stack and the development server together and leaves .env.local alone.",
    "  (`npm run dev` by itself reads .env.local, which may point at another database.)",
    "",
    "  Or put this in .env.local, then run `npm run dev`:",
    `    NEXT_PUBLIC_SUPABASE_URL=${stack.url}`,
    `    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${LITE_PUBLISHABLE_KEY}`,
    `    SUPABASE_SECRET_KEY=${LITE_SECRET_KEY}`,
    "",
  ];
  if (stack.demo) {
    lines.push(
      `  The demo laboratory: ${stack.demo.jobs} jobs, all invented. Every account has the password ${DEMO_PASSWORD}`,
    );
    const { states, late, urgent, invoices } = stack.demo.summary;
    for (const [state, count] of Object.entries(states)) {
      lines.push(`    ${String(count).padStart(2)}  ${state}`);
    }
    lines.push(`    (${late} late, ${urgent} urgent; ${invoices} invoices for the accountant)`, "");
    for (const account of stack.demo.accounts) {
      lines.push(
        `    ${account.role.padEnd(15)} ${account.email.padEnd(24)} ${account.name}${account.clinic ? `, ${account.clinic}` : ""}`,
      );
    }
    lines.push("");
  } else if (seed) {
    lines.push(`  Invented accounts, all with the password ${DEMO_PASSWORD}`);
    for (const [role, account] of Object.entries(DEMO_ACCOUNTS)) {
      lines.push(`    ${role.padEnd(11)} ${account.email}`);
    }
    lines.push(`    ${"admin".padEnd(11)} ${DEMO_ADMIN.email}`);
    lines.push(
      `    ${"owner 2".padEnd(11)} ${DEMO_SECOND_LABORATORY.owner.email}  (${DEMO_SECOND_LABORATORY.name}, empty)`,
    );
    lines.push("");
  }
  if (seed || stack.demo) {
    lines.push(
      "  The owner signs in in two steps. The code an authenticator app would show:",
      `    ${stack.url}/__lite/code`,
      "  A doctor does too. The code of the demo's doctor (another doctor: that e-mail):",
      `    ${stack.url}/__lite/code?email=${DEMO_ACCOUNTS.dentist.email}`,
      "  The system administrator does too. Its code:",
      `    ${stack.url}/__lite/code?email=${DEMO_ADMIN.email}`,
      "  And the owner of the second laboratory:",
      `    ${stack.url}/__lite/code?email=${DEMO_SECOND_LABORATORY.owner.email}`,
      ...(stack.demo
        ? [
            "  And the owner of the free laboratory:",
            `    ${stack.url}/__lite/code?email=${DEMO_FREE_LABORATORY.owner.email}`,
          ]
        : []),
      "",
    );
  }
  lines.push(
    `  E-mails are not sent. Read them at ${stack.url}/__lite/outbox`,
    "  Stop with Ctrl+C. All data is discarded when it stops.",
    "",
  );
  console.log(lines.join("\n"));

  let stopping = false;
  const shutdown = async () => {
    if (stopping) return;
    stopping = true;
    await stack.stop().catch(() => {});
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
