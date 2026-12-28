import { expect, test, type Page } from "@playwright/test";
import { crc32 } from "../../features/export/zip";
import { apiSignIn, authFile, DEMO_ACCOUNTS, DEMO_PASSWORD, uniqueName } from "./support/env";
import {
  newClinicJob,
  newClinicWithDentist,
  newInvoice,
  newMaterial,
  ownerApi,
} from "./support/jobs";
import { alertWith, download, invented } from "./support/screen";

// Phase 10: export. "Done when: exports contain only what the user's role may see."
//
// The owner is the only role with an export. Here: the owner's workbooks and the archive
// of a job hold what they should (and patient data only when asked for); every export
// leaves a trace; nobody else reaches the page; and the tables an export reads answer
// another role exactly as they answer it on screen.

/** The files of an archive that was made without compression, by name. */
function unzip(bytes: Buffer): Map<string, Buffer> {
  const end = bytes.length - 22;
  expect(bytes.readUInt32LE(end)).toBe(0x06054b50);
  const files = new Map<string, Buffer>();
  let at = bytes.readUInt32LE(end + 16);
  for (let index = 0; index < bytes.readUInt16LE(end + 10); index += 1) {
    const size = bytes.readUInt32LE(at + 24);
    const nameLength = bytes.readUInt16LE(at + 28);
    const local = bytes.readUInt32LE(at + 42);
    const name = bytes.subarray(at + 46, at + 46 + nameLength).toString("utf8");
    const start = local + 30 + bytes.readUInt16LE(local + 26) + bytes.readUInt16LE(local + 28);
    const data = bytes.subarray(start, start + size);
    expect(crc32(data), name).toBe(bytes.readUInt32LE(at + 16));
    files.set(name, data);
    at += 46 + nameLength;
  }
  return files;
}

/** The text of every sheet of a workbook, in order. */
function sheets(workbook: Buffer): string[] {
  const files = unzip(workbook);
  return [...files.keys()]
    .filter((name) => name.startsWith("xl/worksheets/"))
    .map((name) => (files.get(name) as Buffer).toString("utf8"));
}

const card = (page: Page, title: string) =>
  page.locator("form").filter({ has: page.getByRole("button", { name: new RegExp(title) }) });

test.describe("the owner", () => {
  test.use({ storageState: authFile("owner") });

  test("exports jobs to Excel, with patient data only when asked", async ({ page }, testInfo) => {
    const owner = await ownerApi();
    const clinic = await newClinicWithDentist(owner, testInfo);
    const patient = uniqueName("Pacijent Izvozni", testInfo);
    const job = await newClinicJob(owner, testInfo, clinic, {
      patientName: patient,
      description: "=1+1 opis posla",
    });
    const before = await owner.from("audit_log").select("id").eq("action", "export.jobs");

    await page.goto("/vlasnik/postavke");
    await page.getByRole("link", { name: /Izvoz podataka/ }).click();
    await expect(page).toHaveURL(/\/vlasnik\/postavke\/izvoz$/);
    await expect(page.getByText("Izvezena datoteka više nije zaštićena prijavom")).toBeVisible();

    // The test's own clinic, so the workbook holds the test's own job and no other.
    const jobs = card(page, "Preuzmi Excel Poslovi");
    await jobs.getByLabel("Ordinacija").selectOption({ label: clinic.clinicName });
    const plain = await download(page, jobs.getByRole("button", { name: /Preuzmi Excel/ }));
    expect(plain.name).toMatch(/^poslovi-\d{4}-\d{2}-\d{2}\.xlsx$/);
    const [first] = sheets(plain.bytes);
    expect(first).toContain(job.number);
    expect(first).toContain(clinic.clinicName);
    expect(first).toContain(clinic.dentistName);
    // What a person typed is text in the workbook, never a formula.
    expect(first).toContain("=1+1 opis posla");
    expect(first).not.toContain("<f>");
    // No patient unless asked for.
    expect(first).not.toContain(patient);
    expect(first).not.toContain("Pacijent");
    await expect(
      page.getByRole("status").filter({ hasText: "Datoteka je preuzeta" }),
    ).toBeVisible();

    await jobs.getByLabel("Uključi podatke o pacijentu").check();
    const full = await download(page, jobs.getByRole("button", { name: /Preuzmi Excel/ }));
    expect(sheets(full.bytes)[0]).toContain(patient);

    // Both exports are in the audit log: who, which filters, how many rows, no value.
    const after = await owner
      .from("audit_log")
      .select("actor_id, after")
      .eq("action", "export.jobs")
      .order("created_at", { ascending: false })
      .limit(2);
    const total = await owner.from("audit_log").select("id").eq("action", "export.jobs");
    expect((total.data?.length ?? 0) - (before.data?.length ?? 0)).toBeGreaterThanOrEqual(2);
    const traces = (after.data ?? []).map((row) => row.after as Record<string, unknown>);
    expect(traces.map((trace) => trace.patient).sort()).toEqual([false, true]);
    expect(traces.every((trace) => trace.clinic === clinic.clinicId && trace.rows === 1)).toBe(
      true,
    );
    expect(JSON.stringify(traces)).not.toContain(patient);

    // Conditions that match nothing give a sentence, not an empty file.
    await jobs.getByRole("textbox", { name: /Od datuma/ }).fill("01.01.1990.");
    await jobs.getByRole("textbox", { name: /Do datuma/ }).fill("02.01.1990.");
    await jobs.getByRole("button", { name: /Preuzmi Excel/ }).click();
    await expect(alertWith(page, "Nema podataka za odabrane uvjete")).toBeVisible();
    // And a period that ends before it starts is refused before anything is read.
    await jobs.getByRole("textbox", { name: /Od datuma/ }).fill("05.01.2026.");
    await jobs.getByRole("textbox", { name: /Do datuma/ }).fill("01.01.2026.");
    await jobs.getByRole("button", { name: /Preuzmi Excel/ }).click();
    await expect(jobs.getByText("Datum „do“ ne može biti prije datuma „od“.")).toBeVisible();
  });

  test("exports the documentation of a job as a ZIP, files included", async ({
    page,
  }, testInfo) => {
    const owner = await ownerApi();
    const clinic = await newClinicWithDentist(owner, testInfo);
    const patient = uniqueName("Pacijent Arhivski", testInfo);
    const job = await newClinicJob(owner, testInfo, clinic, { patientName: patient });
    const scan = invented("gornja čeljust.stl", 4096);
    const started = await owner
      .rpc("start_file_upload", {
        p_job_id: job.id,
        p_category: "stl",
        p_original_name: scan.name,
        p_size_bytes: scan.buffer.length,
      })
      .single<{ version_id: string; object_path: string }>();
    expect(started.error).toBeNull();
    const stored = await owner.storage
      .from("clinic-files")
      .upload(started.data?.object_path as string, scan.buffer, {
        contentType: "application/octet-stream",
      });
    expect(stored.error).toBeNull();
    expect(
      (await owner.rpc("finish_file_upload", { p_version_id: started.data?.version_id as string }))
        .error,
    ).toBeNull();

    await page.goto("/vlasnik/postavke/izvoz");
    const bundle = card(page, "Preuzmi ZIP");

    // A number that names no job stops the export and says which.
    await bundle.getByLabel("Brojevi poslova").fill(`${job.number}, JOB-NEMA-TAKVOG`);
    await bundle.getByRole("button", { name: "Preuzmi ZIP" }).click();
    await expect(bundle.getByText("Ovi poslovi ne postoje: JOB-NEMA-TAKVOG")).toBeVisible();

    await bundle.getByLabel("Brojevi poslova").fill(job.number);
    const saved = await download(page, bundle.getByRole("button", { name: "Preuzmi ZIP" }));
    expect(saved.name).toMatch(/^dokumentacija-poslova-\d{4}-\d{2}-\d{2}\.zip$/);
    const files = unzip(saved.bytes);
    expect([...files.keys()].sort()).toEqual([
      `${job.number}/datoteke/STL datoteke/v1 gornja čeljust.stl`,
      `${job.number}/posao.xlsx`,
    ]);
    // The scan in the archive is the scan that was uploaded, byte for byte.
    expect(
      files.get(`${job.number}/datoteke/STL datoteke/v1 gornja čeljust.stl`)?.equals(scan.buffer),
    ).toBe(true);
    const book = sheets(files.get(`${job.number}/posao.xlsx`) as Buffer);
    expect(book).toHaveLength(7);
    expect(book[0]).toContain(patient);
    expect(book[0]).toContain(clinic.clinicName);
    expect(book[1]).toContain("Priprema");
    expect(book[4]).toContain("gornja čeljust.stl");

    const trace = await owner
      .from("audit_log")
      .select("after")
      .eq("action", "export.job_bundle")
      .contains("after", { jobs: [job.number] });
    expect(trace.data?.length).toBe(1);
    expect(trace.data?.[0]?.after).toMatchObject({ files: 1 });
  });

  test("exports materials, clinics and money as workbooks", async ({ page }, testInfo) => {
    const owner = await ownerApi();
    const clinic = await newClinicWithDentist(owner, testInfo);
    const material = await newMaterial(owner, testInfo, { unitPrice: "7.25" });
    const invoice = await newInvoice(owner, testInfo, clinic.clinicId, { amount: "310.40" });
    await page.goto("/vlasnik/postavke/izvoz");

    const clinics = await download(
      page,
      card(page, "Preuzmi Excel Ordinacije i doktori").getByRole("button", {
        name: /Preuzmi Excel/,
      }),
    );
    expect(clinics.name).toMatch(/^ordinacije-.*\.xlsx$/);
    const [clinicSheet, dentistSheet] = sheets(clinics.bytes);
    expect(clinicSheet).toContain("OIB");
    expect(clinicSheet).toContain(clinic.clinicName);
    expect(dentistSheet).toContain(clinic.dentistName);

    // Prices are the owner's alone, and even the owner's workbook has them only on request.
    const materials = card(page, "Preuzmi Excel Materijali i LOT-ovi");
    const plain = await download(page, materials.getByRole("button", { name: /Preuzmi Excel/ }));
    expect(sheets(plain.bytes)).toHaveLength(3);
    expect(sheets(plain.bytes)[0]).toContain(material.name);
    expect(sheets(plain.bytes)[1]).toContain(material.lotNumber);
    expect(sheets(plain.bytes).join("")).not.toContain("Dobavljač");
    expect(sheets(plain.bytes).join("")).not.toContain("Dental opskrba probna");
    await materials.getByLabel("Uključi cijene i dobavljače").check();
    const priced = await download(page, materials.getByRole("button", { name: /Preuzmi Excel/ }));
    expect(sheets(priced.bytes)).toHaveLength(4);
    expect(sheets(priced.bytes)[1]).toContain("Dobavljač");
    expect(sheets(priced.bytes)[1]).toContain("Dental opskrba probna d.o.o.");
    expect(sheets(priced.bytes)[1]).toContain("<v>7.25</v>");

    const finance = await download(
      page,
      card(page, "Preuzmi Excel Financijski izvještaj").getByRole("button", {
        name: /Preuzmi Excel/,
      }),
    );
    const money = sheets(finance.bytes).join("");
    expect(money).toContain(invoice.number);
    expect(money).toContain(clinic.clinicName);
    expect(money).toContain("<v>310.4</v>");
    const trace = await owner
      .from("audit_log")
      .select("id")
      .in("action", ["export.clinics", "export.materials", "export.finance"]);
    expect(trace.data?.length ?? 0).toBeGreaterThanOrEqual(4);
  });
});

test("nobody but the owner has an export", async ({ browser, baseURL }) => {
  for (const role of ["employee", "dentist", "accountant"] as const) {
    const context = await browser.newContext({ baseURL, storageState: authFile(role) });
    const page = await context.newPage();
    await page.goto("/vlasnik/postavke/izvoz");
    await expect(page, role).not.toHaveURL(/\/vlasnik/);
    await context.close();

    // Nor a trace to forge.
    const api = await apiSignIn(DEMO_ACCOUNTS[role].email, DEMO_PASSWORD);
    const forged = await api.rpc("record_export", { p_kind: "jobs" });
    expect(forged.error?.code, role).toBe("42501");
    // What an export reads, read by this role: never a price, never a patient of another
    // clinic. (Table by table, for every role, this is `900_permission_audit`.)
    expect((await api.from("lot_costs").select("id").limit(1)).data ?? [], role).toEqual([]);
    expect((await api.from("audit_log").select("id").limit(1)).data ?? [], role).toEqual([]);
    if (role !== "dentist") {
      const patients = await api.from("job_patient_data").select("id").limit(1);
      expect(patients.data ?? [], role).toEqual([]);
    }
  }
});
