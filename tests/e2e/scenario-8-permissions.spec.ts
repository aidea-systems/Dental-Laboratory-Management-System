import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { apiSignIn, authFile, DEMO_ACCOUNTS, DEMO_PASSWORD, uniqueName } from "./support/env";
import {
  newClinicJob,
  newClinicWithDentist,
  newEmployee,
  newInvoice,
  newMaterial,
  ownerApi,
  type ClinicJob,
  type OwnDentist,
  type OwnEmployee,
  type OwnInvoice,
  type OwnMaterial,
} from "./support/jobs";
import {
  button,
  freshWindow,
  heading,
  jobCard,
  navLink,
  NO_SCREEN,
  ONE_PIXEL_PNG,
  ownerWindow,
  rowOf,
  section,
  shown,
  signInDentist,
  signInEmployee,
} from "./support/screen";

// SRS 26.8, Scenario 8 (Permissions):
//   1. An employee logs in.
//   2. The employee sees active jobs.
//   3. The employee cannot access STL files or patient photographs.
//   4. The employee cannot access financial information.
//   5. A dentist sees only their own clinic's jobs.
//   6. The accountant sees invoices only.
//   7. The owner can access the entire application.
//
// Phase 9, "Done when": all 8 scenarios pass automatically. The comparison of every table,
// function and bucket with matrix 4.8 is the database test 900_permission_audit; this file
// is the same promise seen by people: once on their screens, once with a script that knows
// every id and goes around the application.
//
// Everything is invented: two clinics, their dentists, an employee, a patient who does not
// exist, files of random bytes and an invoice for nothing.

interface Scene {
  owner: SupabaseClient;
  ana: OwnEmployee;
  clinicA: OwnDentist;
  clinicB: OwnDentist;
  jobA: ClinicJob;
  jobB: ClinicJob;
  patientA: string;
  patientB: string;
  stl: Stored;
  photo: Stored;
  material: OwnMaterial;
  invoice: OwnInvoice;
}

interface Stored {
  fileId: string;
  versionId: string;
  path: string;
  name: string;
}

/** A clinic file put on a job by the owner and shared with the clinic. */
async function sharedFile(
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

/**
 * Two clinics with a job each. The job of clinic A has a patient, an STL file and a
 * photograph shared with the clinic, and a first stage the employee completed with
 * material that has a price. Clinic A also has an invoice.
 */
async function scene(testInfo: Parameters<typeof uniqueName>[1]): Promise<Scene> {
  const owner = await ownerApi();
  const [ana, clinicA, clinicB, material] = await Promise.all([
    newEmployee(owner, testInfo, "Ana"),
    newClinicWithDentist(owner, testInfo),
    newClinicWithDentist(owner, testInfo),
    newMaterial(owner, testInfo, { quantity: "40", unitPrice: "3.20" }),
  ]);
  const patientA = uniqueName("Pacijent Izmišljeni", testInfo);
  const patientB = uniqueName("Pacijentica Nepostojeća", testInfo);
  const jobA = await newClinicJob(owner, testInfo, clinicA, {
    patientName: patientA,
    labInstruction: "Paziti na rub preparacije.",
  });
  const jobB = await newClinicJob(owner, testInfo, clinicB, { patientName: patientB });

  const [stl, photo, invoice] = await Promise.all([
    sharedFile(owner, jobA.id, "stl", "gornja_celjust_s8.stl", randomBytes(15_000)),
    sharedFile(owner, jobA.id, "photo", "osmijeh_s8.png", ONE_PIXEL_PNG),
    newInvoice(owner, testInfo, clinicA.clinicId, { amount: "845.60" }),
  ]);

  // The employee takes the first stage and completes it with material: the job now has a
  // cost, and its second stage is free.
  const taken = await ana.api.rpc("take_stage", { p_stage_id: jobA.stageIds[0] });
  expect(taken.error, "take_stage").toBeNull();
  const completed = await ana.api.rpc("complete_stage", {
    p_stage_id: jobA.stageIds[0],
    p_note: "Priprema gotova.",
    p_request_id: crypto.randomUUID(),
    p_materials: [{ lot_id: material.lotId, quantity: "2.5" }],
  });
  expect(completed.error, "complete_stage").toBeNull();

  return {
    owner,
    ana,
    clinicA,
    clinicB,
    jobA,
    jobB,
    patientA,
    patientB,
    stl,
    photo,
    material,
    invoice,
  };
}

/** Opens addresses that belong to others and expects to be back at the person's own start. */
async function sentHome(page: Page, home: string, addresses: string[]) {
  for (const address of addresses) {
    await page.goto(address);
    await expect(page, address).toHaveURL(new RegExp(`${home}$`));
  }
}

/** Nothing readable: no rows, or no right to the table at all. */
async function reads(api: SupabaseClient, table: string, column: string, value: string) {
  const answer = await api.from(table).select(column).eq(column, value);
  return (answer.data ?? []).length;
}

test.describe("Scenario 8: permissions", () => {
  test("on screen: the employee sees jobs without files, patient or money; a dentist only the own clinic; the accountant only invoices; the owner everything", async ({
    browser,
  }, testInfo) => {
    test.setTimeout(300_000);
    const made = await scene(testInfo);
    const { jobA, jobB, patientA, stl, photo, invoice, clinicA, clinicB } = made;
    const phone = testInfo.project.name === "mobile";

    // 1. The employee logs in.
    const employeePage = await freshWindow(browser);
    await signInEmployee(employeePage, made.ana);

    // 2. The employee sees active jobs: both clinics' jobs are in production.
    await employeePage.goto("/zaposlenik/svi");
    await expect(heading(employeePage, "Svi poslovi")).toBeVisible();
    await expect(jobCard(employeePage, jobA.number)).toBeVisible();
    await expect(jobCard(employeePage, jobB.number)).toBeVisible();
    await expect(employeePage.getByRole("main")).not.toContainText("€");

    await rowOf(jobCard(employeePage, jobA.number), jobA.number).click();
    await expect(employeePage).toHaveURL(new RegExp(`/zaposlenik/poslovi/${jobA.id}$`));
    const employeeMain = employeePage.getByRole("main");
    await expect(shown(employeePage, "Paziti na rub preparacije.")).toBeVisible();

    // 3. No STL file, no photograph, nothing of the patient.
    await expect(employeeMain).not.toContainText(stl.name);
    await expect(employeeMain).not.toContainText(photo.name);
    await expect(employeeMain).not.toContainText(patientA);
    await expect(employeePage.getByRole("heading", { name: "Pacijent" })).toHaveCount(0);
    await expect(employeePage.getByRole("heading", { name: "Datoteke", exact: true })).toHaveCount(
      0,
    );
    await expect(employeePage.getByRole("img")).toHaveCount(0);

    // 4. No financial information: no price, no cost, no button that would show one.
    await expect(employeeMain).not.toContainText("€");
    await expect(button(employeePage, "Prikaži trošak materijala")).toHaveCount(0);
    await expect(employeeMain).not.toContainText("Trošak");
    await sentHome(employeePage, "/zaposlenik", [
      `/vlasnik/poslovi/${jobA.id}`,
      "/vlasnik/racuni",
      "/vlasnik/materijali",
      `/vlasnik/materijali/${made.material.id}`,
      "/racunovodstvo",
      `/doktor/poslovi/${jobA.id}`,
    ]);
    // The materials an employee does see have a quantity and no price.
    await employeePage.goto(`/zaposlenik/poslovi/${jobA.id}`);
    await expect(employeePage.getByRole("main")).not.toContainText("3,20");
    await employeePage.context().close();

    // 5. A dentist sees only the own clinic's jobs.
    const dentistPage = await freshWindow(browser);
    await signInDentist(dentistPage, clinicA);
    await expect(rowOf(dentistPage.getByRole("main"), jobA.number)).toBeVisible();
    await expect(rowOf(dentistPage.getByRole("main"), jobB.number)).toHaveCount(0);
    await rowOf(dentistPage.getByRole("main"), jobA.number).click();
    await expect(dentistPage).toHaveURL(new RegExp(`/doktor/poslovi/${jobA.id}$`));
    await expect(shown(dentistPage, patientA, false).first()).toBeVisible();
    await expect(dentistPage.getByRole("main")).toContainText(stl.name);
    // The laboratory's side stays in the laboratory: no instruction, nobody by name.
    await expect(dentistPage.getByRole("main")).not.toContainText("Paziti na rub preparacije.");
    await expect(dentistPage.getByRole("main")).not.toContainText(made.ana.name);
    await expect(dentistPage.getByRole("main")).not.toContainText("€");
    // The other clinic's job, by its address: it does not exist for this dentist.
    await dentistPage.goto(`/doktor/poslovi/${jobB.id}`);
    await expect(dentistPage.getByText("Stranica ne postoji", { exact: true })).toBeVisible();
    await expect(dentistPage.getByRole("main")).not.toContainText(jobB.number);
    await sentHome(dentistPage, "/doktor", [
      `/vlasnik/poslovi/${jobB.id}`,
      "/vlasnik/racuni",
      "/racunovodstvo",
      `/zaposlenik/poslovi/${jobB.id}`,
    ]);
    await dentistPage.context().close();

    // 6. The accountant sees invoices only.
    const accountantContext = await browser.newContext({ storageState: authFile("accountant") });
    const accountantPage = await accountantContext.newPage();
    await accountantPage.goto(`/racunovodstvo?broj=${encodeURIComponent(invoice.number)}`);
    await expect(heading(accountantPage, "Računi")).toBeVisible();
    await expect(
      accountantPage.getByRole("heading", { name: `Račun ${invoice.number}`, exact: true }),
    ).toBeVisible();
    await expect(accountantPage.getByRole("main")).toContainText(clinicA.clinicName);
    await expect(
      accountantPage.getByRole("navigation", { name: "Glavni izbornik" }).getByRole("link"),
    ).toHaveText(["Računi", "Profil"]);
    await expect(button(accountantPage, "Ispravi podatke")).toHaveCount(0);
    await sentHome(accountantPage, "/racunovodstvo", [
      "/vlasnik",
      `/vlasnik/poslovi/${jobA.id}`,
      "/vlasnik/racuni/novi",
      "/vlasnik/materijali",
      "/zaposlenik/svi",
      `/zaposlenik/poslovi/${jobA.id}`,
      `/doktor/poslovi/${jobA.id}`,
    ]);
    await accountantContext.close();

    // 7. The owner can reach all of it: the patient, the files, the cost, the invoice.
    const ownerPage = await ownerWindow(browser);
    await ownerPage.goto(`/vlasnik/poslovi/${jobA.id}`);
    await expect(shown(ownerPage, patientA, false).first()).toBeVisible();
    await expect(section(ownerPage, "STL datoteke")).toContainText(stl.name);
    await expect(section(ownerPage, "Fotografije")).toContainText(photo.name);
    const materials = section(ownerPage, "Materijali");
    await expect(materials).toContainText(made.material.name);
    // Money stays closed until asked for, also for the owner (BUILD_PHASES 3.4).
    await expect(materials).not.toContainText("€");
    await button(materials, "Prikaži trošak materijala").click();
    await expect(materials).toContainText("Ukupno: 8,00 €");
    await ownerPage.goto(`/vlasnik/poslovi/${jobB.id}`);
    await expect(ownerPage.getByRole("main")).toContainText(clinicB.clinicName);
    await ownerPage.goto(`/vlasnik/racuni?broj=${encodeURIComponent(invoice.number)}`);
    await expect(
      ownerPage.getByRole("heading", { name: `Račun ${invoice.number}`, exact: true }),
    ).toBeVisible();
    // Every part of the application is in the owner's menu (on a phone: behind "Više").
    if (!phone) {
      for (const name of [
        "Poslovi",
        "Ordinacije",
        "Materijali",
        // The invoices are a tab of "Financije" (the owner's words of 2026-12-29).
        "Financije",
        "Korisnici",
        "Postavke",
      ]) {
        await expect(navLink(ownerPage, name)).toBeVisible();
      }
      // On the page of the invoices "Financije" is the current item.
      await expect(navLink(ownerPage, "Financije")).toHaveAttribute("aria-current", "page");
    }
    await ownerPage.context().close();
  });

  test("around the application: with every id known, each role gets from the API only what its row of the matrix allows", async ({}, testInfo) => {
    test.skip(testInfo.project.name === "mobile", NO_SCREEN);
    test.setTimeout(240_000);
    const made = await scene(testInfo);
    const { owner, ana, clinicA, clinicB, jobA, jobB, stl, photo, material, invoice } = made;
    const accountant = await apiSignIn(DEMO_ACCOUNTS.accountant.email, DEMO_PASSWORD);
    const files = (api: SupabaseClient) => api.storage.from("clinic-files");
    const documents = (api: SupabaseClient) => api.storage.from("documents");
    const invoicePath = `invoices/${invoice.id}`;

    // The employee: the jobs in production, and that is where it ends.
    const employee = ana.api;
    expect(await reads(employee, "jobs", "id", jobA.id), "employee: job A").toBe(1);
    expect(await reads(employee, "jobs", "id", jobB.id), "employee: job B").toBe(1);
    expect(await reads(employee, "job_lab_instructions", "job_id", jobA.id)).toBe(1);
    for (const [table, column, value] of [
      ["job_patient_data", "job_id", jobA.id],
      ["job_files", "job_id", jobA.id],
      ["job_file_versions", "id", stl.versionId],
      ["job_file_versions", "id", photo.versionId],
      ["external_comments", "job_id", jobA.id],
      ["lot_costs", "lot_id", material.lotId],
      ["material_purchases", "id", material.purchaseId],
      ["invoices", "id", invoice.id],
      ["clinics", "id", clinicA.clinicId],
      ["audit_log", "table_name", "invoices"],
    ] as const) {
      expect(await reads(employee, table, column, value), `employee: ${table}`).toBe(0);
    }
    for (const file of [stl, photo]) {
      expect((await files(employee).download(file.path)).data, `employee: ${file.name}`).toBeNull();
      expect((await files(employee).createSignedUrl(file.path, 60)).data).toBeNull();
    }
    expect((await documents(employee).download(invoicePath)).data).toBeNull();
    // The cost of a job's material answers the owner only: anybody else gets no rows.
    expect((await employee.rpc("job_material_costs", { p_job_id: jobA.id })).data ?? []).toEqual(
      [],
    );
    expect((await employee.rpc("owner_dashboard")).error?.code).toBe("42501");
    // What the employee may read of a material has no price in it.
    const lot = await employee.from("material_lots").select("*").eq("id", material.lotId);
    expect(lot.data?.length).toBe(1);
    expect(JSON.stringify(lot.data)).not.toMatch(/price|cost|supplier/i);

    // Dentist A: the own clinic, without the laboratory's side.
    const dentist = clinicA.api;
    const jobs = await dentist.from("jobs").select("id, clinic_id");
    expect(jobs.error).toBeNull();
    expect(jobs.data).toEqual([{ id: jobA.id, clinic_id: clinicA.clinicId }]);
    expect(await reads(dentist, "job_patient_data", "job_id", jobA.id)).toBe(1);
    expect(await reads(dentist, "job_files", "job_id", jobA.id)).toBe(2);
    expect((await files(dentist).download(stl.path)).error, "dentist A: own shared STL").toBeNull();
    for (const [table, column, value] of [
      ["jobs", "id", jobB.id],
      ["job_patient_data", "job_id", jobB.id],
      ["clinics", "id", clinicB.clinicId],
      ["job_stages", "job_id", jobA.id],
      ["job_lab_instructions", "job_id", jobA.id],
      ["internal_comments", "job_id", jobA.id],
      ["job_events", "job_id", jobA.id],
      ["inventory_transactions", "job_id", jobA.id],
      ["materials", "id", material.id],
      ["lot_costs", "lot_id", material.lotId],
      ["invoices", "id", invoice.id],
      ["profiles", "id", ana.id],
    ] as const) {
      expect(await reads(dentist, table, column, value), `dentist A: ${table}`).toBe(0);
    }
    // The clinic's own invoice as a PDF is the clinic's to read (2026-12-29); the table,
    // above, is not.
    expect((await documents(dentist).download(invoicePath)).data).not.toBeNull();
    expect((await dentist.rpc("job_material_costs", { p_job_id: jobA.id })).data ?? []).toEqual([]);
    // Dentist B gets nothing of clinic A, files included.
    expect(await reads(clinicB.api, "jobs", "id", jobA.id), "dentist B: job A").toBe(0);
    expect(await reads(clinicB.api, "job_files", "job_id", jobA.id)).toBe(0);
    expect((await files(clinicB.api).download(stl.path)).data, "dentist B: STL of A").toBeNull();
    expect(
      (await documents(clinicB.api).download(invoicePath)).data,
      "dentist B: invoice of A",
    ).toBeNull();

    // The accountant: invoices, read only.
    const listed = await accountant
      .from("invoices")
      .select("id, number, amount")
      .eq("id", invoice.id);
    expect(listed.data).toEqual([
      { id: invoice.id, number: invoice.number, amount: Number(invoice.amount) },
    ]);
    const pdf = await documents(accountant).download(invoicePath);
    expect(pdf.error, "accountant: the invoice's PDF").toBeNull();
    for (const [table, column, value] of [
      ["jobs", "id", jobA.id],
      ["job_patient_data", "job_id", jobA.id],
      ["job_files", "job_id", jobA.id],
      ["job_stages", "job_id", jobA.id],
      ["clinics", "id", clinicA.clinicId],
      ["dentists", "id", clinicA.dentistId],
      ["materials", "id", material.id],
      ["lot_costs", "lot_id", material.lotId],
      ["material_purchases", "id", material.purchaseId],
      ["external_comments", "job_id", jobA.id],
      ["profiles", "id", ana.id],
    ] as const) {
      expect(await reads(accountant, table, column, value), `accountant: ${table}`).toBe(0);
    }
    expect((await files(accountant).download(stl.path)).data, "accountant: STL").toBeNull();
    expect((await files(accountant).download(photo.path)).data, "accountant: photo").toBeNull();
    // Read only: no direct write changes a row, and the functions refuse.
    const changed = await accountant
      .from("invoices")
      .update({ amount: 1 })
      .eq("id", invoice.id)
      .select("id");
    expect(changed.data ?? []).toEqual([]);
    const removed = await accountant.from("invoices").delete().eq("id", invoice.id).select("id");
    expect(removed.data ?? []).toEqual([]);
    const corrected = await accountant.rpc("update_invoice", {
      p_invoice_id: invoice.id,
      p_number: invoice.number,
      p_issue_date: "2026-01-01",
      p_amount: "1",
    });
    expect(corrected.error?.code).toBe("42501");
    expect((await documents(accountant).remove([invoicePath])).data ?? []).toEqual([]);

    // The owner: all of it, and it is all still there.
    for (const [table, column, value, count] of [
      ["jobs", "id", jobA.id, 1],
      ["jobs", "id", jobB.id, 1],
      ["job_patient_data", "job_id", jobA.id, 1],
      ["job_files", "job_id", jobA.id, 2],
      ["job_stages", "job_id", jobA.id, 3],
      ["job_lab_instructions", "job_id", jobA.id, 1],
      ["lot_costs", "lot_id", material.lotId, 1],
      ["material_purchases", "id", material.purchaseId, 1],
      ["clinics", "id", clinicB.clinicId, 1],
      ["profiles", "id", ana.id, 1],
    ] as const) {
      expect(await reads(owner, table, column, value), `owner: ${table}`).toBe(count);
    }
    const still = await owner.from("invoices").select("amount, status").eq("id", invoice.id);
    expect(still.data).toEqual([{ amount: Number(invoice.amount), status: "ready" }]);
    expect((await files(owner).download(photo.path)).error, "owner: the photograph").toBeNull();
    expect((await documents(owner).download(invoicePath)).error, "owner: the PDF").toBeNull();
    const cost = await owner.rpc("job_material_costs", { p_job_id: jobA.id });
    expect(cost.error, "owner: the cost of the job's material").toBeNull();
    expect(cost.data).toMatchObject([
      { quantity: 2.5, unit_cost: 3.2, total_cost: 8, is_complete: true },
    ]);
  });
});
