// `npm run demo:obracuni`: five obračuni to try the feature on, in the LOCAL demo.
//
// Asked for by the owner on 2026-12-30: "create 5 obracuna with 3 jobs each so i can test
// out everything, give them numbers from 90". Each is one invented patient of the demo
// dentist with three priced jobs, and nothing has been made of any of them: no invoice, no
// payment. They are made as the owner would make them, through the application's own
// functions. Every start of the local stack is a clean demo, so run this again after a
// restart.
//
// It works on the local stack only (an address on this computer): the number an obračun
// gets is the database's, and only the local stack can move the series forward.
//
//   node scripts/demo/test-statements.mjs [--url http://127.0.0.1:54421] [--from 90]
//                                         [--keep-numbers]

import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import {
  DEMO_ACCOUNTS,
  DEMO_CATALOGUE,
  DEMO_CLINIC,
  DEMO_PASSWORD,
  LITE_PUBLISHABLE_KEY,
  LITE_URL,
} from "../lite/config.mjs";

/** Five invented patients, three jobs each: work type and price. */
const PATIENTS = [
  {
    name: "Ana Pokusna",
    note: "three finished jobs: an R1 for two, the cash for the third",
    jobs: [
      ["Krunica", 180],
      ["Most", 420],
      ["Krunica", 95],
    ],
  },
  {
    name: "Bruno Pokusni",
    note: "three finished jobs: one R1 for all, or one each",
    jobs: [
      ["Most", 390],
      ["Krunica", 160],
      ["Krunica", 175],
    ],
  },
  {
    name: "Cvita Pokusna",
    note: "two finished jobs and one still in production (it can be paid or invoiced as well)",
    inProduction: 2,
    jobs: [
      ["Krunica", 150],
      ["Krunica", 150],
      ["All-on-4", 2400],
    ],
  },
  {
    name: "Dino Pokusni",
    note: "three finished jobs and a fourth that is on no obračun: Dodaj posao, Ukloni, Poništi obračun",
    extra: ["Krunica", 140],
    jobs: [
      ["Krunica", 170],
      ["Most", 450],
      ["Krunica", 165],
    ],
  },
  {
    name: "Ema Pokusna",
    note: "three finished jobs: pay a part, then the rest",
    jobs: [
      ["Most", 500],
      ["Krunica", 185],
      ["Krunica", 190],
    ],
  },
];

/** Stops with a sentence a person can act on. */
function stop(message, error) {
  throw new Error(error ? `${message}\n  ${error.message ?? error}` : message);
}

/**
 * Makes the five obračuni in the local stack at `url`, the first numbered `first`.
 * With `keepNumbers` they take the next numbers of the series as it stands.
 */
export async function addTestStatements({
  url = LITE_URL,
  first = 90,
  keepNumbers = false,
  log = console.log,
} = {}) {
  const host = (() => {
    try {
      return new URL(url).hostname;
    } catch {
      return "";
    }
  })();
  if (host !== "127.0.0.1" && host !== "localhost") {
    stop(
      `This works on the local stack only, and ${url} is not on this computer. Nothing was changed.`,
    );
  }
  if (!Number.isInteger(first) || first < 1) stop("--from takes a whole number, such as 90.");

  const health = await fetch(`${url}/__lite/health`).catch(() => null);
  if (!health || !health.ok) {
    stop(`No local stack answers at ${url}. Start it first: npm run local`);
  }

  const owner = createClient(url, LITE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const signedIn = await owner.auth.signInWithPassword({
    email: DEMO_ACCOUNTS.owner.email,
    password: DEMO_PASSWORD,
  });
  if (signedIn.error) stop("The demo owner could not sign in.", signedIn.error);

  async function call(name, args) {
    const answer = await owner.rpc(name, args);
    if (answer.error) stop(`${name} was refused.`, answer.error);
    return answer.data;
  }
  async function one(table, columns, filter) {
    let query = owner.from(table).select(columns);
    for (const [column, value] of Object.entries(filter)) query = query.eq(column, value);
    const answer = await query.limit(1).maybeSingle();
    if (answer.error || !answer.data)
      stop(`Could not find ${table} ${JSON.stringify(filter)}.`, answer.error);
    return answer.data;
  }

  const clinic = await one("clinics", "id, name", { name: DEMO_CLINIC });
  const dentist = await one("dentists", "id, full_name", {
    clinic_id: clinic.id,
    email: DEMO_ACCOUNTS.dentist.email,
  });
  const template = await one("production_templates", "id", {
    name: DEMO_CATALOGUE.templates[0].name,
  });
  const workTypes = {};
  for (const name of new Set(
    PATIENTS.flatMap((p) => [...p.jobs, ...(p.extra ? [p.extra] : [])].map((j) => j[0])),
  )) {
    workTypes[name] = (await one("work_types", "id", { name })).id;
  }

  const already = await owner
    .from("job_patient_data")
    .select("job_id")
    .in(
      "patient_name",
      PATIENTS.map((patient) => patient.name),
    )
    .limit(1);
  if (already.error) stop("Could not read the jobs.", already.error);
  if (already.data.length > 0) {
    stop(
      "The test obračuni are already in this demo (Ana Pokusna and the others). " +
        "For a fresh set stop the local stack, start it again and run this once more.",
    );
  }

  if (!keepNumbers) {
    const moved = await fetch(`${url}/__lite/statement-number?next=${first}`).catch(() => null);
    if (!moved || moved.status === 404) {
      stop(
        "This local stack was started before it learned to set the number of an obračun. " +
          "Stop it and start it again (npm run local), then run this once more.",
      );
    }
    if (moved.status === 409) {
      stop(
        `An obračun numbered ${first} or later exists already. Choose a later number with --from.`,
      );
    }
    if (!moved.ok) stop("The local stack could not set the number.", new Error(await moved.text()));
  }

  /** A job of the patient; finished unless told otherwise. */
  async function job(patientName, [workType, price], finished) {
    const id = await call("create_job", {
      p_clinic_id: clinic.id,
      p_dentist_id: dentist.id,
      p_work_type_id: workTypes[workType],
      p_template_id: template.id,
      p_patient_name: patientName,
    });
    if (finished) {
      const stages = await owner.from("job_stages").select("id").eq("job_id", id).order("sequence");
      if (stages.error) stop("Could not read the stages.", stages.error);
      for (const stage of stages.data) {
        await call("complete_stage", {
          p_stage_id: stage.id,
          p_note: "Gotovo.",
          p_request_id: randomUUID(),
          p_materials: [],
        });
      }
    }
    await call("set_job_price", { p_job_id: id, p_price: price });
    const row = await owner.from("jobs").select("number, status").eq("id", id).single();
    if (row.error) stop("Could not read the job.", row.error);
    if (finished && row.data.status !== "done") stop(`${row.data.number} did not finish.`);
    return { id, number: row.data.number, price };
  }

  log(`\nMaking five obračuni for ${clinic.name}, ${dentist.full_name}:\n`);
  for (const patient of PATIENTS) {
    const jobs = [];
    for (const [index, spec] of patient.jobs.entries()) {
      jobs.push(await job(patient.name, spec, patient.inProduction !== index));
    }
    const extra = patient.extra ? await job(patient.name, patient.extra, true) : null;
    const statementId = await call("create_statement", {
      p_job_ids: jobs.map((item) => item.id),
      p_request_key: randomUUID(),
    });
    const statement = await owner
      .from("statements")
      .select("number")
      .eq("id", statementId)
      .single();
    if (statement.error) stop("Could not read the obračun.", statement.error);
    const total = jobs.reduce((sum, item) => sum + item.price, 0);
    log(
      `  ${statement.data.number.padEnd(11)} ${patient.name.padEnd(15)} ` +
        `${jobs.map((item) => item.number).join(", ")}  (${total} €)`,
    );
    log(`              ${patient.note}${extra ? ` (the fourth: ${extra.number})` : ""}`);
  }
  log(
    `\nSign in as ${DEMO_ACCOUNTS.owner.email} and open Financije, Računi. The clinic's side: ` +
      `${DEMO_ACCOUNTS.dentist.email}, Ordinacija. Password: ${DEMO_PASSWORD}\n`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const argument = (name, fallback) => {
    const index = process.argv.indexOf(`--${name}`);
    return index > -1 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
  };
  try {
    await addTestStatements({
      url: argument("url", LITE_URL),
      first: Number(argument("from", 90)),
      keepNumbers: process.argv.includes("--keep-numbers"),
    });
  } catch (error) {
    console.error(`\n${error instanceof Error ? error.message : error}\n`);
    process.exit(1);
  }
}
