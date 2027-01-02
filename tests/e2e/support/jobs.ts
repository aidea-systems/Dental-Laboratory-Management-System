import { expect, type Page, type TestInfo } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";
import {
  adminClient,
  hashInvitationToken,
  inviteAndAccept,
} from "../../../scripts/lib/accounts.mjs";
import { setUpSecondStep } from "../../../scripts/lib/second-step.mjs";
import { totpCode } from "../../../scripts/lite/totp.mjs";
import {
  apiClient,
  apiSignIn,
  DEMO_ACCOUNTS,
  DEMO_ADMIN,
  DEMO_CLINIC,
  DEMO_PASSWORD,
  OWNER_SECOND_STEP,
  secretKey,
  supabaseUrl,
  uniqueEmail,
  uniqueName,
} from "./env";

// Data that tests make for themselves, over the API, the way the owner's screens do it.
// Everything is invented, and every test makes its own: tests run side by side against one
// database, and the shared demo accounts are never changed.

export const ownerApi = () => apiSignIn(DEMO_ACCOUNTS.owner.email, DEMO_PASSWORD);

export interface ClinicAndDentist {
  clinicId: string;
  dentistId: string;
  dentistName: string;
}

/** The demo clinic and its dentist with a login, as ids. */
export async function demoClinic(api: SupabaseClient): Promise<ClinicAndDentist> {
  const clinic = await api.from("clinics").select("id").eq("name", DEMO_CLINIC).single();
  expect(clinic.error).toBeNull();
  const dentist = await api
    .from("dentists")
    .select("id, full_name")
    .eq("clinic_id", clinic.data?.id)
    .not("profile_id", "is", null)
    .order("created_at")
    .limit(1)
    .single();
  expect(dentist.error).toBeNull();
  return {
    clinicId: clinic.data?.id as string,
    dentistId: dentist.data?.id as string,
    dentistName: dentist.data?.full_name as string,
  };
}

export async function addWorkType(api: SupabaseClient, name: string): Promise<string> {
  const added = await api.from("work_types").insert({ name }).select("id").single();
  expect(added.error, `work type ${name}`).toBeNull();
  return added.data?.id as string;
}

export async function addTemplate(
  api: SupabaseClient,
  name: string,
  stages: string[],
): Promise<string> {
  const saved = await api.rpc("save_template", {
    p_name: name,
    p_stages: stages.map((stage) => ({ name: stage })),
  });
  expect(saved.error, `template ${name}`).toBeNull();
  return saved.data as string;
}

/** A work type and a three-stage template that belong to this test alone. */
export async function ownCatalogue(api: SupabaseClient, testInfo: TestInfo) {
  const workTypeName = uniqueName("Krunica", testInfo);
  const templateName = uniqueName("Predložak", testInfo);
  const [workTypeId, templateId] = await Promise.all([
    addWorkType(api, workTypeName),
    addTemplate(api, templateName, ["Priprema", "Izrada", "Kontrola"]),
  ]);
  return { workTypeName, templateName, workTypeId, templateId };
}

export interface NewJob {
  id: string;
  clinicId: string;
}

/**
 * Every job has a patient (the owner's decision of 2026-12-30). A test that does not care
 * whose its job is gets this invented one; jobs of one clinic that share it can go on one
 * "obračun".
 */
export const TEST_PATIENT = "Izmišljeni Pacijent";

/** A started job of this test's own, in the demo clinic unless another one is given. */
export async function newJob(
  owner: SupabaseClient,
  testInfo: TestInfo,
  clinic?: ClinicAndDentist,
): Promise<NewJob> {
  const [place, catalogue] = await Promise.all([
    clinic ?? demoClinic(owner),
    ownCatalogue(owner, testInfo),
  ]);
  const created = await owner.rpc("create_job", {
    p_clinic_id: place.clinicId,
    p_dentist_id: place.dentistId,
    p_work_type_id: catalogue.workTypeId,
    p_template_id: catalogue.templateId,
    p_patient_name: TEST_PATIENT,
  });
  expect(created.error, "create_job").toBeNull();
  return { id: created.data as string, clinicId: place.clinicId };
}

export interface ProductionJob extends NewJob {
  number: string;
  workTypeName: string;
  /** The ids of its stages, in order: "Priprema", "Izrada", "Kontrola". */
  stageIds: string[];
}

/**
 * A started job for the production tests: urgent, so it is among the first on every list
 * whatever other tests have made, with a lab instruction and an invented patient (whom an
 * employee must never see).
 */
export async function newProductionJob(
  owner: SupabaseClient,
  testInfo: TestInfo,
  details: { patientName?: string; labInstruction?: string } = {},
): Promise<ProductionJob> {
  const [place, catalogue] = await Promise.all([demoClinic(owner), ownCatalogue(owner, testInfo)]);
  const created = await owner.rpc("create_job", {
    p_clinic_id: place.clinicId,
    p_dentist_id: place.dentistId,
    p_work_type_id: catalogue.workTypeId,
    p_template_id: catalogue.templateId,
    p_priority: "urgent",
    p_patient_name: details.patientName ?? TEST_PATIENT,
    p_lab_instruction: details.labInstruction,
  });
  expect(created.error, "create_job").toBeNull();
  const id = created.data as string;

  const [job, stages] = await Promise.all([
    owner.from("jobs").select("number").eq("id", id).single(),
    owner.from("job_stages").select("id").eq("job_id", id).order("sequence"),
  ]);
  expect(job.error).toBeNull();
  expect(stages.error).toBeNull();
  return {
    id,
    clinicId: place.clinicId,
    number: job.data?.number as string,
    workTypeName: catalogue.workTypeName,
    stageIds: (stages.data ?? []).map((stage) => stage.id as string),
  };
}

export interface OwnMaterial {
  id: string;
  name: string;
  unit: string;
  lotId: string;
  lotNumber: string;
  purchaseId: string;
}

/** A day near today, as the database writes it. Yesterday is never "in the future". */
export function dayFromToday(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

/**
 * A material of this test's own with one purchased LOT (invented supplier and price).
 * Quantities and prices are sent as text, so nothing is rounded on the way.
 */
export async function newMaterial(
  owner: SupabaseClient,
  testInfo: TestInfo,
  details: {
    unit?: string;
    quantity?: string;
    unitPrice?: string;
    minStock?: string;
    expiryDate?: string;
  } = {},
): Promise<OwnMaterial> {
  const name = uniqueName("Cirkon probni", testInfo);
  const unit = details.unit ?? "g";
  const lotNumber = `L-${Math.floor(Math.random() * 1e8)}`;
  const created = await owner.rpc("create_material", {
    p_name: name,
    p_unit: unit,
    p_min_stock: details.minStock,
  });
  expect(created.error, "create_material").toBeNull();
  const id = created.data as string;

  const received = await owner.rpc("receive_material", {
    p_material_id: id,
    p_lot_number: lotNumber,
    p_quantity: details.quantity ?? "50",
    p_expiry_date: details.expiryDate,
    p_supplier: "Dental opskrba probna d.o.o.",
    p_unit_price: details.unitPrice ?? "2.50",
    p_purchase_date: dayFromToday(-1),
  });
  expect(received.error, "receive_material").toBeNull();
  const row = (received.data as { received_lot_id: string; recorded_purchase_id: string }[])[0];
  return {
    id,
    name,
    unit,
    lotNumber,
    lotId: row?.received_lot_id as string,
    purchaseId: row?.recorded_purchase_id as string,
  };
}

/** What is left of a LOT, as the database holds it. */
export async function lotRemaining(api: SupabaseClient, lotId: string): Promise<number> {
  const lot = await api.from("material_lots").select("remaining_qty").eq("id", lotId).single();
  expect(lot.error, "the LOT").toBeNull();
  return Number(lot.data?.remaining_qty);
}

export interface OwnEmployee {
  id: string;
  name: string;
  /** The employee's own API session. */
  api: SupabaseClient;
  /** For signing in on screen. The account belongs to one test, which may log it out. */
  email: string;
  password: string;
}

/**
 * An employee who belongs to one test: invited by the owner and accepted, the way the
 * invitation page does it. The shared demo employee is never used for production tests:
 * its "Moji poslovi" would hold the jobs of every test at once.
 */
export async function newEmployee(
  owner: SupabaseClient,
  testInfo: TestInfo,
  firstName: string,
): Promise<OwnEmployee> {
  const email = uniqueEmail("zaposlenik", testInfo);
  const password = "Zaposlenik-proba-1";
  const name = uniqueName(firstName, testInfo);

  await inviteAndAccept({
    admin: adminClient(supabaseUrl, secretKey),
    inviter: owner,
    email,
    password,
    fullName: name,
    role: "employee",
    clinicId: undefined,
  });
  const profile = await owner.from("profiles").select("id").eq("email", email).single();
  expect(profile.error, "the new employee's profile").toBeNull();

  return {
    id: profile.data?.id as string,
    name,
    email,
    password,
    api: await apiSignIn(email, password),
  };
}

export interface OwnDentist extends ClinicAndDentist {
  /** The dentist's own API session. */
  api: SupabaseClient;
  clinicName: string;
  /** For signing in on screen. The account belongs to one test, which may log it out. */
  email: string;
  password: string;
}

/**
 * A second clinic with a dentist who can sign in: the owner adds the clinic, the invented
 * system administrator invites the dentist into it (every account of a doctor is the
 * administrator's to give), and the dentist accepts, the way the invitation page does
 * it. The clinic is the owner's laboratory's from the start, and stays KEPT by it.
 *
 * Nobody registers by themselves, and with several laboratories a login nobody invited
 * is the administrator's to approve, into a clinic that works with no laboratory yet: a
 * test that needs a clinic to work with never starts from there.
 */
export async function newClinicWithDentist(
  owner: SupabaseClient,
  testInfo: TestInfo,
  // What the owner's form "Nova ordinacija" would say. Said when the clinic is added:
  // once its doctor has an account, the clinic's name is its own people's to change.
  options: { kind?: "clinic" | "laboratory"; clinicName?: string } = {},
): Promise<OwnDentist> {
  const email = uniqueEmail("doktor.druga", testInfo);
  const password = "Druga-ordinacija-1";
  const dentistName = uniqueName("Doktor Druge", testInfo);
  const clinicName = options.clinicName ?? uniqueName("Ordinacija Druga", testInfo);

  const clinic = await owner
    .from("clinics")
    .insert({ name: clinicName, kind: options.kind ?? "clinic" })
    .select("id")
    .single();
  expect(clinic.error, "the new clinic").toBeNull();
  const clinicId = clinic.data?.id as string;

  await inviteAndAccept({
    admin: adminClient(supabaseUrl, secretKey),
    inviter: await apiSignIn(DEMO_ADMIN.email, DEMO_PASSWORD),
    email,
    password,
    fullName: dentistName,
    role: "dentist",
    clinicId,
  });

  const record = await owner
    .from("dentists")
    .select("id")
    .eq("clinic_id", clinicId)
    .eq("email", email)
    .single();
  expect(record.error, "the new dentist").toBeNull();

  return {
    clinicId,
    dentistId: record.data?.id as string,
    dentistName,
    clinicName,
    email,
    password,
    api: await apiSignIn(email, password),
  };
}

export interface OwnLaboratory {
  id: string;
  name: string;
  /** For signing in on screen (`signInLaboratoryOwner`). The account is the test's own. */
  email: string;
  password: string;
  /** The owner's own API session, past the second step. */
  api: SupabaseClient;
  /** The key of the owner's device; null while the second step is switched off. */
  secret: string | null;
}

/**
 * A laboratory of the test's own, with its owner: opened by the invented administrator
 * the way the page "Laboratoriji" opens one (the laboratory and the invitation of its
 * owner in one step), accepted the way the invitation page accepts. It is empty: no
 * clinic, no work type, nobody but the owner. The second laboratory the stack starts
 * with is shared and never changed; a test that needs one to change makes this.
 */
export async function newLaboratory(
  testInfo: TestInfo,
  // "Paket" in the administrator's form: a full laboratory unless the test says free.
  options: { tier?: "full" | "free" } = {},
): Promise<OwnLaboratory> {
  const name = uniqueName("Laboratorij Probe", testInfo);
  const email = uniqueEmail("vlasnik.probe", testInfo);
  const password = "Laboratorij-probe-1";
  const token = hashInvitationToken(randomBytes(32).toString("base64url"));

  const administrator = await apiSignIn(DEMO_ADMIN.email, DEMO_PASSWORD);
  const made = await administrator.rpc("create_laboratory", {
    p_name: name,
    p_owner_email: email,
    p_owner_name: uniqueName("Vlasnik Probe", testInfo),
    p_token_hash: token,
    p_tier: options.tier ?? "full",
  });
  expect(made.error, "create_laboratory").toBeNull();

  const server = adminClient(supabaseUrl, secretKey);
  const login = await server.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    app_metadata: { onboarding: "invitation" },
  });
  expect(login.error, "the new owner's login").toBeNull();
  const accepted = await server.rpc("redeem_invitation", {
    p_token_hash: token,
    p_user_id: login.data.user?.id as string,
  });
  expect(accepted.error, "the new owner accepting").toBeNull();

  const api = apiClient();
  const signedIn = await api.auth.signInWithPassword({ email, password });
  expect(signedIn.error, "the new owner signing in").toBeNull();
  const device = OWNER_SECOND_STEP
    ? await setUpSecondStep(api, { deviceName: "Proba", issuer: name })
    : null;

  // `create_laboratory` answers with the invitation, as `create_invitation` does: the
  // laboratory's id is what its owner reads, the one laboratory there is for them.
  const own = await api.from("laboratories").select("id").single();
  expect(own.error, "the new owner's laboratory").toBeNull();

  return {
    id: own.data?.id as string,
    name,
    email,
    password,
    api,
    secret: device?.secret ?? null,
  };
}

/** Signs the owner of a test's own laboratory in on the login page: password, then code. */
export async function signInLaboratoryOwner(page: Page, laboratory: OwnLaboratory) {
  await page.goto("/prijava");
  await page.getByLabel("E-pošta").fill(laboratory.email);
  await page.getByLabel("Lozinka", { exact: true }).fill(laboratory.password);
  await page.getByRole("button", { name: "Prijavi se" }).click();
  if (laboratory.secret) {
    await expect(page).toHaveURL(/\/dva-koraka/);
    await page.getByLabel("Kod iz aplikacije").fill(totpCode(laboratory.secret));
    await page.getByRole("button", { name: "Potvrdi", exact: true }).click();
  }
  await expect(page).toHaveURL(/\/vlasnik$/);
}

/**
 * A partner laboratory with a contact person who can sign in: a clinic of the test's own,
 * marked as a laboratory the way the owner's form "Vrsta" marks it.
 */
export async function newPartnerLaboratory(
  owner: SupabaseClient,
  testInfo: TestInfo,
): Promise<OwnDentist> {
  // A name of its own, so that a test can look for a clinic's words on its screens.
  return newClinicWithDentist(owner, testInfo, {
    kind: "laboratory",
    clinicName: uniqueName("Laboratorij Partner", testInfo),
  });
}

export interface NewInquiry {
  id: string;
  number: string;
}

/**
 * An inquiry sent over the API by a dentist, the way "Novi upit" sends it. The clinic is
 * not among the things sent: the database takes it from the dentist's account.
 */
export async function newInquiry(
  dentist: SupabaseClient,
  workTypeId: string,
  details: {
    description?: string;
    requestedDate?: string;
    patientName?: string;
    patientReference?: string;
    caseDescription?: string;
  } = {},
): Promise<NewInquiry> {
  const sent = await dentist.rpc("submit_inquiry", {
    p_work_type_id: workTypeId,
    p_description: details.description,
    p_requested_date: details.requestedDate,
    p_patient_name: details.patientName ?? TEST_PATIENT,
    p_patient_reference: details.patientReference,
    p_case_description: details.caseDescription,
  });
  expect(sent.error, "submit_inquiry").toBeNull();
  const id = sent.data as string;
  const row = await dentist.from("jobs").select("number").eq("id", id).single();
  expect(row.error, "the inquiry just sent").toBeNull();
  return { id, number: row.data?.number as string };
}

/** The stages of a job made by `newClinicJob`, in order. */
export interface OwnInvoice {
  id: string;
  number: string;
  /** As the database keeps it: `125.50`. */
  amount: string;
  fileName: string;
  /** What was uploaded as the PDF: invented bytes. */
  bytes: Buffer;
}

/** A date as the database writes it, `days` from today in Zagreb. */
function zagrebDay(days: number): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zagreb" }).format(new Date());
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * An invoice the owner has uploaded (D27), made over the API in the three steps the
 * screen takes. The accountant's list is shared by every test: find the invoice by its
 * number, which no other test uses.
 */
export async function newInvoice(
  owner: SupabaseClient,
  testInfo: TestInfo,
  clinicId: string,
  details: { amount?: string; issuedDaysAgo?: number; note?: string } = {},
): Promise<OwnInvoice> {
  const stamp = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
  const number = `R-${testInfo.project.name.slice(0, 1)}${stamp}`.toUpperCase();
  const amount = details.amount ?? "125.50";
  const fileName = `racun-${stamp}.pdf`;
  const bytes = Buffer.from(`%PDF-1.4 izmisljeni racun ${number}\n%%EOF\n`);

  const started = await owner
    .rpc("start_invoice", {
      p_clinic_id: clinicId,
      p_number: number,
      p_issue_date: zagrebDay(-(details.issuedDaysAgo ?? 3)),
      p_amount: amount,
      p_original_name: fileName,
      p_size_bytes: bytes.length,
      p_note: details.note,
      p_mime_type: "application/pdf",
    })
    .single<{ invoice_id: string; bucket_name: string; object_path: string }>();
  expect(started.error, `start invoice ${number}`).toBeNull();
  const upload = started.data as NonNullable<typeof started.data>;

  const stored = await owner.storage.from(upload.bucket_name).upload(upload.object_path, bytes, {
    contentType: "application/pdf",
    cacheControl: "0",
  });
  expect(stored.error, `store invoice ${number}`).toBeNull();
  const finished = await owner.rpc("finish_invoice", { p_invoice_id: upload.invoice_id });
  expect(finished.error, `finish invoice ${number}`).toBeNull();

  return { id: upload.invoice_id, number, amount, fileName, bytes };
}

export interface Stored {
  fileId: string;
  versionId: string;
  path: string;
  name: string;
}

/** A clinic file put on a job by the owner and shared with the clinic. */
export async function sharedFile(
  owner: SupabaseClient,
  jobId: string,
  category: "stl" | "photo",
  name: string,
  bytes: Buffer,
): Promise<Stored> {
  const started = await owner
    .rpc("start_file_upload", {
      p_job_id: jobId,
      p_category: category,
      p_original_name: name,
      p_size_bytes: bytes.length,
    })
    .single<{ version_id: string; parent_file_id: string; object_path: string }>();
  expect(started.error, `start ${name}`).toBeNull();
  const upload = started.data as NonNullable<typeof started.data>;
  const stored = await owner.storage.from("clinic-files").upload(upload.object_path, bytes, {
    contentType: "application/octet-stream",
    cacheControl: "0",
  });
  expect(stored.error, `store ${name}`).toBeNull();
  const finished = await owner.rpc("finish_file_upload", { p_version_id: upload.version_id });
  expect(finished.error, `finish ${name}`).toBeNull();
  const shared = await owner.rpc("set_file_shared", {
    p_file_id: upload.parent_file_id,
    p_shared: true,
  });
  expect(shared.error, `share ${name}`).toBeNull();
  return {
    fileId: upload.parent_file_id,
    versionId: upload.version_id,
    path: upload.object_path,
    name,
  };
}

/** What every test that makes an invoice enters as the laboratory's details: invented. */
export const INVOICE_ISSUER = {
  name: "Zubotehnički laboratorij Demo",
  address: "Ulica lipa 5, 10000 Zagreb",
  oib: "12345678903",
  iban: "HR1210010051863000160",
  contact: "01 555 0100",
  footer: "Izmišljena napomena o PDV-u za probu.",
} as const;

/**
 * The laboratory's details for invoices: one setting for the whole laboratory, shared by
 * every test. Each test enters the same values, so they can run at the same time.
 */
export async function invoiceSettings(owner: SupabaseClient) {
  const saved = await owner.rpc("set_invoice_settings", {
    p_issuer_name: INVOICE_ISSUER.name,
    p_issuer_address: INVOICE_ISSUER.address,
    p_issuer_oib: INVOICE_ISSUER.oib,
    p_issuer_iban: INVOICE_ISSUER.iban,
    p_issuer_contact: INVOICE_ISSUER.contact,
    p_footer_note: INVOICE_ISSUER.footer,
    p_payment_days: 15,
    p_number_format: "{n}/{y}",
  });
  expect(saved.error, "set_invoice_settings").toBeNull();
}

export interface MadeInvoice {
  id: string;
  number: string;
}

export interface MadeStatement {
  id: string;
  number: string;
}

/**
 * An "obračun" of priced jobs of one dentist and one patient, over the API. Its number
 * comes from the laboratory's counter: read it here.
 */
export async function newStatement(
  owner: SupabaseClient,
  jobIds: string[],
): Promise<MadeStatement> {
  const made = await owner.rpc("create_statement", {
    p_job_ids: jobIds,
    p_request_key: crypto.randomUUID(),
  });
  expect(made.error, "create_statement").toBeNull();
  const id = made.data as string;
  const row = await owner.from("statements").select("number").eq("id", id).single();
  expect(row.error, "the statement just made").toBeNull();
  return { id, number: row.data?.number as string };
}

/**
 * An R1 invoice of finished, priced jobs, over the API, with invented bytes as its PDF.
 * An invoice is made only from an "obračun": the jobs go on a new one first, unless
 * `statementId` names the one they are on. Its number comes from the laboratory's
 * counter: read it here.
 */
export async function newMadeInvoice(
  owner: SupabaseClient,
  clinicId: string,
  jobIds: string[],
  details: { dueDate?: string; withPdf?: boolean; statementId?: string } = {},
): Promise<MadeInvoice> {
  await invoiceSettings(owner);
  const statementId = details.statementId ?? (await newStatement(owner, jobIds)).id;
  const made = await owner.rpc("create_invoice", {
    p_statement_id: statementId,
    p_job_ids: jobIds,
    p_request_key: crypto.randomUUID(),
    p_due_date: details.dueDate,
  });
  expect(made.error, "create_invoice").toBeNull();
  const id = made.data as string;
  const placed = await owner.from("invoices").select("clinic_id").eq("id", id).single();
  expect(placed.data?.clinic_id, "the clinic of the invoice").toBe(clinicId);
  const row = await owner
    .from("invoices")
    .select("number, storage_path, bucket")
    .eq("id", id)
    .single();
  expect(row.error, "the invoice just made").toBeNull();

  if (details.withPdf !== false) {
    const bytes = Buffer.from(`%PDF-1.4 izmisljeni racun ${row.data?.number}\n%%EOF\n`);
    const stored = await owner.storage
      .from(row.data?.bucket as string)
      .upload(row.data?.storage_path as string, bytes, {
        contentType: "application/pdf",
        cacheControl: "0",
      });
    expect(stored.error, "store the PDF of the invoice").toBeNull();
    const finished = await owner.rpc("finish_invoice", { p_invoice_id: id });
    expect(finished.error, "finish_invoice").toBeNull();
  }
  return { id, number: row.data?.number as string };
}

/**
 * Moves the dates of an invoice this many days into the past (an invoice that is
 * overdue). Only the local stack can: no account may change the dates of a made invoice.
 */
export async function ageInvoice(invoiceId: string, days: number) {
  const response = await fetch(`${supabaseUrl}/__lite/age-invoice?id=${invoiceId}&days=${days}`);
  expect(response.status, "the local stack's helper").toBe(200);
  expect(((await response.json()) as { invoices: number }).invoices, "the invoice to age").toBe(1);
}

/**
 * A clinic's purchase order made from an invoice, as they were made until 2027-01-02 (an
 * order is now made from the job's page). Those that exist stay downloadable on the
 * doctor's "Računi", so the tests need one. Only the local stack can make it. Answers
 * with its number.
 */
export async function oldInvoiceOrder(invoiceId: string): Promise<string> {
  const response = await fetch(`${supabaseUrl}/__lite/old-order?invoice=${invoiceId}`);
  expect(response.status, "the local stack's helper").toBe(200);
  return ((await response.json()) as { number: string }).number;
}

export const PLAIN_STAGES = ["Priprema", "Izrada", "Kontrola"] as const;
/** The same with a prototype the dentist approves in the middle (SRS 9.1). */
export const PROTOTYPE_STAGES = ["Izrada prototipa", "Odobrenje prototipa", "Završna obrada"];

export interface ClinicJob extends NewJob {
  number: string;
  /** The ids of its stages, in order. */
  stageIds: string[];
}

/**
 * A started job in a clinic of the test's own, so that the test's dentist sees it and
 * nobody else's dentist does. Urgent, so it is near the top of every list. With
 * `prototype` its second stage is a prototype approval; `stageNames` gives it stages of
 * the test's own, and `expectedDate` a deadline (the owner may enter one that has passed).
 */
export async function newClinicJob(
  owner: SupabaseClient,
  testInfo: TestInfo,
  clinic: ClinicAndDentist,
  details: {
    prototype?: boolean;
    patientName?: string;
    /** A job of a partner laboratory: the one kind of job that needs no patient. */
    noPatient?: boolean;
    labInstruction?: string;
    stageNames?: string[];
    expectedDate?: string;
    priority?: "normal" | "high" | "urgent";
    description?: string;
  } = {},
): Promise<ClinicJob> {
  const stages = details.prototype
    ? PROTOTYPE_STAGES.map((name, index) => ({
        name,
        kind: index === 1 ? "prototype_approval" : "production",
      }))
    : (details.stageNames ?? PLAIN_STAGES).map((name) => ({ name, kind: "production" }));
  const [workTypeId, template] = await Promise.all([
    addWorkType(owner, uniqueName("Most", testInfo)),
    owner.rpc("save_template", { p_name: uniqueName("Predložak", testInfo), p_stages: stages }),
  ]);
  expect(template.error, "save_template").toBeNull();

  const created = await owner.rpc("create_job", {
    p_clinic_id: clinic.clinicId,
    p_dentist_id: clinic.dentistId,
    p_work_type_id: workTypeId,
    p_template_id: template.data as string,
    p_priority: details.priority ?? "urgent",
    p_patient_name: details.noPatient ? undefined : (details.patientName ?? TEST_PATIENT),
    p_lab_instruction: details.labInstruction,
    p_expected_date: details.expectedDate,
    p_description: details.description,
  });
  expect(created.error, "create_job").toBeNull();
  const id = created.data as string;

  const [job, rows] = await Promise.all([
    owner.from("jobs").select("number").eq("id", id).single(),
    owner.from("job_stages").select("id").eq("job_id", id).order("sequence"),
  ]);
  expect(job.error).toBeNull();
  expect(rows.error).toBeNull();
  return {
    id,
    clinicId: clinic.clinicId,
    number: job.data?.number as string,
    stageIds: (rows.data ?? []).map((stage) => stage.id as string),
  };
}

/**
 * Completes a stage over the API, with no material used: as the owner (a stage that is
 * free or in somebody's hands) or as the employee who has it.
 */
export async function completeStage(api: SupabaseClient, stageId: string, note = "Gotovo.") {
  const completed = await api.rpc("complete_stage", {
    p_stage_id: stageId,
    p_note: note,
    p_request_id: crypto.randomUUID(),
    p_materials: [],
  });
  expect(completed.error, "complete_stage").toBeNull();
}

/**
 * Takes a job through all of its stages over the API, as the owner, with no material
 * used: the job is GOTOVO afterwards and its delivery record says "completed".
 */
export async function finishJob(owner: SupabaseClient, job: { id: string; stageIds: string[] }) {
  for (const stageId of job.stageIds) await completeStage(owner, stageId);
  const state = await owner.from("jobs").select("status").eq("id", job.id).single();
  expect(state.data?.status, "the job after its last stage").toBe("done");
}

/**
 * Moves the closing of a finished job this many years into the past (Phase 10: a
 * retention period that has ended). Only the local stack can: no account may change
 * these dates.
 */
export async function ageJob(number: string, years: number) {
  const response = await fetch(
    `${supabaseUrl}/__lite/age-job?number=${encodeURIComponent(number)}&years=${years}`,
  );
  expect(response.status, "the local stack's helper").toBe(200);
  expect(((await response.json()) as { jobs: number }).jobs, "the job to age").toBe(1);
}

/** The delivery record of a job that counts now (SRS 13). */
export async function deliveryOf(owner: SupabaseClient, jobId: string) {
  const delivery = await owner
    .from("deliveries")
    .select("method, status, delivered_at, confirmed_by")
    .eq("job_id", jobId)
    .eq("is_current", true)
    .maybeSingle();
  expect(delivery.error, "the delivery").toBeNull();
  return delivery.data;
}

/** The stages of a job as the database holds them, by round and position. */
export async function stagesOf(owner: SupabaseClient, jobId: string) {
  const rows = await owner
    .from("job_stages")
    .select("id, round, sequence, name, status, assignee_id")
    .eq("job_id", jobId)
    .order("round")
    .order("sequence");
  expect(rows.error, "the stages").toBeNull();
  return rows.data ?? [];
}

/** The status of a job, and what it returns to after a correction. */
export async function jobState(owner: SupabaseClient, jobId: string) {
  const job = await owner
    .from("jobs")
    .select("status, correction_from, completed_at, current_stage_name")
    .eq("id", jobId)
    .single();
  expect(job.error, "the job").toBeNull();
  return job.data;
}
