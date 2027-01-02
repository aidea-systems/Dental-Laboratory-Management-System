import { expect, test, type Page } from "@playwright/test";
import {
  addWorkType,
  newClinicJob,
  newClinicWithDentist,
  newLaboratory,
  ownerApi,
  signInLaboratoryOwner,
  TEST_PATIENT,
} from "./support/jobs";
import { uniqueName } from "./support/env";
import {
  alertWith,
  button,
  choice,
  dialogNamed,
  field,
  heading,
  ownerWindow,
  section,
  shown,
  signInDentist,
  statusWith,
} from "./support/screen";

// Laboratories, part 5: a clinic and a laboratory find each other by code (the owner,
// 2026-12-31). Each has a code on its own page; typing the other side's code connects the
// two at once; either side ends it; a code can be replaced. One sign-in of a clinic shows
// its jobs at every laboratory it works with. A clinic changes its own details once it
// has an account.
//
// Every test makes its own clinic (added by the first laboratory, so "kept" by it until
// a code connects it elsewhere) and its own second laboratory, opened by the invented
// administrator. The laboratory the stack starts with beside the first one is shared and
// never changed. All names are invented.

const CODE = /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;
const NOT_FOUND = "Takav kod ne postoji.";

/** The code on the page, as a person reads it. */
async function codeOnScreen(page: Page): Promise<string> {
  const code = section(page, "Vaš kod za povezivanje").locator("[data-connection-code]");
  await expect(code).toHaveText(CODE);
  return (await code.innerText()).trim();
}

test.describe("a clinic types a laboratory's code", () => {
  test("one sign-in then shows the jobs at both laboratories, and an inquiry says which it is for", async ({
    page,
    browser,
  }, testInfo) => {
    test.setTimeout(150_000);
    const first = await ownerApi();
    const clinic = await newClinicWithDentist(first, testInfo);
    const firstJob = await newClinicJob(first, testInfo, clinic);
    const laboratory = await newLaboratory(testInfo);
    const workType = uniqueName("Krunica druge kuće", testInfo);
    await addWorkType(laboratory.api, workType);
    const laboratoryCode = (await laboratory.api.rpc("my_connection_code")).data as string;
    expect(laboratoryCode).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    const firstName = (await first.from("laboratories").select("name").single()).data
      ?.name as string;

    // The clinic's page: its laboratories, its own code, and the way to another one.
    await signInDentist(page, clinic);
    await page.goto("/doktor/ordinacija");
    await expect(heading(page, clinic.clinicName)).toBeVisible();
    const laboratories = section(page, "Laboratoriji");
    await expect(laboratories.getByRole("listitem").filter({ hasText: firstName })).toBeVisible();
    await expect(laboratories.getByText(laboratory.name)).toHaveCount(0);
    const clinicCode = await codeOnScreen(page);
    expect(clinicCode.replace("-", "")).toBe((await clinic.api.rpc("my_connection_code")).data);

    // With one laboratory the form asks for none.
    await page.goto("/doktor/novi-upit");
    await expect(heading(page, "Novi upit")).toBeVisible();
    await expect(choice(page, "Laboratorij")).toHaveCount(0);

    // A code that does not exist is said in the dialog, and nothing is connected.
    await page.goto("/doktor/ordinacija");
    await button(page, "Poveži se s laboratorijem").click();
    const dialog = dialogNamed(page, "Povezivanje s laboratorijem");
    await dialog.getByRole("button", { name: "Poveži", exact: true }).click();
    await expect(dialog.getByText("Upišite kod.")).toBeVisible();
    await field(dialog, "Kod laboratorija").fill("ABCD");
    await dialog.getByRole("button", { name: "Poveži", exact: true }).click();
    await expect(dialog.getByText(/^Kod ima osam znakova\./)).toBeVisible();
    // A laboratory's code is what a clinic types: its own code connects nothing.
    await field(dialog, "Kod laboratorija").fill(clinicCode);
    await dialog.getByRole("button", { name: "Poveži", exact: true }).click();
    await expect(alertWith(dialog, NOT_FOUND)).toBeVisible();

    // The right one, typed carelessly: small letters, a dash, spaces.
    await field(dialog, "Kod laboratorija").fill(
      ` ${laboratoryCode.slice(0, 4).toLowerCase()} - ${laboratoryCode.slice(4).toLowerCase()} `,
    );
    await dialog.getByRole("button", { name: "Poveži", exact: true }).click();
    await expect(statusWith(page, `Povezani ste: ${laboratory.name}.`)).toBeVisible();
    await expect(
      laboratories.getByRole("listitem").filter({ hasText: laboratory.name }),
    ).toBeVisible();

    // The laboratory's owner is told, and reads the clinic from then on.
    await expect
      .poll(async () => {
        const told = await laboratory.api
          .from("notifications")
          .select("payload")
          .eq("type", "connection_made");
        return (told.data ?? []).map(
          (row) => (row.payload as { clinic_name?: string }).clinic_name,
        );
      })
      .toEqual([clinic.clinicName]);
    const seen = await laboratory.api.from("clinics").select("id").eq("id", clinic.clinicId);
    expect(seen.data).toHaveLength(1);

    // "Novi upit" now asks which laboratory, and offers only what that one makes.
    await page.goto("/doktor/novi-upit");
    await button(page, "Dalje").click();
    await expect(shown(page, "Odaberite laboratorij kojem šaljete upit.")).toBeVisible();
    await expect(shown(page, "Korak 1 od 3")).toBeVisible();
    await choice(page, "Laboratorij").selectOption({ label: laboratory.name });
    await expect(choice(page, "Vrsta rada").getByRole("option", { name: workType })).toHaveCount(1);
    // The only thing that laboratory makes is chosen already.
    await expect(choice(page, "Vrsta rada").locator("option:checked")).toHaveText(workType);
    await button(page, "Dalje").click();
    await expect(shown(page, "Korak 2 od 3")).toBeVisible();
    await field(page, "Ime pacijenta").fill("Izmišljena Pacijentica");
    await button(page, "Dalje").click();
    await expect(shown(page, "Korak 3 od 3")).toBeVisible();
    await expect(shown(page, laboratory.name)).toBeVisible();
    await button(page, "Pošalji upit").click();
    await expect(page).toHaveURL(/\/doktor\/poslovi\/[0-9a-f-]{36}$/);
    await expect(shown(page, `Laboratorij: ${laboratory.name}`)).toBeVisible();
    const inquiryId = page.url().split("/").pop() as string;

    // It went to that laboratory and to no other.
    const theirs = await laboratory.api.from("jobs").select("id, status").eq("id", inquiryId);
    expect(theirs.data).toEqual([{ id: inquiryId, status: "inquiry" }]);
    const notOurs = await first.from("jobs").select("id").eq("id", inquiryId);
    expect(notOurs.data).toEqual([]);

    // One list, both laboratories, each job with whose it is.
    await page.goto("/doktor");
    await expect(heading(page, "Moji poslovi")).toBeVisible();
    // (Each laboratory numbers its jobs by itself, so the two can carry one number:
    // that is why the row names the laboratory. The names are compared whole: the
    // first laboratory's can be the beginning of the other's.)
    const rows = page.getByRole("main").getByRole("listitem");
    const of = (name: string) => rows.filter({ has: page.getByText(name, { exact: true }) });
    await expect(of(laboratory.name)).toHaveCount(1);
    await expect(of(firstName)).toHaveCount(1);
    await expect(of(firstName)).toContainText(firstJob.number);
    // The first line of a row: the patient and the laboratory, with a line between them,
    // and the job's number small beside (the owner, 2027-01-01: a job is called by its
    // patient).
    await expect(of(firstName)).toContainText(`${TEST_PATIENT}|${firstName}${firstJob.number}`);
    await expect(of(laboratory.name)).toContainText(`Izmišljena Pacijentica|${laboratory.name}`);

    // The first laboratory still works with the clinic, and no longer keeps it: a clinic
    // that a code connected stands on its own.
    const owner = await ownerWindow(browser);
    await owner.goto(`/vlasnik/ordinacije/${clinic.clinicId}`);
    await expect(heading(owner, clinic.clinicName)).toBeVisible();
    await expect(shown(owner, /^Ova ordinacija ima vlastiti pristup platformi\./)).toBeVisible();
    await expect(button(owner, "Uredi ordinaciju")).toHaveCount(0);
    await expect(button(owner, "Promijeni vrstu")).toHaveCount(0);
    await expect(button(owner, "Dodaj doktora")).toHaveCount(0);
    await expect(owner.getByRole("button", { name: /^Prekini suradnju/ })).toBeVisible();
    await owner.context().close();

    // The same from a script: nothing of the clinic is the first laboratory's to change.
    const renamed = await first
      .from("clinics")
      .update({ name: "Preimenovana" })
      .eq("id", clinic.clinicId)
      .select("id");
    expect(renamed.data ?? []).toEqual([]);
    const added = await first
      .from("dentists")
      .insert({ clinic_id: clinic.clinicId, full_name: "Doktor Uljez" })
      .select("id");
    expect(added.error, "a doctor added to a clinic that stands on its own").not.toBeNull();
    // An account of a doctor is the administrator's to give, in every clinic.
    const invited = await first.rpc("create_invitation", {
      p_email: `uljez.${Date.now()}@lab.test`,
      p_role: "dentist",
      p_full_name: "Doktor Uljez",
      p_token_hash: "c".repeat(64),
      p_clinic_id: clinic.clinicId,
    });
    expect(invited.error?.message).toBe("dentist_account_by_admin");
    // It still opens jobs for the clinic.
    const another = await newClinicJob(first, testInfo, clinic);
    expect(another.number).toBeTruthy();
  });
});

test.describe("a laboratory types a clinic's code", () => {
  test("the two work together at once; either side ends it, and what there is stays", async ({
    page,
    browser,
  }, testInfo) => {
    test.setTimeout(150_000);
    const first = await ownerApi();
    const clinic = await newClinicWithDentist(first, testInfo);
    const laboratory = await newLaboratory(testInfo);
    const workType = uniqueName("Most druge kuće", testInfo);
    await addWorkType(laboratory.api, workType);
    const clinicCode = (await clinic.api.rpc("my_connection_code")).data as string;

    // The owner's list of clinics holds the laboratory's own code and the way to a clinic.
    await signInLaboratoryOwner(page, laboratory);
    await page.goto("/vlasnik/ordinacije");
    await expect(heading(page, "Ordinacije")).toBeVisible();
    await expect(shown(page, "Još nema ordinacija.")).toBeVisible();
    const before = await codeOnScreen(page);

    await button(page, "Poveži kodom").click();
    const dialog = dialogNamed(page, "Povezivanje kodom");
    // A laboratory's own code is not a clinic's.
    await field(dialog, "Kod ordinacije").fill(before);
    await dialog.getByRole("button", { name: "Poveži", exact: true }).click();
    await expect(alertWith(dialog, NOT_FOUND)).toBeVisible();
    await field(dialog, "Kod ordinacije").fill(clinicCode);
    await dialog.getByRole("button", { name: "Poveži", exact: true }).click();
    await expect(statusWith(page, `Povezani ste: ${clinic.clinicName}.`)).toBeVisible();
    const row = page.getByRole("main").getByRole("link", { name: new RegExp(clinic.clinicName) });
    await expect(row).toBeVisible();

    // The clinic's doctor reads the new laboratory, and can order from it.
    const names = await clinic.api.from("laboratories").select("name");
    expect((names.data ?? []).map((item) => item.name)).toContain(laboratory.name);
    const sent = await clinic.api.rpc("submit_inquiry", {
      p_work_type_id: (
        await laboratory.api.from("work_types").select("id").eq("name", workType).single()
      ).data?.id as string,
      p_patient_name: "Izmišljeni Pacijent",
    });
    expect(sent.error).toBeNull();

    // A new code: the old one stops working at once, and whoever is connected stays so.
    await button(page, "Zamijeni kod").click();
    const replace = dialogNamed(page, "Zamijeniti kod za povezivanje?");
    await replace.getByRole("button", { name: "Zamijeni kod", exact: true }).click();
    await expect(statusWith(page, "Kod je zamijenjen. Stari više ne vrijedi.")).toBeVisible();
    await expect.poll(async () => codeOnScreen(page)).not.toBe(before);
    const stale = await clinic.api.rpc("connect_by_code", { p_code: before.replace("-", "") });
    expect(stale.data?.[0]?.outcome).toBe("code_not_found");
    await expect(row).toBeVisible();

    // The laboratory does not keep this clinic: it reads it, and changes nothing of it.
    await row.click();
    await expect(heading(page, clinic.clinicName)).toBeVisible();
    await expect(shown(page, /^Ova ordinacija ima vlastiti pristup platformi\./)).toBeVisible();
    await expect(button(page, "Dodaj doktora")).toHaveCount(0);
    await expect(shown(page, clinic.dentistName)).toBeVisible();

    // The laboratory ends it. The clinic's doctor is told; the inquiry stays readable.
    await page.getByRole("button", { name: /^Prekini suradnju/ }).click();
    const end = dialogNamed(page, `Prekinuti suradnju: ${clinic.clinicName}?`);
    await expect(end.getByText(/Dosadašnji poslovi, računi i uplate ostaju\./)).toBeVisible();
    await end.getByRole("button", { name: "Prekini suradnju", exact: true }).click();
    await expect(statusWith(page, "Suradnja je prekinuta.")).toBeVisible();
    await expect(shown(page, "Suradnja prekinuta")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Prekini suradnju/ })).toHaveCount(0);
    await expect(shown(page, /^S ovom ordinacijom više ne surađujete\./)).toBeVisible();

    const dentist = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const clinicPage = await dentist.newPage();
    await signInDentist(clinicPage, clinic);
    await clinicPage.goto("/doktor/obavijesti");
    await expect(
      shown(clinicPage, `Laboratorij ${laboratory.name} prekinuo je suradnju.`, false),
    ).toBeVisible();
    await clinicPage.goto("/doktor/ordinacija");
    const former = section(clinicPage, "Laboratoriji")
      .getByRole("listitem")
      .filter({ hasText: laboratory.name });
    await expect(former).toContainText("Suradnja prekinuta");
    await expect(former.getByRole("button")).toHaveCount(0);
    // Nothing new goes there: with one laboratory left the form asks for none.
    await clinicPage.goto("/doktor/novi-upit");
    await expect(heading(clinicPage, "Novi upit")).toBeVisible();
    await expect(choice(clinicPage, "Laboratorij")).toHaveCount(0);
    await expect(
      choice(clinicPage, "Vrsta rada").getByRole("option", { name: workType }),
    ).toHaveCount(0);
    const refused = await clinic.api.rpc("submit_inquiry", {
      p_work_type_id: (
        await laboratory.api.from("work_types").select("id").eq("name", workType).single()
      ).data?.id as string,
      p_patient_name: "Izmišljeni Pacijent",
    });
    expect(refused.error?.message).toBe("work_type_not_found");
    // What they did together is still there, with the laboratory's name on it.
    await clinicPage.goto("/doktor");
    await expect(
      clinicPage
        .getByRole("main")
        .getByRole("listitem")
        .filter({ has: clinicPage.getByText(laboratory.name, { exact: true }) }),
    ).toHaveCount(1);

    // The clinic comes back by typing the laboratory's new code, and then ends it itself.
    const fresh = (await laboratory.api.rpc("my_connection_code")).data as string;
    await clinicPage.goto("/doktor/ordinacija");
    await button(clinicPage, "Poveži se s laboratorijem").click();
    const again = dialogNamed(clinicPage, "Povezivanje s laboratorijem");
    await field(again, "Kod laboratorija").fill(fresh);
    await again.getByRole("button", { name: "Poveži", exact: true }).click();
    await expect(statusWith(clinicPage, `Povezani ste: ${laboratory.name}.`)).toBeVisible();
    await expect(former).not.toContainText("Suradnja prekinuta");
    const pairs = await laboratory.api
      .from("laboratory_clinics")
      .select("id, disconnected_at")
      .eq("clinic_id", clinic.clinicId);
    expect(pairs.data).toHaveLength(1);
    expect(pairs.data?.[0]?.disconnected_at).toBeNull();

    await former.getByRole("button", { name: /^Prekini suradnju/ }).click();
    const leave = dialogNamed(clinicPage, `Prekinuti suradnju: ${laboratory.name}?`);
    await expect(leave.getByText(/^Tom laboratoriju više nećete moći slati upite\./)).toBeVisible();
    await leave.getByRole("button", { name: "Prekini suradnju", exact: true }).click();
    await expect(statusWith(clinicPage, "Suradnja je prekinuta.")).toBeVisible();
    await expect(former).toContainText("Suradnja prekinuta");
    await expect
      .poll(async () => {
        const told = await laboratory.api
          .from("notifications")
          .select("type")
          .eq("type", "connection_ended");
        return told.data?.length ?? 0;
      })
      .toBe(1);
    await dentist.close();
  });
});

test.describe("a clinic's own details", () => {
  test("its doctor changes them; the laboratory that added the clinic no longer does", async ({
    page,
    browser,
  }, testInfo) => {
    const first = await ownerApi();
    const clinic = await newClinicWithDentist(first, testInfo);
    const address = `Izmišljena ulica ${testInfo.workerIndex + 1}, Zadar`;

    await signInDentist(page, clinic);
    await page.goto("/doktor/ordinacija");
    await button(page, "Uredi podatke").click();
    const dialog = dialogNamed(page, "Podaci o ordinaciji");
    await expect(field(dialog, "Naziv ordinacije")).toHaveValue(clinic.clinicName);
    // The kind of the clinic is not the clinic's to say.
    await expect(choice(dialog, "Vrsta")).toHaveCount(0);
    await field(dialog, "Naziv ordinacije").fill("");
    await dialog.getByRole("button", { name: "Spremi", exact: true }).click();
    await expect(dialog.getByText("Ovo polje je obavezno.")).toBeVisible();
    await field(dialog, "Naziv ordinacije").fill(clinic.clinicName);
    await field(dialog, "Adresa (neobavezno)").fill(address);
    await field(dialog, "Telefon (neobavezno)").fill("023 000 123");
    await dialog.getByRole("button", { name: "Spremi", exact: true }).click();
    await expect(statusWith(page, "Podaci su spremljeni.")).toBeVisible();
    await expect(shown(page, address)).toBeVisible();

    // The laboratory reads the new details. It keeps the clinic (it added it by hand),
    // so it still says what kind it is and adds its doctors; the name and the contact
    // are the clinic's.
    const owner = await ownerWindow(browser);
    await owner.goto(`/vlasnik/ordinacije/${clinic.clinicId}`);
    await expect(shown(owner, address)).toBeVisible();
    await expect(
      shown(owner, "Ordinacija ima svoj račun i sama uređuje svoje podatke."),
    ).toBeVisible();
    await expect(button(owner, "Uredi ordinaciju")).toHaveCount(0);
    await expect(button(owner, "Dodaj doktora")).toBeVisible();
    await button(owner, "Promijeni vrstu").click();
    const kind = dialogNamed(owner, "Promijeni vrstu");
    await expect(field(kind, "Naziv ordinacije")).toHaveCount(0);
    await choice(kind, "Vrsta").selectOption({ label: "Partnerski laboratorij" });
    await kind.getByRole("button", { name: "Spremi", exact: true }).click();
    await expect(statusWith(owner, "Promjene su spremljene.")).toBeVisible();
    await expect(shown(owner, "Partnerski laboratorij")).toBeVisible();
    await owner.context().close();

    // From a script the owner is told the same, and nothing changes.
    const renamed = await first
      .from("clinics")
      .update({ name: "Preimenovana" })
      .eq("id", clinic.clinicId)
      .select("id");
    expect(renamed.error?.message).toBe("clinic_edits_itself");
    const now = await first
      .from("clinics")
      .select("name, address, kind")
      .eq("id", clinic.clinicId)
      .single();
    expect(now.data).toEqual({ name: clinic.clinicName, address, kind: "laboratory" });
    // A doctor has no way to change the kind, nor another clinic.
    const direct = await clinic.api
      .from("clinics")
      .update({ kind: "clinic" })
      .eq("id", clinic.clinicId)
      .select("id");
    expect(direct.data ?? []).toEqual([]);
  });
});
