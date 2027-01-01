import { expect, test } from "@playwright/test";
import { apiSignIn, DEMO_PASSWORD, uniqueName } from "./support/env";
import {
  finishJob,
  newClinicJob,
  newClinicWithDentist,
  newPartnerLaboratory,
  newStatement,
  ownCatalogue,
  ownerApi,
} from "./support/jobs";
import {
  button,
  choice,
  field,
  heading,
  JOB_NUMBER,
  navLink,
  shown,
  signInDentist,
} from "./support/screen";
import { DEMO_LABORATORY, DEMO_VIEWER } from "../../scripts/lite/config.mjs";

// The two things the owner ordered on 2026-12-30 for other laboratories:
//
//   - a partner laboratory: "everything same as dentist with different names", a patient
//     that is not required, "Ordinacija" called "Laboratorij" with the amounts;
//   - its button "Demo": "they are forwarded to Owner page (with dummy data, they cannot
//     delete, edit or create anything)".
//
// Every test makes its own laboratory and its own contact person, who signs in on the
// login page. The demo's visitor is one shared account that can change nothing: a test
// signs in as it and leaves it as it was, because nothing else is possible.

const VIEW_ONLY = "Ovo je demo: ovdje se ništa ne može mijenjati.";
const NOTICE = "Demo: podaci su izmišljeni i ništa se ne može mijenjati.";

test.describe("a partner laboratory", () => {
  test("orders work without a patient and reads what it owes under Laboratorij", async ({
    page,
  }, testInfo) => {
    test.setTimeout(150_000);
    const owner = await ownerApi();
    const partner = await newPartnerLaboratory(owner, testInfo);
    const { workTypeName } = await ownCatalogue(owner, testInfo);

    // A finished job without a patient, with a price, on an obračun.
    const job = await newClinicJob(owner, testInfo, partner, { noPatient: true });
    await finishJob(owner, job);
    const priced = await owner.rpc("set_job_price", { p_job_id: job.id, p_price: "150.00" });
    expect(priced.error, "set_job_price").toBeNull();
    const statement = await newStatement(owner, [job.id]);

    // 1. The same screens as a dentist's, with a laboratory's words.
    await signInDentist(page, partner);
    await expect(heading(page, "Moji poslovi")).toBeVisible();
    // A job without a patient: its row names the number and the laboratory, and no more.
    const row = page.getByRole("main").getByRole("listitem").filter({ hasText: job.number });
    await expect(row).toContainText(`${job.number}|${DEMO_LABORATORY}`);
    await expect(row).not.toContainText(`${DEMO_LABORATORY}|`);
    if (testInfo.project.name === "desktop") {
      await expect(navLink(page, "Laboratorij")).toBeVisible();
      await expect(navLink(page, "Ordinacija")).toHaveCount(0);
      await expect(
        page.getByRole("complementary").getByText("Partnerski laboratorij"),
      ).toBeVisible();
    }

    // 2. A new inquiry: the patient is a step that can be passed empty.
    await page.goto("/doktor/novi-upit");
    await expect(
      shown(page, `Upit šaljete u ime laboratorija ${partner.clinicName}.`),
    ).toBeVisible();
    await choice(page, "Vrsta rada").selectOption({ label: workTypeName });
    await field(page, "Opis posla (neobavezno)").fill("Tisak konstrukcije u titanu");
    await button(page, "Dalje").click();
    await expect(shown(page, "Korak 2 od 3")).toBeVisible();
    await expect(field(page, "Ime pacijenta (neobavezno)")).toBeVisible();
    await button(page, "Dalje").click();
    await expect(shown(page, "Korak 3 od 3")).toBeVisible();
    await button(page, "Pošalji upit").click();

    await expect(heading(page, JOB_NUMBER)).toBeVisible();
    const number = await heading(page, JOB_NUMBER).innerText();
    await expect(page.getByText(`Upit ${number} je poslan laboratoriju.`)).toBeVisible();
    const inquiryId = page.url().split("/").at(-1) as string;
    const patient = await owner
      .from("job_patient_data")
      .select("patient_name")
      .eq("job_id", inquiryId)
      .maybeSingle();
    expect(patient.error).toBeNull();
    expect(patient.data?.patient_name ?? null).toBeNull();

    // 3. "Ordinacija" is "Laboratorij", and holds the amounts: the debt and the obračun,
    //    which names no patient.
    await page.goto("/doktor/ordinacija");
    await expect(heading(page, partner.clinicName)).toBeVisible();
    const main = page.getByRole("main");
    await expect(main.getByRole("heading", { name: "Podaci o laboratoriju" })).toBeVisible();
    await expect(main.getByRole("heading", { name: "Kontakt osobe" })).toBeVisible();
    await expect(main.getByText("Ukupno za platiti: 150,00 €")).toBeVisible();
    await expect(main.getByRole("heading", { name: `Obračun ${statement.number}` })).toBeVisible();
    await expect(main.getByText(`Kontakt osoba: ${partner.dentistName}`)).toBeVisible();
    await expect(main.getByText(/^Pacijent:/)).toHaveCount(0);
    await expect(main.getByText(/ordinacij/i)).toHaveCount(0);
  });

  test("a job of an ordinary clinic still needs a patient", async ({}, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "No screen involved: once is enough");
    const owner = await ownerApi();
    const clinic = await newClinicWithDentist(owner, testInfo);
    const { workTypeId } = await ownCatalogue(owner, testInfo);
    const refused = await clinic.api.rpc("submit_inquiry", { p_work_type_id: workTypeId });
    expect(refused.error?.message).toBe("patient_required");

    const partner = await newPartnerLaboratory(owner, testInfo);
    const sent = await partner.api.rpc("submit_inquiry", { p_work_type_id: workTypeId });
    expect(sent.error).toBeNull();
  });
});

test.describe("the button Demo", () => {
  test("shows a partner laboratory the owner's screens, where nothing can be changed", async ({
    page,
  }, testInfo) => {
    test.setTimeout(150_000);
    const owner = await ownerApi();
    const partner = await newPartnerLaboratory(owner, testInfo);

    await signInDentist(page, partner);
    await page.getByRole("banner").getByRole("link", { name: /^Demo/ }).click();

    // The page says what the demo is, and that this account is left behind.
    await expect(heading(page, "Demo sustava")).toBeVisible();
    await expect(shown(page, /^Svi podaci u demou su izmišljeni\./)).toBeVisible();
    await expect(shown(page, /^Ulaskom u demo odjavljujete se sa svog računa/)).toBeVisible();
    await button(page, "Uđi u demo").click();

    // The owner's home, with the notice on every page.
    await expect(page).toHaveURL(/\/vlasnik$/);
    await expect(page.getByRole("note").filter({ hasText: NOTICE })).toBeVisible();
    await expect(page.getByRole("banner").getByRole("link", { name: /^Demo/ })).toHaveCount(0);

    // Reading works: the list of clinics is there.
    await page.goto("/vlasnik/ordinacije");
    await expect(heading(page, "Ordinacije")).toBeVisible();
    await expect(page.getByRole("note").filter({ hasText: NOTICE })).toBeVisible();

    // Changing does not: the form says so, and nothing is added.
    const name = uniqueName("Ordinacija Gosta", testInfo);
    await page.getByRole("button", { name: "Nova ordinacija" }).click();
    const dialog = page.getByRole("dialog", { name: "Nova ordinacija" });
    await dialog.getByLabel("Naziv ordinacije").fill(name);
    await dialog.getByRole("button", { name: "Spremi" }).click();
    await expect(dialog.getByRole("alert").filter({ hasText: VIEW_ONLY })).toBeVisible();
    const added = await owner.from("clinics").select("id").eq("name", name);
    expect(added.error).toBeNull();
    expect(added.data).toEqual([]);
  });

  test("is not shown to a dentist of a clinic", async ({ page }, testInfo) => {
    const owner = await ownerApi();
    const clinic = await newClinicWithDentist(owner, testInfo);
    await signInDentist(page, clinic);
    await expect(heading(page, "Moji poslovi")).toBeVisible();
    await expect(page.getByRole("banner").getByRole("link", { name: /^Demo/ })).toHaveCount(0);
  });

  test("the visitor's own session can write nothing, whatever it sends", async ({}, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "No screen involved: once is enough");
    const owner = await ownerApi();
    const clinic = await newClinicWithDentist(owner, testInfo);
    const job = await newClinicJob(owner, testInfo, clinic);
    const viewer = await apiSignIn(DEMO_VIEWER.email, DEMO_PASSWORD);
    const me = (await viewer.auth.getUser()).data.user?.id as string;

    // It reads what an owner reads.
    const seen = await viewer.from("jobs").select("id").eq("id", job.id);
    expect(seen.data).toHaveLength(1);
    const readOnly = await viewer.rpc("request_is_read_only");
    expect(readOnly.data).toBe(true);

    // A direct write, a function of the owner, the own profile: each is refused as a
    // change in a read-only request (25006), before any rule of its own is asked.
    const name = uniqueName("Ordinacija Skripte", testInfo);
    const attempts = await Promise.all([
      viewer.from("clinics").insert({ name }),
      viewer.from("clinics").update({ name }).eq("id", clinic.clinicId),
      viewer.from("profiles").update({ full_name: "Netko Drugi" }).eq("id", me),
      viewer.rpc("set_job_price", { p_job_id: job.id, p_price: "1.00" }),
      viewer.rpc("archive_job", { p_job_id: job.id }),
      viewer.rpc("set_clinic_invoice_sharing", { p_clinic_id: clinic.clinicId, p_shared: false }),
    ]);
    expect(attempts.map((attempt) => attempt.error?.code)).toEqual(attempts.map(() => "25006"));

    // The login everybody shares keeps its password.
    const changed = await viewer.auth.updateUser({ password: "Druga-lozinka-123" });
    expect(changed.error).not.toBeNull();
    await apiSignIn(DEMO_VIEWER.email, DEMO_PASSWORD);

    // Nothing of it happened.
    const [clinicRow, price, state] = await Promise.all([
      owner.from("clinics").select("name").eq("id", clinic.clinicId).single(),
      owner.from("job_financials").select("price").eq("job_id", job.id).maybeSingle(),
      owner.from("jobs").select("archived_at").eq("id", job.id).single(),
    ]);
    expect(clinicRow.data?.name).toBe(clinic.clinicName);
    expect(price.data?.price ?? null).toBeNull();
    expect(state.data?.archived_at).toBeNull();

    // The owner's list of accounts holds the laboratory's people, not the visitor; and
    // nobody is handed a stage that belongs to the visitor.
    const staff = await owner.rpc("production_staff");
    expect((staff.data ?? []).map((person: { id: string }) => person.id)).not.toContain(me);
  });
});
