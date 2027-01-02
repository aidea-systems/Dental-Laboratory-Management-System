import { randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { uniqueName } from "./support/env";
import {
  addWorkType,
  newClinicJob,
  newClinicWithDentist,
  newEmployee,
  newInvoice,
  newLaboratory,
  newMaterial,
  ownerApi,
  sharedFile,
  signInLaboratoryOwner,
  type ClinicJob,
  type OwnDentist,
  type OwnEmployee,
  type OwnInvoice,
  type OwnLaboratory,
  type OwnMaterial,
  type Stored,
} from "./support/jobs";
import { heading, NO_SCREEN, shown } from "./support/screen";

// Many laboratories in one platform: one laboratory reads and changes nothing of another.
//
// The database test 900_permission_audit (section E) calls every function as the people
// of a second laboratory, with every id of the first one's rows, and tries every table
// and bucket. This file is the same promise through the application itself: with a
// script of another laboratory's owner that knows every id and goes around the screens,
// on that owner's own screen, and at the one place where two laboratories meet: a
// clinic that works with both.
//
// Everything is invented: a clinic, its doctor, an employee, patients who do not exist,
// a file of random bytes and an invoice for nothing. The other laboratory is the test's
// own (`newLaboratory`); the first one is the laboratory every test shares, of which
// only the test's own rows are looked at.

const PRICE = 250;

interface Scene {
  owner: SupabaseClient;
  employee: OwnEmployee;
  clinic: OwnDentist;
  job: ClinicJob;
  patient: string;
  workTypeId: string;
  templateId: string;
  stl: Stored;
  bytes: Buffer;
  material: OwnMaterial;
  invoice: OwnInvoice;
  other: OwnLaboratory;
}

/**
 * In the first laboratory: a clinic with a doctor, an employee, a material with a price,
 * and a job of that clinic with a patient, an instruction, a price, a shared STL file and
 * an invoice. Beside it: another laboratory, empty, with its owner.
 */
async function scene(testInfo: Parameters<typeof uniqueName>[1]): Promise<Scene> {
  const owner = await ownerApi();
  const [employee, clinic, material, other] = await Promise.all([
    newEmployee(owner, testInfo, "Ana"),
    newClinicWithDentist(owner, testInfo),
    newMaterial(owner, testInfo, { quantity: "40", unitPrice: "3.20" }),
    newLaboratory(testInfo),
  ]);
  const patient = uniqueName("Pacijent Izmišljeni", testInfo);
  const job = await newClinicJob(owner, testInfo, clinic, {
    patientName: patient,
    labInstruction: "Paziti na rub preparacije.",
  });
  const bytes = randomBytes(12_000);
  const [stl, invoice, priced, row] = await Promise.all([
    sharedFile(owner, job.id, "stl", "gornja_celjust_dva_laboratorija.stl", bytes),
    newInvoice(owner, testInfo, clinic.clinicId, { amount: "845.60" }),
    owner.rpc("set_job_price", { p_job_id: job.id, p_price: PRICE }),
    owner.from("jobs").select("work_type_id, template_id").eq("id", job.id).single(),
  ]);
  expect(priced.error, "set_job_price").toBeNull();
  expect(row.error, "the job's work type").toBeNull();
  return {
    owner,
    employee,
    clinic,
    job,
    patient,
    workTypeId: row.data?.work_type_id as string,
    templateId: row.data?.template_id as string,
    stl,
    bytes,
    material,
    invoice,
    other,
  };
}

/** How many rows a filter gives; a table the caller has no right to gives none. */
async function reads(api: SupabaseClient, table: string, column: string, value: string) {
  const answer = await api.from(table).select(column).eq(column, value);
  return (answer.data ?? []).length;
}

/**
 * What a call gave, in a word: the function's own short code when it refused, "nothing"
 * when it answered with no row, and the answer itself otherwise.
 */
async function answer(call: PromiseLike<{ data: unknown; error: { message: string } | null }>) {
  const { data, error } = await call;
  if (error) return error.message;
  if (data === null || (Array.isArray(data) && data.length === 0)) return "nothing";
  return JSON.stringify(data);
}

test.describe("two laboratories", () => {
  test("around the application: with every id of one laboratory known, a script of another laboratory's owner gets nothing of it", async ({}, testInfo) => {
    test.skip(testInfo.project.name === "mobile", NO_SCREEN);
    test.setTimeout(240_000);
    const made = await scene(testInfo);
    const { owner, employee, clinic, job, patient, stl, bytes, material, invoice, other } = made;
    const them = other.api;
    const invoicePath = `invoices/${invoice.id}`;
    // The clinic's purchase order for the job's work, made by its doctor.
    const ordered = await clinic.api.rpc("create_job_order", {
      p_job_id: job.id,
      p_work_type_ids: [made.workTypeId],
    });
    expect(ordered.error, "create_job_order").toBeNull();
    const orderId = ordered.data as string;

    // Its own laboratory is there, and it alone; its own account, and nobody else's.
    const laboratories = await them.from("laboratories").select("id, name");
    expect(laboratories.data).toEqual([{ id: other.id, name: other.name }]);
    const people = await them.from("profiles").select("role");
    expect(people.data).toEqual([{ role: "owner" }]);
    // Every list is empty: a new laboratory starts with nothing of anybody's.
    for (const table of ["jobs", "clinics", "dentists", "invoices", "materials", "work_types"]) {
      const listed = await them.from(table).select("id");
      expect(listed.error, table).toBeNull();
      expect(listed.data, `the other laboratory's ${table}`).toEqual([]);
    }

    // By id, row by row: nothing.
    for (const [table, column, value] of [
      ["jobs", "id", job.id],
      ["job_patient_data", "job_id", job.id],
      ["job_lab_instructions", "job_id", job.id],
      ["job_stages", "job_id", job.id],
      ["job_work_types", "job_id", job.id],
      ["job_events", "job_id", job.id],
      ["job_files", "job_id", job.id],
      ["job_file_versions", "id", stl.versionId],
      ["job_financials", "job_id", job.id],
      ["deliveries", "job_id", job.id],
      ["invoices", "id", invoice.id],
      ["declarations", "invoice_id", invoice.id],
      ["purchase_orders", "job_id", job.id],
      ["clinics", "id", clinic.clinicId],
      ["dentists", "id", clinic.dentistId],
      ["laboratory_clinics", "clinic_id", clinic.clinicId],
      ["profiles", "id", employee.id],
      ["work_types", "id", made.workTypeId],
      ["templates", "id", made.templateId],
      ["materials", "id", material.id],
      ["material_lots", "id", material.lotId],
      ["lot_costs", "lot_id", material.lotId],
      ["material_purchases", "id", material.purchaseId],
      ["audit_log", "table_name", "jobs"],
      ["notifications", "recipient_id", employee.id],
    ] as const) {
      expect(await reads(them, table, column, value), `the other owner: ${table}`).toBe(0);
    }

    // The functions an owner has: each says the thing is not there, in its own words,
    // as it would for an id that names nothing. A function that lists gives no row.
    const answers = {
      job_finance: await answer(them.rpc("job_finance", { p_job_id: job.id })),
      job_material_costs: await answer(them.rpc("job_material_costs", { p_job_id: job.id })),
      set_job_price: await answer(them.rpc("set_job_price", { p_job_id: job.id, p_price: 1 })),
      archive_job: await answer(them.rpc("archive_job", { p_job_id: job.id })),
      start_file_upload: await answer(
        them.rpc("start_file_upload", {
          p_job_id: job.id,
          p_category: "stl",
          p_original_name: "tudi.stl",
          p_size_bytes: 10,
        }),
      ),
      set_file_shared: await answer(
        them.rpc("set_file_shared", { p_file_id: stl.fileId, p_shared: false }),
      ),
      reassign_stage: await answer(
        them.rpc("reassign_stage", { p_stage_id: job.stageIds[0], p_assignee_id: employee.id }),
      ),
      send_external_comment: await answer(
        them.rpc("send_external_comment", { p_job_id: job.id, p_body: "Poruka izvana." }),
      ),
      clinic_finance: await answer(them.rpc("clinic_finance", { p_clinic_id: clinic.clinicId })),
      clinic_open_jobs: await answer(
        them.rpc("clinic_open_jobs", { p_clinic_id: clinic.clinicId }),
      ),
      create_job: await answer(
        them.rpc("create_job", {
          p_clinic_id: clinic.clinicId,
          p_dentist_id: clinic.dentistId,
          p_work_type_id: made.workTypeId,
          p_template_id: made.templateId,
          p_priority: "normal",
          p_patient_name: "Netko Drugi",
        }),
      ),
      owner_jobs: await answer(them.rpc("owner_jobs", { p_query: job.number })),
      // The declaration that goes with an invoice: its sheet, and its number.
      declaration_document: await answer(
        them.rpc("declaration_document", { p_invoice_id: invoice.id }),
      ),
      save_declaration: await answer(
        them.rpc("save_declaration", { p_invoice_id: invoice.id, p_number: 1 }),
      ),
      // The clinic's purchase orders for the job: the list, and what one is drawn from.
      job_orders: await answer(them.rpc("job_orders", { p_job_id: job.id })),
      job_order_document: await answer(them.rpc("job_order_document", { p_order_id: orderId })),
    };
    expect(answers).toEqual({
      job_finance: "nothing",
      job_material_costs: "nothing",
      set_job_price: "job_not_found",
      archive_job: "job_not_found",
      start_file_upload: "job_not_found",
      set_file_shared: "file_not_found",
      reassign_stage: "stage_not_found",
      send_external_comment: "job_not_found",
      clinic_finance: "nothing",
      clinic_open_jobs: "nothing",
      create_job: "clinic_not_found",
      owner_jobs: "nothing",
      declaration_document: "invoice_not_found",
      save_declaration: "invoice_not_found",
      job_orders: "nothing",
      job_order_document: "order_not_found",
    });

    // Stored files: no bytes, no link, nothing written over and nothing removed.
    const files = (api: SupabaseClient) => api.storage.from("clinic-files");
    const documents = (api: SupabaseClient) => api.storage.from("documents");
    expect((await files(them).download(stl.path)).data, "the STL").toBeNull();
    expect((await files(them).createSignedUrl(stl.path, 60)).data, "a link to it").toBeNull();
    expect((await documents(them).download(invoicePath)).data, "the invoice's PDF").toBeNull();
    expect((await documents(them).createSignedUrl(invoicePath, 60)).data).toBeNull();
    const overwritten = await files(them).upload(stl.path, Buffer.from("tudi bajtovi"), {
      contentType: "application/octet-stream",
      upsert: true,
    });
    expect(overwritten.error, "writing over the STL").not.toBeNull();
    await files(them).remove([stl.path]);
    await documents(them).remove([invoicePath]);

    // Direct writes change no row.
    const moved = await them.from("jobs").update({ priority: "normal" }).eq("id", job.id).select();
    expect(moved.data ?? []).toEqual([]);
    const renamed = await them
      .from("clinics")
      .update({ name: "Preuzeta ordinacija" })
      .eq("id", clinic.clinicId)
      .select();
    expect(renamed.data ?? []).toEqual([]);

    // After all of that the first laboratory has what it had.
    const still = await owner
      .from("jobs")
      .select("priority, status, clinic:clinics!jobs_clinic_id_fkey(name)")
      .eq("id", job.id)
      .single();
    expect(still.data).toEqual({
      priority: "urgent",
      status: "started",
      clinic: { name: clinic.clinicName },
    });
    const name = await owner.from("job_patient_data").select("patient_name").eq("job_id", job.id);
    expect(name.data).toEqual([{ patient_name: patient }]);
    const price = await owner.from("job_financials").select("price").eq("job_id", job.id);
    expect(price.data).toEqual([{ price: PRICE }]);
    const stored = await files(owner).download(stl.path);
    expect(stored.error, "the first owner still downloads the STL").toBeNull();
    expect(Buffer.from(await (stored.data as Blob).arrayBuffer()).equals(bytes)).toBe(true);
    expect((await documents(owner).download(invoicePath)).error).toBeNull();

    // And the other way round: what the other laboratory makes is not the first one's.
    const theirs = await addWorkType(them, uniqueName("Krunica druge kuće", testInfo));
    expect(await reads(them, "work_types", "id", theirs)).toBe(1);
    expect(await reads(owner, "work_types", "id", theirs), "the first owner").toBe(0);
    expect(await reads(employee.api, "work_types", "id", theirs), "its employee").toBe(0);
    expect(await reads(owner, "laboratories", "id", other.id)).toBe(0);
    expect(await reads(owner, "profiles", "laboratory_id", other.id)).toBe(0);
  });

  test("on screen: the other laboratory's owner opens the addresses of the first one's job and clinic, and finds no page", async ({
    page,
  }, testInfo) => {
    test.setTimeout(180_000);
    const { clinic, employee, job, patient, material, invoice, other } = await scene(testInfo);

    await signInLaboratoryOwner(page, other);
    for (const address of [
      `/vlasnik/poslovi/${job.id}`,
      `/vlasnik/ordinacije/${clinic.clinicId}`,
      `/vlasnik/ordinacije/${clinic.clinicId}/cjenik`,
      `/vlasnik/ordinacije/${clinic.clinicId}/financije`,
      `/vlasnik/materijali/${material.id}`,
    ]) {
      await page.goto(address);
      await expect(shown(page, "Stranica ne postoji"), address).toBeVisible();
      await expect(page.getByText(clinic.clinicName), address).toHaveCount(0);
      await expect(page.getByText(patient), address).toHaveCount(0);
    }

    // Its own lists are a new laboratory's: empty.
    await page.goto("/vlasnik/poslovi");
    await expect(shown(page, "Još nema poslova.")).toBeVisible();
    await page.goto("/vlasnik/ordinacije");
    await expect(shown(page, "Još nema ordinacija.")).toBeVisible();
    await page.goto("/vlasnik/materijali");
    await expect(shown(page, "Još nema materijala.")).toBeVisible();
    await expect(page.getByText(material.name)).toHaveCount(0);
    await page.goto("/vlasnik/racuni");
    await expect(heading(page, "Računi")).toBeVisible();
    await expect(shown(page, "Još nema računa.")).toBeVisible();
    await expect(page.getByText(invoice.number)).toHaveCount(0);
    await page.goto("/vlasnik/korisnici");
    await expect(heading(page, "Korisnici")).toBeVisible();
    await expect(page.getByText(other.email)).toHaveCount(1);
    await expect(page.getByText(employee.email)).toHaveCount(0);
    await expect(page.getByText(clinic.email)).toHaveCount(0);
  });

  test("a clinic that works with both: each laboratory reads its own job of the clinic, and nothing of the other's", async ({}, testInfo) => {
    test.skip(testInfo.project.name === "mobile", NO_SCREEN);
    test.setTimeout(240_000);
    const { owner, clinic, job, patient, stl, invoice, other } = await scene(testInfo);
    const them = other.api;
    const doctor = clinic.api;

    // The other laboratory types the clinic's code: the clinic is theirs too from now on.
    const code = (await doctor.rpc("my_connection_code")).data as string;
    const connected = await them.rpc("connect_by_code", { p_code: code }).single<{
      outcome: string;
      party_name: string;
    }>();
    expect(connected.error).toBeNull();
    expect(connected.data).toEqual({ outcome: "connected", party_name: clinic.clinicName });
    const otherPatient = uniqueName("Pacijentica Nepostojeća", testInfo);
    const theirJob = await newClinicJob(them, testInfo, clinic, { patientName: otherPatient });

    // The doctor reads both jobs, each with its patient, in one session.
    const both = await doctor.from("jobs").select("id").in("id", [job.id, theirJob.id]);
    expect((both.data ?? []).map((row) => row.id).sort()).toEqual([job.id, theirJob.id].sort());
    const patients = await doctor
      .from("job_patient_data")
      .select("patient_name")
      .in("job_id", [job.id, theirJob.id]);
    expect((patients.data ?? []).map((row) => row.patient_name).sort()).toEqual(
      [patient, otherPatient].sort(),
    );

    // Each laboratory reads the clinic, and of its jobs its own alone.
    expect(await reads(them, "clinics", "id", clinic.clinicId)).toBe(1);
    const theirList = await them.from("jobs").select("id").eq("clinic_id", clinic.clinicId);
    expect(theirList.data).toEqual([{ id: theirJob.id }]);
    const ourList = await owner.from("jobs").select("id").eq("clinic_id", clinic.clinicId);
    expect(ourList.data).toEqual([{ id: job.id }]);

    for (const [table, column, value] of [
      ["jobs", "id", job.id],
      ["job_patient_data", "job_id", job.id],
      ["job_files", "job_id", job.id],
      ["job_financials", "job_id", job.id],
      ["invoices", "id", invoice.id],
      ["invoices", "clinic_id", clinic.clinicId],
      ["clinic_prices", "clinic_id", clinic.clinicId],
    ] as const) {
      expect(await reads(them, table, column, value), `the other laboratory: ${table}`).toBe(0);
    }
    for (const [table, column, value] of [
      ["jobs", "id", theirJob.id],
      ["job_patient_data", "job_id", theirJob.id],
      ["job_stages", "job_id", theirJob.id],
      ["job_financials", "job_id", theirJob.id],
    ] as const) {
      expect(await reads(owner, table, column, value), `the first laboratory: ${table}`).toBe(0);
    }
    expect(
      (await them.storage.from("clinic-files").download(stl.path)).data,
      "the file the first laboratory shared with the clinic",
    ).toBeNull();
    expect((await doctor.storage.from("clinic-files").download(stl.path)).error).toBeNull();

    // What the clinic says to one laboratory about a job, the other does not read.
    const said = await doctor.rpc("send_external_comment", {
      p_job_id: job.id,
      p_body: "Molim provjeru boje.",
    });
    expect(said.error).toBeNull();
    expect(await reads(owner, "external_comments", "job_id", job.id)).toBe(1);
    expect(await reads(them, "external_comments", "job_id", job.id)).toBe(0);

    // The money of the clinic at one laboratory is that laboratory's: each owner's
    // figures hold its own job alone.
    const figures = async (api: SupabaseClient) =>
      JSON.stringify((await api.rpc("clinic_open_jobs", { p_clinic_id: clinic.clinicId })).data);
    expect(await figures(owner)).toContain(job.id);
    expect(await figures(owner)).not.toContain(theirJob.id);
    expect(await figures(them)).not.toContain(job.id);
  });
});
