// The demo laboratory (BUILD_PHASES Phase 9): 1 owner, 5 employees, 3 clinics, 5 dentists,
// 1 accountant, a partner laboratory and 34 jobs in varied states, with materials, files, invoices, prices and
// payments.
//
// EVERYTHING HERE IS INVENTED. No person, clinic, patient, supplier, file or invoice in
// this file exists. The surnames say so (Demo, Probni, Primjer, Uzorak), every address
// ends in @lab.test (a domain that cannot exist), the "scan" is a pyramid of four
// triangles, the "photograph" is a grey picture with the word DEMO, the uploaded invoices
// are one-line PDFs, and the invoices made from jobs name an invented laboratory.
//
// Nothing is written into a table by hand: the data are made through the same doors the
// application uses (the Auth admin API for logins, the database functions for everything
// else), each step as the person who would do it. The demo therefore has a true history,
// true notifications and true stock. The one thing it cannot have is a past: every entry
// carries the time at which this script ran.
//
// It needs a database with the migrations applied and no owner (or with the demo
// accounts of `seedDemoAccounts` and nothing else). It never deletes or resets anything.

import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import sharp from "sharp";
import {
  adminClient,
  giveDoctorAccount,
  inviteAndAccept,
  openLaboratory,
  seedDemoAccounts,
} from "../lib/accounts.mjs";
import { finishSignIn } from "../lib/second-step.mjs";
import {
  DEMO_ACCOUNTS,
  DEMO_CATALOGUE,
  DEMO_CLINIC,
  DEMO_LABORATORY,
  DEMO_PARTNER,
  DEMO_PASSWORD,
  DEMO_VIEWER,
} from "../lite/config.mjs";

export { DEMO_EMAIL_DOMAIN } from "./guard.mjs";

export const DEMO_EMPLOYEES = [
  { key: "ana", email: "ana@lab.test", fullName: "Ana Demo" },
  { key: "marko", email: "marko@lab.test", fullName: "Marko Demo" },
  { key: "petra", email: "petra@lab.test", fullName: "Petra Demo" },
  { key: "ivan", email: "ivan@lab.test", fullName: "Ivan Demo" },
];

export const DEMO_CLINICS = [
  {
    key: "primjer",
    name: "Ordinacija Primjer",
    address: "Izmišljena ulica 1, Zagreb",
    phone: "01 000 0001",
    dentists: [
      { key: "luka", email: "luka@lab.test", fullName: "dr. Luka Primjer" },
      { key: "sara", email: "sara@lab.test", fullName: "dr. Sara Primjer" },
    ],
  },
  {
    key: "uzorak",
    name: "Ordinacija Uzorak",
    address: "Nepostojeći trg 2, Split",
    phone: "021 000 002",
    dentists: [{ key: "tin", email: "tin@lab.test", fullName: "dr. Tin Uzorak" }],
  },
];
/** The second dentist of the clinic that `seedDemoAccounts` makes. */
const SECOND_DEMO_DENTIST = { key: "maja", email: "maja@lab.test", fullName: "dr. Maja Probna" };

const MATERIALS = [
  {
    key: "zirconia",
    name: "Cirkonijski disk 98 mm",
    unit: "kom",
    category: "Diskovi",
    minStock: "4",
    lots: [
      { number: "ZR-DEMO-01", quantity: "18", price: "62.00", expiresIn: 400 },
      { number: "ZR-DEMO-02", quantity: "6", price: "64.50", expiresIn: 700 },
    ],
  },
  {
    key: "pmma",
    name: "PMMA disk za prototip",
    unit: "kom",
    category: "Diskovi",
    minStock: "3",
    lots: [{ number: "PM-DEMO-01", quantity: "5", price: "18.90", expiresIn: 500 }],
  },
  {
    key: "ceramic",
    name: "Keramika za slojevanje",
    unit: "g",
    category: "Keramika",
    minStock: "40",
    // Close to its date: the owner's list of materials has something to warn about.
    lots: [{ number: "KE-DEMO-07", quantity: "120", price: "1.35", expiresIn: 12 }],
  },
  {
    key: "plaster",
    name: "Gips za modele",
    unit: "kg",
    category: "Gips",
    minStock: "10",
    // Under the minimum, and received by an employee, who enters no price: the cost of a
    // job that used it is "incomplete", never zero (D24), until the owner enters one.
    lots: [{ number: "GI-DEMO-03", quantity: "6", expiresIn: 200 }],
  },
];

const noSession = { auth: { persistSession: false, autoRefreshToken: false } };

function fail(step, error) {
  const detail = error?.code
    ? `${error.message} (${error.code})`
    : (error?.message ?? String(error));
  return new Error(`${step}: ${detail}`);
}

/** A day near today, as the database writes it. */
function day(offset) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zagreb" }).format(new Date());
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

/** A one-page PDF with one line of text. Invented: it stands in for a real invoice. */
export function demoPdf(line) {
  const text = line.replace(/[^\x20-\x7e]/g, "?").replace(/([\\()])/g, "\\$1");
  const stream = `BT /F1 14 Tf 60 780 Td (${text}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [];
  objects.forEach((body, index) => {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const start = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;
  return Buffer.from(pdf, "latin1");
}

/** A pyramid of four triangles in the STL text format. Not a scan of anything. */
export function demoStl() {
  const points = [
    [0, 0, 0],
    [10, 0, 0],
    [5, 8.66, 0],
    [5, 2.89, 8.16],
  ];
  const faces = [
    [0, 2, 1],
    [0, 1, 3],
    [1, 2, 3],
    [2, 0, 3],
  ];
  const lines = ["solid demo_piramida"];
  for (const face of faces) {
    lines.push("  facet normal 0 0 0", "    outer loop");
    for (const index of face) lines.push(`      vertex ${points[index].join(" ")}`);
    lines.push("    endloop", "  endfacet");
  }
  lines.push("endsolid demo_piramida", "");
  return Buffer.from(lines.join("\n"));
}

/** A grey picture that says what it is. Not a photograph of anybody. */
export async function demoPhoto() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600">
    <rect width="800" height="600" fill="#e2e8f0"/>
    <rect x="40" y="40" width="720" height="520" fill="none" stroke="#94a3b8" stroke-width="4" stroke-dasharray="16 12"/>
    <text x="400" y="290" font-family="Arial, sans-serif" font-size="96" font-weight="700" fill="#475569" text-anchor="middle">DEMO</text>
    <text x="400" y="360" font-family="Arial, sans-serif" font-size="30" fill="#475569" text-anchor="middle">izmisljena slika, nije fotografija pacijenta</text>
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

/** The laboratory as the demo's invoices name it. Invented: the OIB only passes the check. */
export const DEMO_ISSUER = {
  name: DEMO_LABORATORY,
  address: "Ulica lipa 5, 10000 Zagreb",
  oib: "12345678903",
  iban: "HR1210010051863000160",
  contact: "demo@lab.test",
  footer: "DEMO: ovo nije stvaran račun. Napomenu o PDV-u upisuje vlasnik u postavkama.",
};

/**
 * The PDF of an invoice made from jobs (Phase 12), drawn with the application's own code
 * from what `invoice_document` says, with the application's own words and letters.
 */
export async function demoInvoicePdf(document, logo = null) {
  const root = new URL("../../", import.meta.url);
  const [{ drawInvoicePdf }, { buildInvoicePage }, messages, regular, bold] = await Promise.all([
    import("../../features/invoices/pdf/layout.ts"),
    import("../../features/invoices/pdf/page.ts"),
    readFile(new URL("messages/hr.json", root), "utf8"),
    readFile(new URL("public/fonts/DejaVuSans.ttf", root)),
    readFile(new URL("public/fonts/DejaVuSans-Bold.ttf", root)),
  ]);
  const words = JSON.parse(messages).invoices.pdf;
  const text = (value) => (typeof value === "string" && value !== "" ? value : null);
  const money = (value) => {
    const [whole, cents] = Number(value).toFixed(2).split(".");
    return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${cents}\u00a0€`;
  };
  const page = buildInvoicePage(
    {
      number: document.number,
      kind: document.kind === "cash" ? "cash" : "r1",
      issueDate: document.issue_date,
      deliveryDate: document.delivery_date,
      dueDate: text(document.due_date),
      amount: String(document.amount),
      note: text(document.note),
      footerNote: text(document.footer_note),
      issuer: {
        name: document.issuer.name,
        address: document.issuer.address,
        oib: document.issuer.oib,
        iban: text(document.issuer.iban),
        contact: text(document.issuer.contact),
      },
      customer: {
        name: document.customer.name,
        address: text(document.customer.address),
        oib: text(document.customer.oib),
      },
      items: document.items.map((item) => ({
        position: item.position,
        jobNumber: item.job_number,
        description: item.description,
        dentistName: text(item.dentist_name),
        amount: String(item.amount),
      })),
    },
    {
      t: (word, values = {}) =>
        words[word].replace(/\{(\w+)\}/g, (whole, name) => values[name] ?? whole),
      formatDate: (value) => `${value.slice(8, 10)}.${value.slice(5, 7)}.${value.slice(0, 4)}.`,
      formatMoney: money,
    },
  );
  return Buffer.from(await drawInvoicePdf(page, { regular, bold }, logo));
}

/**
 * The demo's logos are the application's own icon, in its two drawings: a picture that is
 * nobody's trademark and is already part of the repository.
 */
export function demoLogo(file) {
  return readFile(new URL(`../../public/icons/${file}`, import.meta.url));
}

/** What Phase 9 asks the demo to hold. `demoSummary` is compared with it. */
export const DEMO_PROMISE = {
  owners: 1,
  employees: 5,
  accountants: 1,
  clinics: 3,
  dentists: 5,
  // A partner laboratory with one contact person (the owner, 2026-12-30).
  laboratories: 1,
  contacts: 1,
  jobs: 34,
};

/**
 * What the owner's financial overview must say once the demo is made: one clinic paid
 * 220 too much, one job is past its date of payment with 95.50 owed, and one cash
 * payment waits for its invoice. The seed compares the overview with this at its end.
 */
export const DEMO_MONEY = {
  credit: 220,
  overdue: 95.5,
  overdue_jobs: 1,
  cash_without_invoice: 1,
};

/**
 * Reads back what the laboratory holds, as its owner: the numbers of DEMO_PROMISE and the
 * jobs by state. Nothing of a patient and no price is read.
 */
export async function demoSummary(owner) {
  const read = async (query, what) => {
    const answer = await query;
    if (answer.error) throw fail(`Could not read ${what}`, answer.error);
    return answer.data;
  };
  const [profiles, clinics, dentists, jobs, stages, deliveries, corrections, invoices] =
    await Promise.all([
      // Without the demo's visitor: an owner on paper, and nobody of the laboratory.
      read(owner.from("profiles").select("role, status").eq("view_only", false), "the accounts"),
      read(owner.from("clinics").select("id, kind").eq("is_active", true), "the clinics"),
      read(
        owner.from("dentists").select("id, profile_id, clinic_id").eq("is_active", true),
        "the dentists",
      ),
      read(
        owner
          .from("jobs")
          .select("id, status, closed_reason, archived_at, expected_date, priority"),
        "the jobs",
      ),
      read(owner.from("job_stages").select("job_id, status, kind"), "the stages"),
      read(owner.from("deliveries").select("job_id, status").eq("is_current", true), "deliveries"),
      read(owner.from("correction_requests").select("job_id, status"), "the corrections"),
      read(owner.from("invoices").select("id").eq("status", "ready"), "the invoices"),
    ]);
  const active = (role) =>
    profiles.filter((row) => row.role === role && row.status === "active").length;
  const today = day(0);
  const laboratories = new Set(
    clinics.filter((row) => row.kind === "laboratory").map((row) => row.id),
  );
  const withLogin = dentists.filter((row) => row.profile_id);
  const delivery = new Map(deliveries.map((row) => [row.job_id, row.status]));
  const stageOf = (jobId, status) =>
    stages.some((row) => row.job_id === jobId && row.status === status);
  const states = {};
  const count = (state) => (states[state] = (states[state] ?? 0) + 1);
  for (const job of jobs) {
    if (job.archived_at) count("archived");
    else if (job.closed_reason) count("inquiry refused");
    else if (job.status === "inquiry") count("inquiry waiting");
    else if (job.status === "correction") count("correction asked");
    else if (job.status === "done") {
      count(delivery.get(job.id) === "delivered" ? "delivered" : "finished, not delivered");
    } else if (stageOf(job.id, "awaiting_owner") || stageOf(job.id, "awaiting_dentist")) {
      count("prototype waiting");
    } else if (stageOf(job.id, "in_progress")) count("in production, stage taken");
    else count("in production, stage free");
  }
  return {
    owners: active("owner"),
    employees: active("employee"),
    accountants: active("accountant"),
    clinics: clinics.length - laboratories.size,
    dentists: withLogin.filter((row) => !laboratories.has(row.clinic_id)).length,
    laboratories: laboratories.size,
    contacts: withLogin.filter((row) => laboratories.has(row.clinic_id)).length,
    jobs: jobs.length,
    states,
    late: jobs.filter(
      (job) =>
        ["started", "correction"].includes(job.status) &&
        job.expected_date &&
        job.expected_date < today,
    ).length,
    urgent: jobs.filter((job) => job.priority === "urgent").length,
    corrections: corrections.length,
    invoices: invoices.length,
    waitingForApproval: profiles.filter((row) => row.status === "pending").length,
  };
}

/**
 * Fills an empty laboratory with the demo. `log` receives one line per step.
 *
 * @returns {Promise<{ jobs: number, summary: Awaited<ReturnType<typeof demoSummary>>, accounts: { role: string, email: string, name: string, clinic?: string }[] }>}
 */
export async function seedDemo({
  url,
  publishableKey,
  secretKey,
  log = () => {},
  // An invented system administrator: the local stack asks for one, a hosted project
  // never gets one (scripts/lite/config.mjs, DEMO_ADMIN).
  sysAdmin = null,
  // A second, empty laboratory, which that administrator makes (local stack only).
  secondLaboratory = null,
  // A partner laboratory on the free tier, with a clinic and three jobs of its own
  // (local stack only: it too is the invented administrator's to open).
  freeLaboratory = null,
}) {
  const password = DEMO_PASSWORD;
  const admin = adminClient(url, secretKey);
  // The people of a clinic sign in in two steps (the owner of the platform, 2027-01-01),
  // so a doctor of the demo gets a device at the first sign-in here, and its key is kept
  // for whoever presents the demo.
  /** @type {Map<string, string>} */
  const deviceKeys = new Map();
  const signIn = async (email) => {
    const client = createClient(url, publishableKey, noSession);
    const signedIn = await client.auth.signInWithPassword({ email, password });
    if (signedIn.error) throw fail(`${email} could not sign in`, signedIn.error);
    const device = await finishSignIn(client, { secret: deviceKeys.get(email) ?? null });
    if (device) deviceKeys.set(email, device.secret);
    return client;
  };
  /** Calls a database function and stops with a readable message when it refuses. */
  const call = async (client, name, args, step) => {
    const answer = await client.rpc(name, args);
    if (answer.error) throw fail(step ?? name, answer.error);
    return answer.data;
  };

  // 1. The accounts every local stack has: owner, one employee, the accountant, one
  //    dentist with a clinic, one dentist waiting for approval, a small catalogue.
  log("Accounts: owner, accountant, first employee, first clinic");
  const firstAccounts = await seedDemoAccounts({
    url,
    publishableKey,
    secretKey,
    accounts: DEMO_ACCOUNTS,
    password,
    clinicName: DEMO_CLINIC,
    catalogue: DEMO_CATALOGUE,
    // The visitor who reads and changes nothing: the partner laboratory's button "Demo".
    viewer: DEMO_VIEWER,
    sysAdmin,
    // On the local stack the invented administrator names the laboratory; a hosted
    // demo has no such administrator, and its laboratory keeps the name it has.
    laboratoryName: DEMO_LABORATORY,
    secondLaboratory,
    // Nothing is sent to an address that does not exist.
    sendNoEmail: true,
  });
  // The owner signs in in two steps, and only the run that made the owner holds the key
  // of the device. A laboratory that already has an owner is not an empty one.
  if (!firstAccounts.created) {
    throw new Error(
      "This database already has its accounts. The demo is made in an empty one: reset it " +
        "first (npm run demo:reset), or stop the local stack and start it again (npm run demo).",
    );
  }
  const owner = firstAccounts.owner;
  // The first doctor got a device with the account; its key is needed to sign in again.
  if (firstAccounts.dentistSecret) {
    deviceKeys.set(DEMO_ACCOUNTS.dentist.email, firstAccounts.dentistSecret);
  }

  const already = await owner.from("clinics").select("id").eq("name", DEMO_CLINICS[0].name);
  if (already.error) throw fail("Could not read the clinics", already.error);
  if (already.data.length > 0) {
    throw new Error(
      "The demo data are already in this database. Reset it first (npm run demo:reset), " +
        "or stop the local stack and start it again (npm run demo).",
    );
  }

  // 2. Four more employees (five in all).
  log("Accounts: four more employees");
  const employees = { demo: await signIn(DEMO_ACCOUNTS.employee.email) };
  const employeeIds = {};
  for (const person of DEMO_EMPLOYEES) {
    await inviteAndAccept({
      admin,
      inviter: owner,
      password,
      role: "employee",
      clinicId: undefined,
      email: person.email,
      fullName: person.fullName,
    });
    employees[person.key] = await signIn(person.email);
  }
  for (const [key, email] of [
    ["demo", DEMO_ACCOUNTS.employee.email],
    ...DEMO_EMPLOYEES.map((person) => [person.key, person.email]),
  ]) {
    const profile = await owner.from("profiles").select("id").eq("email", email).single();
    if (profile.error) throw fail(`Could not find ${email}`, profile.error);
    employeeIds[key] = profile.data.id;
  }
  // Ana is the senior one: she creates jobs when the owner is not around (the owner,
  // 2027-01-01). The owner's switch on "Korisnici" gives the right; an invitation can
  // carry it as well.
  await call(
    owner,
    "set_job_creation",
    { p_profile_id: employeeIds.ana, p_allowed: true },
    "Ana may create jobs",
  );

  // 3. Two more clinics and four more dentists (three clinics, five dentists in all).
  log("Clinics and dentists");
  const dentists = {};
  // The owner adds the clinic; the doctor's account is the administrator's to give
  // (the owner of the platform, 2026-12-31). A hosted demo has no administrator: there
  // the owner approves a login that waits (`giveDoctorAccount`).
  const addDentist = async (person, clinicId) => {
    await giveDoctorAccount({
      admin,
      administrator: firstAccounts.administrator,
      owner,
      password,
      clinicId,
      email: person.email,
      fullName: person.fullName,
    });
    const record = await owner
      .from("dentists")
      .select("id")
      .eq("clinic_id", clinicId)
      .eq("email", person.email)
      .single();
    if (record.error) throw fail(`Could not find the dentist ${person.email}`, record.error);
    dentists[person.key] = {
      clinicId,
      dentistId: record.data.id,
      api: await signIn(person.email),
      name: person.fullName,
    };
  };

  const firstClinic = await owner.from("clinics").select("id").eq("name", DEMO_CLINIC).single();
  if (firstClinic.error) throw fail("Could not find the first demo clinic", firstClinic.error);
  const firstDentist = await owner
    .from("dentists")
    .select("id")
    .eq("clinic_id", firstClinic.data.id)
    .eq("email", DEMO_ACCOUNTS.dentist.email)
    .single();
  if (firstDentist.error) throw fail("Could not find the first demo dentist", firstDentist.error);
  dentists.doktor = {
    clinicId: firstClinic.data.id,
    dentistId: firstDentist.data.id,
    api: await signIn(DEMO_ACCOUNTS.dentist.email),
    name: DEMO_ACCOUNTS.dentist.fullName,
  };
  // The clinic's doctor has an account, so its details are the clinic's own to enter
  // (the owner, 2026-12-31): the doctor does it, as on the page "Ordinacija".
  const described = await dentists.doktor.api.rpc("update_my_clinic", {
    p_name: DEMO_CLINIC,
    p_address: "Probna cesta 3, Rijeka",
    p_phone: "051 000 003",
  });
  if (described.error) throw fail("Could not describe the first clinic", described.error);
  await addDentist(SECOND_DEMO_DENTIST, firstClinic.data.id);

  for (const clinic of DEMO_CLINICS) {
    const made = await owner
      .from("clinics")
      .insert({ name: clinic.name, address: clinic.address, phone: clinic.phone })
      .select("id")
      .single();
    if (made.error) throw fail(`Could not add ${clinic.name}`, made.error);
    for (const person of clinic.dentists) await addDentist(person, made.data.id);
  }

  // 4. The catalogue: what `seedDemoAccounts` made, read back by name.
  const [workTypes, templates] = await Promise.all([
    owner.from("work_types").select("id, name"),
    owner.from("production_templates").select("id, name"),
  ]);
  if (workTypes.error) throw fail("Could not read the work types", workTypes.error);
  if (templates.error) throw fail("Could not read the templates", templates.error);
  const workType = Object.fromEntries(workTypes.data.map((row) => [row.name, row.id]));
  const template = Object.fromEntries(templates.data.map((row) => [row.name, row.id]));

  // The price list of every clinic, before the first job: a job takes its price from the
  // list on the day it is made, and never afterwards. "All-on-4" has a price at one clinic
  // only, so the demo also shows a work type without one.
  log("Price lists");
  const clinicOf = {
    demo: dentists.doktor.clinicId,
    primjer: dentists.luka.clinicId,
    uzorak: dentists.tin.clinicId,
  };
  for (const [key, clinicId] of Object.entries(clinicOf)) {
    const prices = [
      { work_type_id: workType.Krunica, price: "180.00" },
      { work_type_id: workType.Most, price: "540.00" },
    ];
    if (key === "demo") prices.push({ work_type_id: workType["All-on-4"], price: "2400.00" });
    await call(owner, "save_clinic_prices", { p_clinic_id: clinicId, p_prices: prices });
  }

  // 5. Materials, each with LOTs bought from a supplier that does not exist.
  log("Materials and LOTs");
  const lots = {};
  for (const material of MATERIALS) {
    const id = await call(owner, "create_material", {
      p_name: material.name,
      p_unit: material.unit,
      p_category: material.category,
      p_manufacturer: "Proizvođač Demo",
      p_min_stock: material.minStock,
    });
    for (const lot of material.lots) {
      // The owner records a purchase (supplier and price); an employee only what arrived.
      const received = lot.price
        ? await call(owner, "receive_material", {
            p_material_id: id,
            p_lot_number: lot.number,
            p_quantity: lot.quantity,
            p_expiry_date: day(lot.expiresIn),
            p_supplier: "Dental opskrba Demo d.o.o.",
            p_unit_price: lot.price,
            p_purchase_date: day(-20),
          })
        : await call(employees.petra, "receive_material", {
            p_material_id: id,
            p_lot_number: lot.number,
            p_quantity: lot.quantity,
            p_expiry_date: day(lot.expiresIn),
          });
      lots[material.key] ??= received[0].received_lot_id;
    }
  }

  // 6. The jobs.
  const stagesOf = async (jobId) => {
    const rows = await owner
      .from("job_stages")
      .select("id, name, kind, status, sequence, round")
      .eq("job_id", jobId)
      .neq("status", "superseded")
      .order("round")
      .order("sequence");
    if (rows.error) throw fail("Could not read the stages", rows.error);
    return rows.data;
  };
  const crew = ["ana", "marko", "petra", "ivan", "demo"];
  let turn = 0;
  const notes = [
    "Gotovo, bez primjedbi.",
    "Provjereno na modelu.",
    "Rubovi dotjerani.",
    "Boja usklađena s ključem.",
    "Sve prema uputi.",
  ];

  /**
   * Takes a job forward by `count` stages (or to its end). A stage of production is
   * taken and completed by an employee, in turn; a prototype is sent to the dentist by
   * the owner and approved by the dentist. `stopAt` leaves an approval stage waiting.
   */
  async function advance(job, count, { materials = {}, kinds = {}, stopAt } = {}) {
    for (let done = 0; count === "all" || done < count; done += 1) {
      const stage = (await stagesOf(job.id)).find((row) =>
        ["available", "in_progress", "awaiting_owner", "awaiting_dentist"].includes(row.status),
      );
      if (!stage) return;
      if (stage.kind === "prototype_approval") {
        if (stopAt === "awaiting_owner") return;
        const review = await call(owner, "mark_prototype_ready", {
          p_stage_id: stage.id,
          p_note: "Prototip je spreman za probu.",
        });
        if (stopAt === "awaiting_dentist") return;
        await call(job.dentist.api, "approve_prototype", { p_review_id: review });
        continue;
      }
      const who = crew[turn++ % crew.length];
      await call(employees[who], "take_stage", { p_stage_id: stage.id });
      const used = materials[stage.sequence];
      await call(employees[who], "complete_stage", {
        p_stage_id: stage.id,
        p_note: notes[turn % notes.length],
        p_request_id: randomUUID(),
        p_materials: used ? used.map(([key, quantity]) => ({ lot_id: lots[key], quantity })) : [],
        // On a job with several kinds of work: the kind this stage was done for.
        p_work_type_id: kinds[stage.sequence] ? workType[kinds[stage.sequence]] : undefined,
      });
    }
  }
  async function takeCurrent(job, who) {
    const stage = (await stagesOf(job.id)).find((row) => row.status === "available");
    if (stage) await call(employees[who], "take_stage", { p_stage_id: stage.id });
  }

  let jobCount = 0;
  /** A job the owner enters for a clinic. */
  async function job(dentistKey, details) {
    const dentist = dentists[dentistKey];
    const id = await call(owner, "create_job", {
      p_clinic_id: dentist.clinicId,
      p_dentist_id: dentist.dentistId,
      p_work_type_id: workType[details.work],
      // Further kinds of work of the same job, each with its quantity; the first is `work`.
      p_work_types: details.more
        ? [
            { work_type_id: workType[details.work], quantity: 1 },
            ...details.more.map(([name, quantity]) => ({
              work_type_id: workType[name],
              quantity,
            })),
          ]
        : undefined,
      p_template_id: template[details.template ?? "Krunica"],
      p_priority: details.priority,
      p_expected_date: details.due === undefined ? undefined : day(details.due),
      p_patient_name: details.patient,
      p_patient_reference: details.reference,
      p_description: details.description,
      p_lab_instruction: details.instruction,
    });
    jobCount += 1;
    return { id, dentist };
  }
  /** An inquiry a dentist sends from the portal. */
  async function inquiry(dentistKey, details) {
    const dentist = dentists[dentistKey];
    const id = await call(dentist.api, "submit_inquiry", {
      p_work_type_id: workType[details.work],
      p_patient_name: details.patient,
      p_description: details.description,
      p_requested_date: details.wanted === undefined ? undefined : day(details.wanted),
    });
    jobCount += 1;
    return { id, dentist };
  }
  const zirconiaAndCeramic = { 3: [["zirconia", "1"]], 4: [["ceramic", "6.5"]] };

  log("Jobs: inquiries");
  // 1-3: inquiries that wait; 4: one that was refused.
  await inquiry("luka", {
    work: "Krunica",
    patient: "Iva Probna",
    description: "Cirkonska krunica na 16, boja A2.",
    wanted: 10,
  });
  await inquiry("tin", {
    work: "Most",
    patient: "Josip Primjerić",
    description: "Most od tri člana, 24 do 26.",
    wanted: 14,
  });
  const unclear = await inquiry("maja", {
    work: "All-on-4",
    patient: "Marta Uzorak",
    description: "Gornja čeljust, rad na četiri implantata.",
  });
  await call(owner, "request_inquiry_info", {
    p_job_id: unclear.id,
    p_message: "Molimo sken zagriza i podatak o sustavu implantata.",
  });
  const refused = await inquiry("sara", {
    work: "Krunica",
    patient: "Nikola Demo",
    description: "Krunica do sutra ujutro.",
    wanted: 1,
  });
  await call(owner, "reject_inquiry", {
    p_job_id: refused.id,
    p_reason: "U tom roku rad ne možemo izraditi. Javite se za novi termin.",
  });

  log("Jobs: in production");
  // 5: an accepted inquiry, nothing started yet.
  const accepted = await inquiry("doktor", {
    work: "Krunica",
    patient: "Lana Primjer",
    description: "Krunica na 36, boja A3.",
    wanted: 9,
  });
  await call(owner, "accept_inquiry", {
    p_job_id: accepted.id,
    p_template_id: template.Krunica,
    p_expected_date: day(8),
    p_lab_instruction: "Antagonist je keramika, paziti na kontakt.",
  });
  // 6: urgent, first stage in somebody's hands.
  const urgent = await job("luka", {
    work: "Krunica",
    priority: "urgent",
    due: 1,
    patient: "Petar Probni",
    description: "Hitna krunica na 11.",
    instruction: "Hitno: pacijent putuje.",
  });
  await takeCurrent(urgent, "ana");
  // 7-8: late.
  const late = await job("tin", {
    work: "Most",
    due: -2,
    patient: "Ema Uzorak",
    description: "Most 34 do 36.",
    instruction: "Kasni zbog ponovljenog otiska.",
  });
  await advance(late, 2);
  await takeCurrent(late, "marko");
  const lateToo = await job("sara", {
    work: "Krunica",
    priority: "high",
    due: -1,
    patient: "Filip Demo",
    description: "Krunica na 46.",
  });
  await advance(lateToo, 3, { materials: zirconiaAndCeramic });
  // 9: due today.
  const today = await job("maja", {
    work: "Krunica",
    due: 0,
    patient: "Dora Primjerić",
    description: "Krunica na 21, boja B1.",
    instruction: "Boju provjeriti na dnevnom svjetlu.",
  });
  await advance(today, 4, { materials: zirconiaAndCeramic });
  await takeCurrent(today, "petra");
  // 10-12: on schedule, at different stages.
  // 10 is one job with two kinds of work: a bridge and two crowns for the same patient.
  // Its first stage was done for the bridge.
  const steady = await job("doktor", {
    work: "Most",
    more: [["Krunica", 2]],
    due: 6,
    patient: "Karlo Probni",
    description: "Most 13 do 15 i dvije krunice, 24 i 25.",
  });
  await advance(steady, 1, { materials: { 1: [["plaster", "0.4"]] }, kinds: { 1: "Most" } });
  const waiting = await job("luka", {
    work: "Krunica",
    due: 12,
    patient: "Tena Uzorak",
    description: "Dvije krunice, 14 i 15.",
  });
  await advance(waiting, 2);
  const noDate = await job("tin", {
    work: "Krunica",
    patient: "Vito Demo",
    description: "Krunica na 26. Rok će javiti ordinacija.",
  });
  await advance(noDate, 1);
  await takeCurrent(noDate, "ivan");

  log("Jobs: prototypes");
  const allOnFour = { work: "All-on-4", template: "All-on-4" };
  const prototypeStages = { materials: { 4: [["pmma", "1"]] } };
  // 13: the prototype is made and waits for the owner to send it.
  const made13 = await job("maja", {
    ...allOnFour,
    due: 20,
    patient: "Zoran Primjer",
    description: "Donja čeljust, četiri implantata.",
    instruction: "Prototip iz PMMA, puna okluzija.",
  });
  await advance(made13, 5, { ...prototypeStages, stopAt: "awaiting_owner" });
  // 14: sent, the dentist has not answered.
  const sent = await job("luka", {
    ...allOnFour,
    due: 18,
    patient: "Mia Probna",
    description: "Gornja čeljust, četiri implantata.",
  });
  await advance(sent, 5, { ...prototypeStages, stopAt: "awaiting_dentist" });
  // 15: approved, the final work is under way.
  const approved = await job("tin", {
    ...allOnFour,
    due: 15,
    patient: "Roko Uzorak",
    description: "Gornja čeljust, četiri implantata.",
  });
  await advance(approved, 6, prototypeStages);
  await takeCurrent(approved, "ana");

  log("Jobs: corrections");
  // 16: the dentist asked for a correction, the owner has not decided.
  const asked = await job("sara", {
    work: "Krunica",
    due: 3,
    patient: "Lea Demo",
    description: "Krunica na 12.",
  });
  await advance(asked, 4, { materials: zirconiaAndCeramic });
  await call(asked.dentist.api, "request_correction", {
    p_job_id: asked.id,
    p_description: "Boja je za nijansu pretamna. Molim A1 umjesto A2.",
    p_request_key: randomUUID(),
  });
  // 17: a correction the owner sent back to an earlier stage, with an instruction.
  const returned = await job("doktor", {
    work: "Most",
    due: 4,
    patient: "Ante Primjerić",
    description: "Most 44 do 46.",
  });
  await advance(returned, 5, { materials: zirconiaAndCeramic });
  const correction = await call(owner, "request_correction", {
    p_job_id: returned.id,
    p_description: "Kontaktna točka prema 43 je preslaba.",
    p_request_key: randomUUID(),
    p_source: "phone",
  });
  const fourth = (await stagesOf(returned.id)).find((row) => row.sequence === 4);
  await call(owner, "resolve_correction", {
    p_correction_id: correction,
    p_decision: "return",
    p_stage_id: fourth.id,
    p_instruction: "Pojačati kontaktnu točku mezijalno, zatim ponovno kontrola.",
    p_assignee_id: employeeIds.marko,
  });

  log("Jobs: finished, delivered, archived");
  const finished = async (dentistKey, details) => {
    const item = await job(dentistKey, { work: "Krunica", ...details });
    await advance(item, "all", { materials: zirconiaAndCeramic });
    return item;
  };
  // 18-20: finished, on their way out.
  const mistaken = await finished("luka", {
    due: 1,
    patient: "Sven Probni",
    description: "Krunica na 37.",
  });
  const collect = await finished("maja", {
    due: 2,
    patient: "Nora Uzorak",
    description: "Krunica na 25.",
  });
  await call(owner, "set_delivery_status", {
    p_job_id: collect.id,
    p_method: "collection",
    p_status: "ready_for_collection",
  });
  const onTheWay = await finished("tin", {
    work: "Most",
    due: 0,
    patient: "Bruno Demo",
    description: "Most 15 do 17.",
  });
  await call(owner, "set_delivery_status", {
    p_job_id: onTheWay.id,
    p_method: "courier",
    p_status: "out_for_delivery",
  });
  // 21-23: delivered.
  const delivered = {};
  for (const [dentistKey, method, patient, description] of [
    ["doktor", "owner_delivery", "Klara Primjer", "Krunica na 22."],
    ["sara", "courier", "Teo Probni", "Krunica na 47."],
    ["luka", "collection", "Hana Uzorak", "Krunica na 13."],
  ]) {
    const item = await finished(dentistKey, { due: -3, patient, description });
    await call(owner, "mark_delivered", { p_job_id: item.id, p_method: method });
    delivered[dentistKey] = item;
  }
  // 24-25: delivered and put away.
  const archived = {};
  for (const [dentistKey, patient, description] of [
    ["tin", "Jakov Demo", "Krunica na 35."],
    ["maja", "Vida Primjerić", "Krunica na 24."],
  ]) {
    const item = await finished(dentistKey, { due: -10, patient, description });
    await call(owner, "mark_delivered", { p_job_id: item.id, p_method: "courier" });
    await call(owner, "archive_job", { p_job_id: item.id });
    archived[dentistKey] = item;
  }

  // 26-31: two patients with three jobs each, for the obračun (the owner, 2026-12-30).
  // Ivan's three are finished; of Marija's, one is still in production.
  const ivan = [];
  for (const [work, description] of [
    ["Krunica", "Krunica na 14."],
    ["Krunica", "Krunica na 15."],
    ["Most", "Most 24 do 26."],
  ]) {
    ivan.push(await finished("doktor", { work, due: -1, patient: "Ivan Primjer", description }));
  }
  const marija = [
    await finished("doktor", { due: -4, patient: "Marija Probna", description: "Krunica na 36." }),
    await finished("doktor", { due: -4, patient: "Marija Probna", description: "Krunica na 37." }),
    await job("doktor", {
      work: "Krunica",
      due: 6,
      patient: "Marija Probna",
      description: "Krunica na 46.",
    }),
  ];
  await advance(marija[2], 2);

  // Obračuni and the invoices made from them. An obračun is the jobs of one patient of one
  // dentist, put together before anything is invoiced or paid; an R1 invoice is made from
  // some of its jobs, and what stays on it is paid without an invoice. Made before the
  // payments below: an invoice is made only for a job nothing was paid of yet. Nothing is
  // fiscalised or sent anywhere.
  log("Obračuni and invoices");
  await call(owner, "set_invoice_settings", {
    p_issuer_name: DEMO_ISSUER.name,
    p_issuer_address: DEMO_ISSUER.address,
    p_issuer_oib: DEMO_ISSUER.oib,
    p_issuer_iban: DEMO_ISSUER.iban,
    p_issuer_contact: DEMO_ISSUER.contact,
    p_footer_note: DEMO_ISSUER.footer,
    p_payment_days: 15,
    p_number_format: "{n}/{y}",
  });
  // Logos (the owner, 2026-12-30), each put in place by whoever it belongs to, in the
  // three steps of the screen: the laboratory's is drawn on the invoices made below, the
  // clinic's on the purchase orders "Doktor Demo" makes.
  const putLogo = async (api, bytes) => {
    const [started] = await call(api, "start_logo", { p_size_bytes: bytes.length });
    const stored = await api.storage
      .from(started.bucket_name)
      .upload(started.object_path, bytes, { contentType: "image/png" });
    if (stored.error) throw fail("Could not store a logo", stored.error);
    await call(api, "finish_logo", { p_logo_id: started.logo_id });
  };
  const laboratoryLogo = await demoLogo("icon-192.png");
  await putLogo(owner, laboratoryLogo);
  await putLogo(dentists.doktor.api, await demoLogo("maskable-512.png"));
  const statementOf = async (items) => {
    const id = await call(owner, "create_statement", {
      p_job_ids: items.map((item) => item.id),
      p_request_key: randomUUID(),
    });
    const row = await owner.from("statements").select("number").eq("id", id).single();
    if (row.error) throw fail("Could not read the obračun", row.error);
    return { id, number: row.data.number };
  };
  const invoiceFrom = async (statement, items, dueIn, note) => {
    const id = await call(owner, "create_invoice", {
      p_statement_id: statement.id,
      p_job_ids: items.map((item) => item.id),
      p_request_key: randomUUID(),
      p_due_date: dueIn === null ? undefined : day(dueIn),
      p_note: note,
    });
    const document = await call(owner, "invoice_document", { p_invoice_id: id });
    const stored = await owner.storage
      .from(document.bucket)
      .upload(document.storage_path, await demoInvoicePdf(document, laboratoryLogo), {
        contentType: "application/pdf",
      });
    if (stored.error) throw fail(`Could not store the invoice ${document.number}`, stored.error);
    await call(owner, "finish_invoice", { p_invoice_id: id });
    return id;
  };
  // The clinic's purchase order ("narudžbenica") comes first (the owner, 2027-01-02): the
  // doctor makes it on the job's page for kinds of work of the job, and the laboratory
  // then invoices what was ordered. `first` orders the job's first kind alone.
  const orderFor = async (dentist, item, { first = false } = {}) => {
    const kinds = await owner
      .from("job_work_types")
      .select("work_type_id, position")
      .eq("job_id", item.id)
      .order("position");
    if (kinds.error) throw fail("Could not read the kinds of a job", kinds.error);
    const ids = kinds.data.map((kind) => kind.work_type_id);
    return call(dentist, "create_job_order", {
      p_job_id: item.id,
      p_work_type_ids: first ? ids.slice(0, 1) : ids,
    });
  };
  await orderFor(dentists.doktor.api, delivered.doktor);
  // Finished: every job of the obračun went on an invoice.
  const ordered = await invoiceFrom(
    await statementOf([delivered.doktor]),
    [delivered.doktor],
    15,
    "Rad isporučen ovaj mjesec (demo).",
  );
  await invoiceFrom(await statementOf([archived.maja]), [archived.maja], 15);
  // "Preuzmi izjavu" (the owner, 2027-01-02): the first invoice has its declaration, with
  // the number 1, so the second one is offered 2. Its "radni nalog" is the number of the
  // order above. Only the number and the day are kept: the sheet is drawn when the owner
  // asks for it.
  await call(owner, "save_declaration", { p_invoice_id: ordered, p_number: 1 });
  // "Pošalji e-poštom" (the owner, 2026-12-30): an address saved for the quick fill, and
  // the first invoice as one that has gone out already, so the list shows "Poslano … na …".
  // The record is made by the two functions the sending itself calls; no e-mail leaves
  // the demo, and the address, like every other here, cannot exist.
  await call(owner, "save_invoice_email_address", { p_email: "knjigovodstvo@lab.test" });
  const [emailed] = await call(owner, "start_invoice_email", {
    p_request_key: randomUUID(),
    p_recipient: "knjigovodstvo@lab.test",
    p_invoice_ids: [ordered],
    p_note: "Račun za prošli mjesec (demo).",
  });
  await call(owner, "finish_invoice_email", { p_email_id: emailed.id });
  // An invoice that was cancelled and made again from the same obračun.
  const corrected = await statementOf([archived.tin]);
  const withWrongDate = await invoiceFrom(corrected, [archived.tin], 15);
  await call(owner, "void_invoice", {
    p_invoice_id: withWrongDate,
    p_reason: "Pogrešan rok plaćanja (demo).",
  });
  await invoiceFrom(corrected, [archived.tin], 30);
  // Untouched, to try the whole story on: three finished jobs of one patient. "Izradi R1"
  // for some of them, "Upiši uplatu" for the rest.
  await statementOf(ivan);
  // Half way: an invoice for the first job, cash for a part of the second (below), and the
  // third still in production.
  const halfWay = await statementOf(marija);
  await invoiceFrom(halfWay, [marija[0]], 15);
  // One job that will be paid in cash when it is collected: no invoice, no payment yet.
  await statementOf([collect]);
  // One job with two kinds of work (the owner, 2027-01-02): its obračun has a line per
  // kind, to try "Upiši uplatu" for one kind and "Izradi R1" for the other. The doctor
  // ordered the first kind, so "Izradi R1" opens with that line ticked and "Upiši uplatu"
  // with the other.
  await orderFor(dentists.doktor.api, steady, { first: true });
  await statementOf([steady]);

  // Money, entered by the owner. Every job above has the price of its clinic's list; what
  // follows is one of each thing the owner's financial screens can show.
  log("Payments and costs");
  const pay = (clinicId, amount, method, paidOn, shares, extra = {}) =>
    call(owner, "record_payment", {
      p_clinic_id: clinicId,
      p_amount: amount,
      p_method: method,
      p_paid_on: day(paidOn),
      p_allocations: shares.map(([item, share]) => ({ job_id: item.id, amount: share })),
      p_request_key: randomUUID(),
      ...extra,
    });
  // Paid in full, by bank transfer.
  await pay(clinicOf.demo, "180.00", "bank_transfer", -2, [[delivered.doktor, "180.00"]]);
  // Paid in two ways: part in cash with the number of its invoice, the rest to the account.
  await pay(clinicOf.demo, "100.00", "cash", -8, [[archived.maja, "100.00"]], {
    p_invoice_number: "R-DEMO-001",
  });
  await pay(clinicOf.demo, "80.00", "bank_transfer", -6, [[archived.maja, "80.00"]]);
  // A price typed by hand, a date by which it should be paid that has passed, and a part
  // of it paid: this one is overdue.
  await call(owner, "set_job_price", {
    p_job_id: delivered.sara.id,
    p_price: "195.50",
    p_due_date: day(-2),
  });
  await pay(clinicOf.primjer, "100.00", "bank_transfer", -5, [[delivered.sara, "100.00"]]);
  // Cash for which the invoice is still to be issued: on the owner's list until it is.
  await pay(clinicOf.primjer, "180.00", "cash", -1, [[delivered.luka, "180.00"]], {
    p_invoice_pending: true,
  });
  // A payment entered by mistake and taken back: both stay in the history.
  const wrong = await pay(clinicOf.primjer, "180.00", "bank_transfer", -1, [[mistaken, "180.00"]]);
  await call(owner, "reverse_payment", {
    p_payment_id: wrong,
    p_reason: "Uplata je upisana dvaput.",
  });
  // More than was owed: the rest stays as the clinic's credit.
  await pay(clinicOf.uzorak, "400.00", "bank_transfer", -4, [[archived.tin, "180.00"]], {
    p_note: "Uplata unaprijed za sljedeće radove.",
  });
  // Cash for a job that stays on its obračun, written on the obračun's number: a part of
  // it, so the obračun shows what is still owed.
  await pay(clinicOf.demo, "100.00", "cash", 0, [[marija[1], "100.00"]], {
    p_invoice_number: halfWay.number,
  });
  // A cost paid to somebody outside the laboratory for one job.
  await call(owner, "add_external_cost", {
    p_job_id: onTheWay.id,
    p_description: "Glodanje konstrukcije u vanjskom centru (demo)",
    p_amount: "95.00",
    p_cost_date: day(-3),
  });

  // 7. A few messages, in both conversations.
  log("Messages, files and invoices");
  await call(urgent.dentist.api, "send_external_comment", {
    p_job_id: urgent.id,
    p_body: "Može li rad biti gotov do sutra u podne?",
  });
  await call(owner, "send_external_comment", {
    p_job_id: urgent.id,
    p_body: "Može, javit ćemo se čim bude spreman.",
  });
  await call(owner, "send_internal_comment", {
    p_job_id: urgent.id,
    p_body: "Ovaj ide prvi, sve ostalo nakon njega.",
  });
  await call(employees.ana, "send_internal_comment", {
    p_job_id: urgent.id,
    p_body: "Preuzela sam, dizajn je danas gotov.",
  });
  await call(sent.dentist.api, "send_external_comment", {
    p_job_id: sent.id,
    p_body: "Proba prototipa je dogovorena, javim se nakon nje.",
  });

  // 8. Two invented files on the urgent job, shared with its clinic.
  const upload = async (jobId, category, name, bytes) => {
    const started = await call(owner, "start_file_upload", {
      p_job_id: jobId,
      p_category: category,
      p_original_name: name,
      p_size_bytes: bytes.length,
    });
    const stored = await owner.storage
      .from("clinic-files")
      .upload(started[0].object_path, bytes, { contentType: "application/octet-stream" });
    if (stored.error) throw fail(`Could not store ${name}`, stored.error);
    await call(owner, "finish_file_upload", { p_version_id: started[0].version_id });
    await call(owner, "set_file_shared", { p_file_id: started[0].parent_file_id, p_shared: true });
  };
  await upload(urgent.id, "stl", "demo_piramida.stl", demoStl());
  await upload(urgent.id, "photo", "demo_slika.png", await demoPhoto());

  // 9. Invoices for the accountant: one-line PDFs, for work that was delivered.
  const invoices = [
    [dentists.doktor.clinicId, "R-DEMO-001", -24, "180.00", "Krunica, isporučeno"],
    [dentists.sara.clinicId, "R-DEMO-002", -17, "195.50", undefined],
    [dentists.luka.clinicId, "R-DEMO-003", -9, "180.00", "Krunica, isporučeno"],
    [dentists.tin.clinicId, "R-DEMO-004", -3, "540.00", "Most od tri člana"],
  ];
  for (const [clinicId, number, issued, amount, note] of invoices) {
    const bytes = demoPdf(`DEMO - izmisljeni racun ${number}, iznos ${amount} EUR`);
    const started = await call(owner, "start_invoice", {
      p_clinic_id: clinicId,
      p_number: number,
      p_issue_date: day(issued),
      p_due_date: day(issued + 15),
      p_amount: amount,
      p_original_name: `${number}.pdf`,
      p_size_bytes: bytes.length,
      p_note: note,
      p_mime_type: "application/pdf",
    });
    const stored = await owner.storage
      .from(started[0].bucket_name)
      .upload(started[0].object_path, bytes, { contentType: "application/pdf" });
    if (stored.error) throw fail(`Could not store the invoice ${number}`, stored.error);
    await call(owner, "finish_invoice", { p_invoice_id: started[0].invoice_id });
  }

  // 9c. Salaries (Phase 14): what the owner typed for last month and for this one. Last
  //     month is paid out in full; this month two employees have had an advance. Every
  //     figure is invented.
  log("Salaries: two months, typed by the owner");
  const thisMonth = `${day(0).slice(0, 7)}-01`;
  const lastMonth = (() => {
    const date = new Date(`${thisMonth}T00:00:00Z`);
    date.setUTCMonth(date.getUTCMonth() - 1);
    return date.toISOString().slice(0, 10);
  })();
  const salaried = Object.values(employeeIds);
  const SALARIES = [
    { amount: "1450.00", hours: "168" },
    { amount: "1320.00", hours: "168" },
    { amount: "1280.00", hours: "160" },
    { amount: "1250.00", hours: "168" },
    // Half time.
    { amount: "640.00", hours: "84", note: "Pola radnog vremena (demo)." },
  ];
  const salaryRows = (paid) =>
    salaried.map((employeeId, index) => {
      const salary = SALARIES[index % SALARIES.length];
      return {
        employee_id: employeeId,
        amount: salary.amount,
        working_hours: salary.hours,
        paid_out: paid(salary, index),
        note: salary.note ?? null,
      };
    });
  const savedSalaries =
    (await call(owner, "save_salary_month", {
      p_month: lastMonth,
      p_rows: salaryRows((salary) => salary.amount),
    })) +
    (await call(owner, "save_salary_month", {
      p_month: thisMonth,
      p_rows: salaryRows((_salary, index) => (index < 2 ? "500.00" : null)),
    }));
  if (savedSalaries !== salaried.length * 2) {
    throw new Error(
      `The demo should hold ${salaried.length * 2} salary records, and holds ${savedSalaries}.`,
    );
  }

  // 9b. A partner laboratory (the owner, 2026-12-30): another laboratory that orders work
  //     here. It is a clinic of another kind, and its contact person signs in as a dentist
  //     does. Its jobs name no patient. One is finished and one in production, both on an
  //     obračun; one inquiry waits for the owner.
  log("A partner laboratory");
  const partnerLab = await owner
    .from("clinics")
    .insert({
      name: DEMO_PARTNER.name,
      kind: "laboratory",
      address: "Zamišljena obala 4, Osijek",
      phone: "031 000 004",
    })
    .select("id")
    .single();
  if (partnerLab.error) throw fail(`Could not add ${DEMO_PARTNER.name}`, partnerLab.error);
  await addDentist(DEMO_PARTNER.contact, partnerLab.data.id);
  await call(owner, "save_clinic_prices", {
    p_clinic_id: partnerLab.data.id,
    p_prices: [
      { work_type_id: workType.Krunica, price: "150.00" },
      { work_type_id: workType["All-on-4"], price: "2100.00" },
    ],
  });
  const partnerJobs = [
    await finished(DEMO_PARTNER.contact.key, {
      due: -2,
      description: "Cirkonijska krunica prema poslanoj STL datoteci.",
    }),
    await job(DEMO_PARTNER.contact.key, {
      work: "All-on-4",
      due: 12,
      description: "All-on-4 konstrukcija, donja čeljust. Dizajn šalje partnerski laboratorij.",
    }),
  ];
  await advance(partnerJobs[1], 1);
  await inquiry(DEMO_PARTNER.contact.key, {
    work: "Most",
    wanted: 14,
    description: "Ispis mosta od tri člana na titanskom pisaču. STL šaljemo po prihvaćanju.",
  });
  await statementOf(partnerJobs);

  // The free tier: a partner laboratory that receives work. Its owner adds a clinic by
  // hand, the administrator gives the clinic's doctor the account, and three jobs get
  // a typed price and stand at three of the four statuses.
  if (sysAdmin && freeLaboratory) {
    log("The free tier: a partner laboratory with three jobs");
    const free = await openLaboratory({
      admin,
      administrator: firstAccounts.administrator,
      url,
      publishableKey,
      password,
      laboratory: { ...freeLaboratory, tier: "free" },
    });
    const freeClinic = await free
      .from("clinics")
      .insert({ name: freeLaboratory.clinic })
      .select("id")
      .single();
    if (freeClinic.error) throw fail("The free laboratory's clinic", freeClinic.error);
    await giveDoctorAccount({
      admin,
      administrator: firstAccounts.administrator,
      owner: free,
      password,
      clinicId: freeClinic.data.id,
      email: freeLaboratory.dentist.email,
      fullName: freeLaboratory.dentist.fullName,
    });
    const freeDentist = await free
      .from("dentists")
      .select("id")
      .eq("clinic_id", freeClinic.data.id)
      .eq("email", freeLaboratory.dentist.email)
      .single();
    if (freeDentist.error) throw fail("The free laboratory's doctor", freeDentist.error);
    // Nothing is done as this doctor here; the sign-in gives the account its device, as
    // every other doctor of the demo has one.
    await signIn(freeLaboratory.dentist.email);

    const simpleJob = async (workType, price, patient, description) => {
      const type = await free.from("work_types").insert({ name: workType }).select("id").single();
      if (type.error) throw fail(`The work type ${workType}`, type.error);
      return call(free, "create_simple_job", {
        p_clinic_id: freeClinic.data.id,
        p_dentist_id: freeDentist.data.id,
        p_work_type_id: type.data.id,
        p_price: price,
        p_description: description,
        p_patient_name: patient,
      });
    };
    const finishWork = async (jobId) => {
      const step = await free
        .from("job_stages")
        .select("id")
        .eq("job_id", jobId)
        .in("status", ["available", "in_progress"])
        .single();
      if (step.error) throw fail("The step of a free laboratory's job", step.error);
      await call(free, "complete_stage", {
        p_stage_id: step.data.id,
        p_note: "Rad je završen.",
        p_request_id: randomUUID(),
        p_materials: [],
      });
    };
    // Accepted; in work; delivered.
    await simpleJob("Krunica", 120, "Ana Primjer", "Krunica 24, boja A3");
    const inWork = await simpleJob("Most", 310.5, "Marko Uzorak", "Most 34-36");
    await call(free, "start_work", { p_job_id: inWork });
    const delivered = await simpleJob(
      "Nagrizna udlaga",
      85,
      "Iva Pokus",
      "Udlaga za gornju čeljust",
    );
    await call(free, "start_work", { p_job_id: delivered });
    await finishWork(delivered);
    await call(free, "mark_delivered", { p_job_id: delivered, p_method: "owner_delivery" });
  }

  const accounts = [
    { role: "vlasnik", ...DEMO_ACCOUNTS.owner },
    { role: "zaposlenik", ...DEMO_ACCOUNTS.employee },
    ...DEMO_EMPLOYEES.map((person) => ({ role: "zaposlenik", ...person })),
    { role: "doktor", ...DEMO_ACCOUNTS.dentist, clinic: DEMO_CLINIC },
    { role: "doktor", ...SECOND_DEMO_DENTIST, clinic: DEMO_CLINIC },
    ...DEMO_CLINICS.flatMap((clinic) =>
      clinic.dentists.map((person) => ({ role: "doktor", ...person, clinic: clinic.name })),
    ),
    { role: "partner. lab.", ...DEMO_PARTNER.contact, clinic: DEMO_PARTNER.name },
    { role: "računovodstvo", ...DEMO_ACCOUNTS.accountant },
    { role: "čeka odobrenje", ...DEMO_ACCOUNTS.pending },
    { role: "demo (gost)", ...DEMO_VIEWER },
    ...(sysAdmin ? [{ role: "administrator", ...sysAdmin }] : []),
    ...(sysAdmin && secondLaboratory
      ? [{ role: "vlasnik (2. lab.)", ...secondLaboratory.owner, clinic: secondLaboratory.name }]
      : []),
    ...(sysAdmin && freeLaboratory
      ? [
          { role: "vlasnik (besplatni)", ...freeLaboratory.owner, clinic: freeLaboratory.name },
          { role: "doktor (besplatni)", ...freeLaboratory.dentist, clinic: freeLaboratory.clinic },
        ]
      : []),
  ].map(({ role, email, fullName, clinic }) => ({ role, email, name: fullName, clinic }));

  // 10. What was promised is what is there, or this is not a demo to show anybody.
  const money = (await call(owner, "finance_overview", {}))[0];
  for (const [what, expected] of Object.entries(DEMO_MONEY)) {
    if (Number(money[what]) !== expected) {
      throw new Error(`The demo's ${what} should be ${expected}, and is ${money[what]}.`);
    }
  }
  const summary = await demoSummary(owner);
  for (const [what, expected] of Object.entries(DEMO_PROMISE)) {
    if (summary[what] !== expected) {
      throw new Error(`The demo should hold ${expected} ${what}, and holds ${summary[what]}.`);
    }
  }
  if (jobCount !== DEMO_PROMISE.jobs) {
    throw new Error(`The demo made ${jobCount} jobs instead of ${DEMO_PROMISE.jobs}.`);
  }

  return {
    jobs: jobCount,
    summary,
    accounts,
    // What an authenticator app needs to give the demo owner's codes.
    ownerSecondStep: { secret: firstAccounts.ownerSecret, uri: firstAccounts.ownerSecretUri },
    // And the same for each doctor and contact person of the demo, by address.
    clinicSecondSteps: [...deviceKeys].map(([email, secret]) => ({ email, secret })),
  };
}
