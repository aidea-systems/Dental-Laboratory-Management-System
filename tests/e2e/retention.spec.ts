import { expect, test, type Page } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { apiSignIn, authFile, DEMO_ACCOUNTS, DEMO_PASSWORD, uniqueName } from "./support/env";
import {
  ageJob,
  finishJob,
  newClinicJob,
  newClinicWithDentist,
  ownerApi,
  type ClinicJob,
} from "./support/jobs";
import { invented, statusWith } from "./support/screen";

// Phase 10: retention. "Retention settings per category, notice before expiry, controlled
// deletion with confirmation."
//
// The periods are one setting for the whole laboratory, and this file runs twice at once
// (desktop and mobile) beside every other test: it enters the same period each time,
// never removes it, and looks only at jobs of its own. That nothing expires while no
// period is entered is checked in the database's own tests (230_retention).

const YEARS = "5";

/** A scan from the clinic, shared with it, and a file of the laboratory's own. */
async function filesOf(owner: SupabaseClient, job: ClinicJob) {
  const scan = invented("sken pacijenta.stl", 2048);
  const started = await owner
    .rpc("start_file_upload", {
      p_job_id: job.id,
      p_category: "stl",
      p_original_name: scan.name,
      p_size_bytes: scan.buffer.length,
    })
    .single<{ version_id: string; parent_file_id: string; object_path: string }>();
  expect(started.error, "start the scan").toBeNull();
  const upload = started.data as NonNullable<typeof started.data>;
  const stored = await owner.storage
    .from("clinic-files")
    .upload(upload.object_path, scan.buffer, { contentType: "application/octet-stream" });
  expect(stored.error, "store the scan").toBeNull();
  expect(
    (await owner.rpc("finish_file_upload", { p_version_id: upload.version_id })).error,
  ).toBeNull();
  expect(
    (await owner.rpc("set_file_shared", { p_file_id: upload.parent_file_id, p_shared: true }))
      .error,
  ).toBeNull();

  const note = invented("biljeska laboratorija.pdf", 1024);
  const begun = await owner
    .rpc("start_internal_file", {
      p_job_id: job.id,
      p_original_name: note.name,
      p_size_bytes: note.buffer.length,
    })
    .single<{ file_id: string; object_path: string }>();
  expect(begun.error, "start the laboratory's file").toBeNull();
  const internal = begun.data as NonNullable<typeof begun.data>;
  const kept = await owner.storage
    .from("internal-files")
    .upload(internal.object_path, note.buffer, { contentType: "application/pdf" });
  expect(kept.error, "store the laboratory's file").toBeNull();
  expect(
    (await owner.rpc("finish_internal_file", { p_file_id: internal.file_id })).error,
  ).toBeNull();

  return { scanPath: upload.object_path, notePath: internal.object_path };
}

/** A finished, delivered job of the test's own clinic, with a patient and two files. */
async function closedJob(
  owner: SupabaseClient,
  testInfo: Parameters<typeof newClinicJob>[1],
  clinic: Parameters<typeof newClinicJob>[2],
  patient: string,
) {
  const job = await newClinicJob(owner, testInfo, clinic, { patientName: patient });
  const files = await filesOf(owner, job);
  await finishJob(owner, job);
  expect(
    (await owner.rpc("mark_delivered", { p_job_id: job.id, p_method: "courier" })).error,
  ).toBeNull();
  return { ...job, ...files };
}

const section = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

async function enterPeriod(page: Page, name: string) {
  const card = section(page, name);
  await card.getByRole("textbox", { name: /Rok čuvanja/ }).fill(YEARS);
  await card.getByRole("button", { name: "Spremi" }).click();
  await expect(
    card.getByRole("status").filter({ hasText: "Rok čuvanja je spremljen." }),
  ).toBeVisible();
  await expect(card.getByText("Čuva se 5 godina")).toBeVisible();
}

test.describe("the owner", () => {
  test.use({ storageState: authFile("owner") });

  test("sets a period, is told when it has passed, and deletes with the job's number typed", async ({
    page,
  }, testInfo) => {
    test.setTimeout(90_000);
    const owner = await ownerApi();
    const clinic = await newClinicWithDentist(owner, testInfo);
    const patient = uniqueName("Pacijent Davni", testInfo);
    const recentPatient = uniqueName("Pacijent Nedavni", testInfo);
    const old = await closedJob(owner, testInfo, clinic, patient);
    const recent = await closedJob(owner, testInfo, clinic, recentPatient);
    await ageJob(old.number, 6);

    await page.goto("/vlasnik/postavke");
    await page.getByRole("link", { name: /Čuvanje podataka/ }).click();
    await expect(page).toHaveURL(/\/vlasnik\/postavke\/cuvanje-podataka$/);
    await expect(page.getByText("Ništa se ne briše samo od sebe.")).toBeVisible();

    // A period that is not a whole number of years is refused with a sentence.
    const patients = section(page, "Podaci o pacijentu");
    await patients.getByRole("textbox", { name: /Rok čuvanja/ }).fill("pet");
    await patients.getByRole("button", { name: "Spremi" }).click();
    await expect(
      patients.getByText("Upišite cijeli broj godina, od 1 do 100, ili ostavite prazno."),
    ).toBeVisible();

    await enterPeriod(page, "Podaci o pacijentu");
    await enterPeriod(page, "Datoteke posla");

    // The job closed six years ago is past the period; the one closed today is not listed.
    const row = patients.getByRole("listitem").filter({ hasText: old.number });
    await expect(row).toBeVisible();
    await expect(row).toContainText("Rok istekao");
    await expect(row).toContainText(clinic.clinicName);
    await expect(patients.getByRole("listitem").filter({ hasText: recent.number })).toHaveCount(0);
    // The list names a job and a clinic, never a patient.
    await expect(page.getByText(patient)).toHaveCount(0);

    // The notice is on the owner's first page.
    await page.goto("/vlasnik");
    const notice = section(page, "Čuvanje podataka");
    await expect(notice).toContainText("Rok čuvanja je istekao za");
    await notice.getByRole("link", { name: "Otvori čuvanje podataka" }).click();
    await expect(page).toHaveURL(/\/vlasnik\/postavke\/cuvanje-podataka$/);

    // Deleting asks for the job's number, and another number deletes nothing.
    await row.getByRole("button", { name: `Obriši podatke o pacijentu ${old.number}` }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("Ovo se ne može vratiti.");
    await dialog.getByLabel("Upišite broj posla za potvrdu").fill(recent.number);
    await dialog.getByRole("button", { name: "Obriši trajno" }).click();
    await expect(dialog.getByText("Upisani broj nije broj ovog posla.")).toBeVisible();
    const still = await owner
      .from("job_patient_data")
      .select("patient_name")
      .eq("job_id", old.id)
      .single();
    expect(still.data?.patient_name).toBe(patient);

    await dialog.getByLabel("Upišite broj posla za potvrdu").fill(old.number.toLowerCase());
    await dialog.getByRole("button", { name: "Obriši trajno" }).click();
    await expect(
      statusWith(page, `Podaci o pacijentu za posao ${old.number} su obrisani.`),
    ).toBeVisible();
    await expect(patients.getByRole("listitem").filter({ hasText: old.number })).toHaveCount(0);

    // Gone from the job, and from the audit log's old entries; the other job keeps its own.
    const gone = await owner
      .from("job_patient_data")
      .select("patient_name")
      .eq("job_id", old.id)
      .single();
    expect(gone.data?.patient_name).toBeNull();
    const kept = await owner
      .from("job_patient_data")
      .select("patient_name")
      .eq("job_id", recent.id)
      .single();
    expect(kept.data?.patient_name).toBe(recentPatient);
    for (const side of ["before", "after"]) {
      const logged = await owner
        .from("audit_log")
        .select("id")
        .eq(`${side}->>patient_name`, patient);
      expect(logged.error).toBeNull();
      expect(logged.data, `the audit log, ${side}`).toEqual([]);
    }
    const trace = await owner
      .from("audit_log")
      .select("id")
      .eq("action", "retention.patient_data_deleted")
      .eq("after->>job_id", old.id);
    expect(trace.data?.length, "who deleted and when").toBe(1);
    // The clinic's dentist is told in the job's history, and reads no patient any more.
    const history = await clinic.api.rpc("job_history_for_dentist", { p_job_id: old.id });
    expect(history.data?.map((entry: { type: string }) => entry.type)).toContain(
      "retention.patient_data_deleted",
    );

    // The files: the same question, and afterwards neither the records nor the bytes.
    const files = section(page, "Datoteke posla");
    const fileRow = files.getByRole("listitem").filter({ hasText: old.number });
    await fileRow.getByRole("button", { name: `Obriši datoteke ${old.number}` }).click();
    await dialog.getByLabel("Upišite broj posla za potvrdu").fill(old.number);
    await dialog.getByRole("button", { name: "Obriši trajno" }).click();
    await expect(statusWith(page, `Datoteke posla ${old.number} su obrisane.`)).toBeVisible();
    await expect(files.getByRole("listitem").filter({ hasText: old.number })).toHaveCount(0);

    expect((await owner.from("job_files").select("id").eq("job_id", old.id)).data).toEqual([]);
    expect((await owner.from("internal_files").select("id").eq("job_id", old.id)).data).toEqual([]);
    expect((await owner.storage.from("clinic-files").download(old.scanPath)).error).not.toBeNull();
    expect(
      (await owner.storage.from("internal-files").download(old.notePath)).error,
    ).not.toBeNull();
    expect(
      (await clinic.api.storage.from("clinic-files").download(old.scanPath)).error,
    ).not.toBeNull();

    // A file whose period has not passed cannot be removed, not by the owner either.
    await owner.storage.from("clinic-files").remove([recent.scanPath]);
    await owner.storage.from("internal-files").remove([recent.notePath]);
    expect((await owner.storage.from("clinic-files").download(recent.scanPath)).error).toBeNull();
    expect((await owner.storage.from("internal-files").download(recent.notePath)).error).toBeNull();
    const refused = await owner.rpc("delete_expired_job_files", {
      p_job_id: recent.id,
      p_confirm: recent.number,
    });
    expect(refused.error?.message).toBe("retention_not_expired");

    // The job itself is still there, with a line in its history for each deletion.
    await page.goto(`/vlasnik/poslovi/${old.id}`);
    await expect(page.getByRole("heading", { name: new RegExp(old.number) }).first()).toBeVisible();
    await expect(
      page.getByText("Podaci o pacijentu obrisani su nakon isteka roka čuvanja."),
    ).toBeVisible();
    await expect(
      page.getByText("Datoteke posla obrisane su nakon isteka roka čuvanja."),
    ).toBeVisible();
  });
});

test("nobody but the owner sets a period or deletes", async ({ browser, baseURL }, testInfo) => {
  const owner = await ownerApi();
  const clinic = await newClinicWithDentist(owner, testInfo);
  const patient = uniqueName("Pacijent Čuvani", testInfo);
  const job = await closedJob(owner, testInfo, clinic, patient);
  await ageJob(job.number, 60);

  for (const role of ["employee", "dentist", "accountant"] as const) {
    const context = await browser.newContext({ baseURL, storageState: authFile(role) });
    const page = await context.newPage();
    await page.goto("/vlasnik/postavke/cuvanje-podataka");
    await expect(page, role).not.toHaveURL(/\/vlasnik/);
    await context.close();
  }

  // Also the dentist of the job's own clinic, with every id in hand.
  const others = [
    clinic.api,
    await apiSignIn(DEMO_ACCOUNTS.employee.email, DEMO_PASSWORD),
    await apiSignIn(DEMO_ACCOUNTS.accountant.email, DEMO_PASSWORD),
  ];
  for (const api of others) {
    const period = await api.rpc("set_retention_period", {
      p_category: "patient_data",
      p_years: 1,
    });
    expect(period.error?.code).toBe("42501");
    const patients = await api.rpc("delete_expired_patient_data", {
      p_job_id: job.id,
      p_confirm: job.number,
    });
    expect(patients.error?.code).toBe("42501");
    const files = await api.rpc("delete_expired_job_files", {
      p_job_id: job.id,
      p_confirm: job.number,
    });
    expect(files.error?.code).toBe("42501");
    expect((await api.rpc("retention_overview")).error?.code).toBe("42501");
    expect((await api.from("retention_settings").select("id")).data ?? []).toEqual([]);
    await api.storage.from("clinic-files").remove([job.scanPath]);
    await api.storage.from("internal-files").remove([job.notePath]);
  }
  const still = await owner
    .from("job_patient_data")
    .select("patient_name")
    .eq("job_id", job.id)
    .single();
  expect(still.data?.patient_name).toBe(patient);
  expect((await owner.storage.from("clinic-files").download(job.scanPath)).error).toBeNull();
  expect((await owner.storage.from("internal-files").download(job.notePath)).error).toBeNull();
});
