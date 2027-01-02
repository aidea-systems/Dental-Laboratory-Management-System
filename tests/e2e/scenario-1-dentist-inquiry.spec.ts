import { expect, test } from "@playwright/test";
import { apiSignIn, DEMO_ACCOUNTS, DEMO_PASSWORD, uniqueName } from "./support/env";
import {
  newClinicWithDentist,
  newInquiry,
  ownCatalogue,
  ownerApi,
  TEST_PATIENT,
} from "./support/jobs";
import {
  alertWith,
  button,
  choice,
  choose,
  chooseContaining,
  dialogNamed,
  download,
  field,
  heading,
  invented,
  JOB_NUMBER,
  jobsTab,
  NO_SCREEN,
  ONE_PIXEL_PNG,
  ownerWindow,
  rowOf,
  searchJobs,
  section,
  shown,
  signInDentist,
  shownJobNumber,
} from "./support/screen";

// Phase 4: a dentist's inquiry. SRS 26.2, Scenario 1 ("Dentist Submits a Job"), and every
// "Done when" item of the phase:
//   - Playwright passes scenario 1 (scenario 5 has its own file);
//   - accepting twice (two tabs) creates one set of stages;
//   - employees never see inquiries.
// The permission tests go around the application, straight to the API, the way a
// hand-written script would.
//
// Every test makes its own clinic and its own dentist, who signs in on the login page.
// All clinics, people, patients and files are invented.

const DENTIST_JOB_URL = /\/doktor\/poslovi\/[0-9a-f-]{36}$/;
const STAGES = ["Priprema", "Izrada", "Kontrola"];
const DRAFT_NOTICE = "Nastavljate upit koji ste ranije započeli.";

test.describe("scenario 1: a dentist submits a job", () => {
  test("the dentist sends an inquiry with files, the owner accepts it and the job starts", async ({
    page,
    browser,
  }, testInfo) => {
    test.setTimeout(150_000);
    const api = await ownerApi();
    const dentist = await newClinicWithDentist(api, testInfo);
    const { workTypeName, templateName } = await ownCatalogue(api, testInfo);
    const patient = uniqueName("Pacijent Probni", testInfo);

    // 1. The dentist logs in. The home page is the list of jobs, still empty.
    await signInDentist(page, dentist);
    await expect(heading(page, "Moji poslovi")).toBeVisible();
    await expect(shown(page, "Još nemate poslova.")).toBeVisible();

    // 2. The dentist creates a new inquiry, in three short steps.
    await page.getByRole("main").getByRole("link", { name: "Novi upit" }).first().click();
    await expect(heading(page, "Novi upit")).toBeVisible();
    // The clinic is shown, never asked for.
    await expect(shown(page, `Upit šaljete u ime ordinacije ${dentist.clinicName}.`)).toBeVisible();
    await expect(choice(page, "Ordinacija")).toHaveCount(0);

    await expect(shown(page, "Korak 1 od 3")).toBeVisible();
    await button(page, "Dalje").click();
    await expect(shown(page, "Odaberite vrstu rada.")).toBeVisible();
    await expect(shown(page, "Korak 1 od 3")).toBeVisible();

    await choice(page, "Vrsta rada").selectOption({ label: workTypeName });
    await field(page, "Opis posla (neobavezno)").fill("Krunica 16, cirkon, boja A2");
    // Employees read the description, so the form says not to put the patient there.
    await expect(shown(page, /Ne upisujte ime pacijenta ovdje/, false)).toBeVisible();
    // A date that has passed is refused on the step it belongs to.
    await field(page, "Željeni rok (neobavezno)").fill("1.1.2020");
    await button(page, "Dalje").click();
    await expect(shown(page, /^Taj je datum već prošao\./)).toBeVisible();
    await field(page, "Željeni rok (neobavezno)").fill("20.3.2030");
    // Enter in a field means "next", not "send".
    await field(page, "Željeni rok (neobavezno)").press("Enter");

    await expect(shown(page, "Korak 2 od 3")).toBeVisible();
    // Every job has a patient (the owner's decision of 2026-12-30): the step says so.
    await button(page, "Dalje").click();
    await expect(
      shown(page, "Upišite ime i prezime pacijenta. Svaki posao ima pacijenta."),
    ).toBeVisible();
    await expect(shown(page, "Korak 2 od 3")).toBeVisible();
    await field(page, "Ime pacijenta").fill(patient);
    await field(page, "Oznaka pacijenta (neobavezno)").fill("K-17");
    await field(page, "Opis slučaja (neobavezno)").fill("Proba za tjedan dana");
    await button(page, "Dalje").click();

    await expect(shown(page, "Korak 3 od 3")).toBeVisible();
    for (const text of [
      workTypeName,
      "20.03.2030.",
      "Krunica 16, cirkon, boja A2",
      patient,
      "K-17",
      "Proba za tjedan dana",
    ]) {
      await expect(shown(page, text)).toBeVisible();
    }
    await button(page, "Pošalji upit").click();

    // 4. and 5. The system gives the inquiry a number, and its status is UPIT.
    await expect(page).toHaveURL(DENTIST_JOB_URL);
    const number = await shownJobNumber(page);
    expect(number).toMatch(JOB_NUMBER);
    await expect(heading(page, patient)).toBeVisible();
    const jobId = page.url().split("/").at(-1) as string;
    await expect(page.getByText(`Upit ${number} je poslan laboratoriju.`)).toBeVisible();
    await expect(shown(page, "UPIT")).toBeVisible();
    await expect(shown(page, "Čeka odgovor laboratorija").first()).toBeVisible();
    await expect(shown(page, patient).first()).toBeVisible();
    await expect(shown(page, "Upit je poslan laboratoriju.")).toBeVisible();

    // 3. The dentist uploads an STL file and a photograph.
    const scan = invented("gornja_celjust.stl", 180_000);
    const stl = section(page, "STL datoteke");
    await choose(page, button(stl, "Dodaj STL datoteke"), [scan]);
    await expect(button(stl, "Preuzmi gornja_celjust.stl, verzija 1")).toBeVisible({
      timeout: 30_000,
    });
    const photos = section(page, "Fotografije");
    await choose(page, button(photos, "Dodaj fotografije"), [
      { name: "osmijeh.png", mimeType: "image/png", buffer: ONE_PIXEL_PNG },
    ]);
    await expect(button(photos, "Otvori fotografiju osmijeh.png")).toBeVisible({
      timeout: 30_000,
    });
    // A file of the wrong kind is refused where it was added.
    await choose(page, button(stl, "Dodaj STL datoteke"), [invented("nalaz.pdf", 1_000)]);
    await expect(alertWith(stl, "Ovdje se mogu dodati samo STL datoteke.")).toBeVisible();

    // The form is empty the next time, and nothing is left on the device.
    await page.goto("/doktor/novi-upit");
    await expect(choice(page, "Vrsta rada")).toHaveValue("");
    await expect(field(page, "Opis posla (neobavezno)")).toHaveValue("");
    await expect(page.getByText(DRAFT_NOTICE)).toHaveCount(0);

    // 6. The owner sees the new inquiry: a notification, and the list of inquiries.
    const owner = await ownerWindow(browser);
    await owner.goto("/vlasnik/obavijesti");
    const news = owner.getByRole("link", {
      name: `Novi upit ${patient}: ${dentist.clinicName}, ${dentist.dentistName}.`,
    });
    await expect(news).toBeVisible();
    await owner.goto("/vlasnik/poslovi/upiti");
    await expect(rowOf(owner, number)).toContainText("Čeka vašu odluku");
    await expect(rowOf(owner, number)).toContainText(dentist.clinicName);
    // Not among the jobs in production: it is not one yet. A search finds it, as what it is.
    await owner.goto(`/vlasnik/poslovi?ordinacija=${dentist.clinicId}`);
    await expect(shown(owner, "Nema poslova koji odgovaraju.")).toBeVisible();
    await expect(rowOf(owner, number)).toHaveCount(0);
    await jobsTab(owner, "Popis").click();
    await searchJobs(owner, number);
    await expect(rowOf(owner, number)).toContainText("UPIT");
    await jobsTab(owner, /^Upiti/).click();
    // The list just left holds a link to the same inquiry and stays in the page, hidden: a
    // click that began on it would wait for it for ever. Wait for the new list first.
    await expect(owner).toHaveURL(/\/vlasnik\/poslovi\/upiti$/);
    await expect(rowOf(owner, number)).toContainText("Čeka vašu odluku");
    await rowOf(owner, number).click();

    await expect(heading(owner, number)).toBeVisible();
    await expect(shown(owner, "UPIT")).toBeVisible();
    await expect(shown(owner, "Upit čeka vašu odluku")).toBeVisible();
    for (const text of ["Krunica 16, cirkon, boja A2", patient, "K-17", dentist.clinicName]) {
      await expect(shown(owner, text).first()).toBeVisible();
    }
    // The clinic's own files: marked as such, downloadable, and not the owner's to unshare.
    const ownerStl = section(owner, "STL datoteke");
    await expect(ownerStl.getByText("Dodala ordinacija", { exact: true })).toBeVisible();
    await expect(owner.getByRole("button", { name: /Prestani dijeliti/ })).toHaveCount(0);
    await expect(owner.getByRole("button", { name: /Podijeli s ordinacijom/ })).toHaveCount(0);
    const saved = await download(owner, button(ownerStl, "Preuzmi gornja_celjust.stl, verzija 1"));
    expect(saved.name).toBe("gornja_celjust.stl");
    expect(saved.bytes.equals(scan.buffer), "the bytes the dentist uploaded").toBe(true);
    await expect(
      button(section(owner, "Fotografije"), "Otvori fotografiju osmijeh.png"),
    ).toBeVisible();
    // An inquiry has no stages, no template and nothing to edit yet.
    await expect(owner.getByRole("heading", { name: "Faze izrade" })).toHaveCount(0);
    await expect(button(owner, "Uredi podatke")).toHaveCount(0);

    // 7. and 9. The owner accepts the inquiry and selects a production template.
    await button(owner, "Prihvati upit").click();
    const accept = dialogNamed(owner, `Prihvati upit ${patient}`);
    await button(accept, "Prihvati i započni posao").click();
    await expect(accept.getByText("Odaberite predložak izrade.")).toBeVisible();
    await chooseContaining(choice(accept, "Predložak izrade"), templateName);
    await expect(accept.getByText(/Doktor traži rok 20\.03\.2030\./)).toBeVisible();
    await field(accept, "Očekivani završetak (neobavezno)").fill("18.3.2030");
    await choice(accept, "Prioritet").selectOption({ label: "Hitno" });
    await field(accept, "Uputa za laboratorij (neobavezno)").fill("Paziti na boju, interna uputa");
    await button(accept, "Prihvati i započni posao").click();
    await expect(accept).toHaveCount(0);
    await expect(owner.getByText("Upit je prihvaćen. Posao je započet.").first()).toBeVisible();

    // 8. The job becomes ZAPOČETO, with the stages of the template.
    await expect(shown(owner, "ZAPOČETO")).toBeVisible();
    await expect(shown(owner, "UPIT")).toHaveCount(0);
    await expect(shown(owner, "Hitno")).toBeVisible();
    await expect(shown(owner, templateName)).toBeVisible();
    await expect(shown(owner, "Paziti na boju, interna uputa")).toBeVisible();
    await expect(owner.getByRole("heading", { name: "Faze izrade" })).toBeVisible();
    await expect(button(owner, "Prihvati upit")).toHaveCount(0);
    const stages = await api
      .from("job_stages")
      .select("name, status, sequence")
      .eq("job_id", jobId)
      .order("sequence");
    expect(stages.data).toEqual([
      { name: "Priprema", status: "available", sequence: 1 },
      { name: "Izrada", status: "pending", sequence: 2 },
      { name: "Kontrola", status: "pending", sequence: 3 },
    ]);
    const job = await api
      .from("jobs")
      .select("number, status, clinic_id, dentist_id, expected_date, deadline, priority")
      .eq("id", jobId)
      .single();
    expect(job.data).toEqual({
      number,
      status: "started",
      // The clinic and the dentist of the account that sent it.
      clinic_id: dentist.clinicId,
      dentist_id: dentist.dentistId,
      expected_date: "2030-03-18",
      deadline: "2030-03-18",
      priority: "urgent",
    });

    // It has moved from the inquiries to the jobs in production.
    await owner.goto("/vlasnik/poslovi/upiti");
    await expect(heading(owner, "Poslovi")).toBeVisible();
    await expect(rowOf(owner, number)).toHaveCount(0);
    await jobsTab(owner, "Popis").click();
    await searchJobs(owner, number);
    await expect(rowOf(owner, number)).toBeVisible();

    // The dentist is told, and sees where the job stands: nothing internal to the laboratory.
    await page.goto("/doktor/obavijesti");
    await page
      .getByRole("link", { name: `Laboratorij je prihvatio upit ${patient}. Posao je započet.` })
      .click();
    await expect(page).toHaveURL(new RegExp(`/doktor/poslovi/${jobId}$`));
    await expect(shown(page, "ZAPOČETO")).toBeVisible();
    await expect(shown(page, "U izradi").first()).toBeVisible();
    await expect(shown(page, "Priprema")).toBeVisible();
    await expect(shown(page, "18.03.2030.")).toBeVisible();
    await expect(shown(page, "Upit je prihvaćen. Posao je započet.")).toBeVisible();
    const main = page.getByRole("main");
    await expect(main).not.toContainText("Paziti na boju, interna uputa");
    await expect(main).not.toContainText("Hitno");
    await expect(main).not.toContainText(DEMO_ACCOUNTS.owner.fullName);
    await expect(main).not.toContainText(STAGES[1] as string);
    // The inquiry is the laboratory's job now: nothing to correct, nothing to add.
    await expect(button(page, "Uredi upit")).toHaveCount(0);
    await expect(button(page, "Dodaj STL datoteke")).toHaveCount(0);
    await expect(button(page, "Preuzmi gornja_celjust.stl, verzija 1")).toBeVisible();

    await page.goto("/doktor");
    await expect(rowOf(page, number)).toContainText("U izradi");
    await owner.context().close();
  });

  test("the draft is kept when the page closes, and removed at log-out", async ({
    page,
    context,
  }, testInfo) => {
    const api = await ownerApi();
    const dentist = await newClinicWithDentist(api, testInfo);
    const { workTypeName } = await ownCatalogue(api, testInfo);
    const patient = uniqueName("Pacijent Probni", testInfo);
    const storedDrafts = (window: typeof page) =>
      window.evaluate(() =>
        Object.keys(window.localStorage).filter((key) => key.startsWith("dental-lab.")),
      );

    await signInDentist(page, dentist);
    await page.goto("/doktor/novi-upit");
    await choice(page, "Vrsta rada").selectOption({ label: workTypeName });
    await field(page, "Opis posla (neobavezno)").fill("Most 14-16");
    await field(page, "Željeni rok (neobavezno)").fill("20.3.2030");
    await button(page, "Dalje").click();
    await field(page, "Ime pacijenta").fill(patient);
    await expect.poll(() => storedDrafts(page)).toHaveLength(1);

    // The page is closed by mistake. A new one continues where the first stopped.
    await page.close();
    const again = await context.newPage();
    await again.goto("/doktor/novi-upit");
    await expect(again.getByRole("status").filter({ hasText: DRAFT_NOTICE })).toBeVisible();
    await expect(shown(again, "Korak 2 od 3")).toBeVisible();
    await expect(field(again, "Ime pacijenta")).toHaveValue(patient);
    await button(again, "Natrag").click();
    await expect(choice(again, "Vrsta rada").locator("option:checked")).toHaveText(workTypeName);
    await expect(field(again, "Opis posla (neobavezno)")).toHaveValue("Most 14-16");
    await expect(field(again, "Željeni rok (neobavezno)")).toHaveValue("20.03.2030.");

    // Starting over empties the form and what was kept.
    await button(again, "Počni ispočetka").click();
    await expect(field(again, "Opis posla (neobavezno)")).toHaveValue("");
    await expect(choice(again, "Vrsta rada")).toHaveValue("");
    await expect(again.getByText(DRAFT_NOTICE)).toHaveCount(0);
    await expect.poll(() => storedDrafts(again)).toEqual([]);

    // A draft can hold a patient's name: logging out removes it from the device.
    await choice(again, "Vrsta rada").selectOption({ label: workTypeName });
    await button(again, "Dalje").click();
    await field(again, "Ime pacijenta").fill(patient);
    await expect.poll(() => storedDrafts(again)).toHaveLength(1);
    await again.goto("/doktor/profil");
    await again.getByRole("main").getByRole("button", { name: "Odjavi se" }).click();
    await expect(again).toHaveURL(/\/prijava$/);
    expect(await storedDrafts(again)).toEqual([]);

    await signInDentist(again, dentist);
    await again.goto("/doktor/novi-upit");
    await expect(shown(again, "Korak 1 od 3")).toBeVisible();
    await expect(again.getByText(DRAFT_NOTICE)).toHaveCount(0);
    await expect(choice(again, "Vrsta rada")).toHaveValue("");
  });

  test("the laboratory asks for more; the dentist corrects the inquiry and answers, until it is accepted", async ({
    page,
    browser,
  }, testInfo) => {
    test.setTimeout(120_000);
    const api = await ownerApi();
    const dentist = await newClinicWithDentist(api, testInfo);
    const { workTypeId, templateId } = await ownCatalogue(api, testInfo);
    // A job is called by its patient (the owner, 2027-01-01), in titles and notifications.
    const patient = uniqueName("Pacijent Probni", testInfo);
    const inquiry = await newInquiry(dentist.api, workTypeId, {
      description: "Krunica 16",
      patientName: patient,
    });

    // The owner asks. A question needs a text.
    const owner = await ownerWindow(browser);
    await owner.goto(`/vlasnik/poslovi/${inquiry.id}`);
    await button(owner, "Zatraži podatke").click();
    const ask = dialogNamed(owner, `Zatraži dodatne podatke za ${patient}`);
    await button(ask, "Pošalji pitanje").click();
    await expect(ask.getByText("Ovo polje je obavezno.")).toBeVisible();
    await field(ask, "Što trebate znati").fill("Koja je boja zuba?");
    await button(ask, "Pošalji pitanje").click();
    await expect(ask).toHaveCount(0);
    await expect(owner.getByText("Pitanje je poslano ordinaciji.").first()).toBeVisible();
    await expect(shown(owner, "Čeka se odgovor ordinacije")).toBeVisible();
    await expect(shown(owner, "Čeka odgovor ordinacije")).toBeVisible();
    await expect(shown(owner, "Koja je boja zuba?")).toBeVisible();
    // The inquiry stays an inquiry, and can still be accepted or rejected.
    await expect(shown(owner, "UPIT")).toBeVisible();
    await expect(button(owner, "Prihvati upit")).toBeVisible();

    // The dentist is told, and finds the inquiry at the top of the list.
    await signInDentist(page, dentist);
    const waiting = section(page, "Čeka vaš odgovor");
    await expect(rowOf(waiting, inquiry.number)).toContainText("Laboratorij čeka vaš odgovor");
    await page.goto("/doktor/obavijesti");
    await page
      .getByRole("link", {
        name: `Laboratorij traži dodatne podatke za upit ${patient}.`,
      })
      .click();
    await expect(heading(page, inquiry.number)).toBeVisible();
    await expect(shown(page, "Laboratorij čeka vaš odgovor").first()).toBeVisible();
    await expect(shown(page, "Koja je boja zuba?").first()).toBeVisible();
    // The laboratory's people are not named to a dentist.
    await expect(page.getByRole("main")).not.toContainText(DEMO_ACCOUNTS.owner.fullName);

    // The dentist corrects the inquiry. A date that has passed is refused, in the dialog.
    await button(page, "Uredi upit").click();
    const edit = dialogNamed(page, `Uredi upit ${patient}`);
    await expect(field(edit, "Opis posla (neobavezno)")).toHaveValue("Krunica 16");
    await field(edit, "Opis posla (neobavezno)").fill("Krunica 16, cirkon, boja A3");
    await field(edit, "Oznaka pacijenta (neobavezno)").fill("K-21");
    await field(edit, "Željeni rok (neobavezno)").fill("1.1.2020");
    await button(edit, "Spremi").click();
    await expect(alertWith(edit, "Taj je datum već prošao.")).toBeVisible();
    await expect(field(edit, "Opis posla (neobavezno)")).toHaveValue("Krunica 16, cirkon, boja A3");
    await field(edit, "Željeni rok (neobavezno)").fill("21.3.2030");
    await button(edit, "Spremi").click();
    await expect(edit).toHaveCount(0);
    await expect(shown(page, "Krunica 16, cirkon, boja A3")).toBeVisible();
    await expect(shown(page, "K-21")).toBeVisible();
    await expect(shown(page, "21.03.2030.")).toBeVisible();
    // The history names what changed, never the values.
    await expect(
      shown(
        page,
        "Ordinacija je promijenila: opis posla, rok koji traži doktor, podaci o pacijentu.",
      ),
    ).toBeVisible();

    // The dentist answers. The laboratory is not waiting for the clinic any more.
    await button(page, "Odgovori laboratoriju").click();
    const answer = dialogNamed(page, `Odgovor laboratoriju za ${patient}`);
    await field(answer, "Vaš odgovor").fill("Boja A3, upisano u opis.");
    await button(answer, "Pošalji odgovor").click();
    await expect(answer).toHaveCount(0);
    await expect(page.getByText("Odgovor je poslan laboratoriju.").first()).toBeVisible();
    await expect(shown(page, "Čeka odgovor laboratorija").first()).toBeVisible();
    await expect(button(page, "Odgovori laboratoriju")).toHaveCount(0);
    await expect(shown(page, "Boja A3, upisano u opis.")).toBeVisible();

    // The owner is told, and reads the answer and the corrected inquiry.
    await owner.goto("/vlasnik/obavijesti");
    await owner
      .getByRole("link", {
        name: `Ordinacija ${dentist.clinicName} odgovorila je na vaše pitanje o upitu ${patient}.`,
      })
      .click();
    await expect(heading(owner, inquiry.number)).toBeVisible();
    await expect(shown(owner, "Upit čeka vašu odluku")).toBeVisible();
    await expect(shown(owner, "Boja A3, upisano u opis.")).toBeVisible();
    await expect(shown(owner, "Krunica 16, cirkon, boja A3")).toBeVisible();
    await expect(shown(owner, "K-21")).toBeVisible();
    await owner.context().close();

    // The dentist starts another correction; meanwhile the laboratory accepts the inquiry.
    await button(page, "Uredi upit").click();
    await field(edit, "Opis posla (neobavezno)").fill("Prekasno promijenjen opis");
    const accepted = await api.rpc("accept_inquiry", {
      p_job_id: inquiry.id,
      p_template_id: templateId,
    });
    expect(accepted.error).toBeNull();
    await button(edit, "Spremi").click();
    await expect(
      alertWith(edit, "Laboratorij je ovaj upit u međuvremenu prihvatio ili odbio"),
    ).toBeVisible();
    // Closing the dialog brings the page up to date: the job is in production, as accepted.
    await button(edit, "Odustani").click();
    await expect(shown(page, "U izradi").first()).toBeVisible();
    await expect(button(page, "Uredi upit")).toHaveCount(0);
    await expect(shown(page, "Krunica 16, cirkon, boja A3")).toBeVisible();
    await expect(page.getByRole("main")).not.toContainText("Prekasno promijenjen opis");
  });

  test("the owner rejects an inquiry with a reason the dentist can read", async ({
    page,
    browser,
  }, testInfo) => {
    test.setTimeout(90_000);
    const api = await ownerApi();
    const dentist = await newClinicWithDentist(api, testInfo);
    const { workTypeId } = await ownCatalogue(api, testInfo);
    const inquiry = await newInquiry(dentist.api, workTypeId, { description: "Most 24-26" });

    const owner = await ownerWindow(browser);
    await owner.goto(`/vlasnik/poslovi/${inquiry.id}`);
    await button(owner, "Odbij upit").click();
    const reject = dialogNamed(owner, `Odbij upit ${TEST_PATIENT}`);
    // A rejection without a reason is not accepted.
    await button(reject, "Odbij upit").click();
    await expect(reject.getByText("Ovo polje je obavezno.")).toBeVisible();
    await field(reject, "Razlog odbijanja").fill("Ovu vrstu rada trenutačno ne izrađujemo.");
    await button(reject, "Odbij upit").click();
    await expect(reject).toHaveCount(0);
    await expect(
      owner.getByText("Upit je odbijen. Ordinacija je obaviještena.").first(),
    ).toBeVisible();
    await expect(shown(owner, "Odbijeno")).toBeVisible();
    await expect(shown(owner, "Ovu vrstu rada trenutačno ne izrađujemo.")).toBeVisible();
    // Nothing left to decide.
    for (const name of ["Prihvati upit", "Zatraži podatke", "Odbij upit"]) {
      await expect(button(owner, name)).toHaveCount(0);
    }
    await owner.goto("/vlasnik/poslovi/upiti");
    await expect(rowOf(section(owner, "Nedavno odbijeni upiti"), inquiry.number)).toContainText(
      "Odbijeno",
    );
    await owner.context().close();

    await signInDentist(page, dentist);
    await expect(rowOf(section(page, "Zatvoreno"), inquiry.number)).toContainText(
      "Laboratorij je odbio upit",
    );
    await page.goto("/doktor/obavijesti");
    await page
      .getByRole("link", {
        name: `Laboratorij je odbio upit ${TEST_PATIENT}. Razlog pročitajte u upitu.`,
      })
      .click();
    await expect(heading(page, inquiry.number)).toBeVisible();
    await expect(shown(page, "Laboratorij je odbio upit").first()).toBeVisible();
    await expect(shown(page, "Ovu vrstu rada trenutačno ne izrađujemo.")).toBeVisible();
    await expect(shown(page, "Upit je odbijen.")).toBeVisible();
    await expect(button(page, "Uredi upit")).toHaveCount(0);
    await expect(button(page, "Dodaj STL datoteke")).toHaveCount(0);

    // Around the application: a rejected inquiry takes no corrections and no files.
    const changed = await dentist.api.rpc("update_inquiry", {
      p_job_id: inquiry.id,
      p_work_type_id: workTypeId,
      p_description: "Ipak nešto drugo",
    });
    expect(changed.error?.message).toBe("inquiry_not_open");
    const upload = await dentist.api.rpc("start_file_upload", {
      p_job_id: inquiry.id,
      p_category: "stl",
      p_original_name: "model.stl",
      p_size_bytes: 1000,
    });
    expect(upload.error?.message).toBe("inquiry_not_open");
  });
});

test.describe("accepting an inquiry twice", () => {
  test("from two tabs creates one set of stages", async ({ browser }, testInfo) => {
    test.setTimeout(90_000);
    const api = await ownerApi();
    const dentist = await newClinicWithDentist(api, testInfo);
    const { workTypeId, templateName } = await ownCatalogue(api, testInfo);
    const inquiry = await newInquiry(dentist.api, workTypeId);

    // Two tabs of the same owner, both with the dialog open and filled in.
    const first = await ownerWindow(browser);
    const second = await first.context().newPage();
    const dialogs = [];
    for (const tab of [first, second]) {
      await tab.goto(`/vlasnik/poslovi/${inquiry.id}`);
      await button(tab, "Prihvati upit").click();
      const dialog = dialogNamed(tab, `Prihvati upit ${TEST_PATIENT}`);
      await chooseContaining(choice(dialog, "Predložak izrade"), templateName);
      dialogs.push(dialog);
    }
    const [firstDialog, secondDialog] = dialogs as [(typeof dialogs)[0], (typeof dialogs)[0]];

    await button(firstDialog, "Prihvati i započni posao").click();
    await expect(firstDialog).toHaveCount(0);
    await expect(shown(first, "ZAPOČETO")).toBeVisible();

    // The second tab is told, in the dialog, and the job is not touched.
    await button(secondDialog, "Prihvati i započni posao").click();
    await expect(
      alertWith(secondDialog, "Ovaj je upit već prihvaćen i posao je započet."),
    ).toBeVisible();
    await button(secondDialog, "Odustani").click();
    await expect(shown(second, "ZAPOČETO")).toBeVisible();
    await expect(button(second, "Prihvati upit")).toHaveCount(0);

    const stages = await api
      .from("job_stages")
      .select("name, sequence")
      .eq("job_id", inquiry.id)
      .order("sequence");
    expect(stages.data?.map((stage) => stage.name)).toEqual(STAGES);
    await first.context().close();
  });

  test("with simultaneous requests has exactly one winner", async () => {
    const testInfo = test.info();
    test.skip(testInfo.project.name !== "desktop", NO_SCREEN);

    const api = await ownerApi();
    const dentist = await newClinicWithDentist(api, testInfo);
    const { workTypeId, templateId } = await ownCatalogue(api, testInfo);
    const inquiry = await newInquiry(dentist.api, workTypeId);

    const attempts = await Promise.all(
      Array.from({ length: 6 }, () =>
        api.rpc("accept_inquiry", { p_job_id: inquiry.id, p_template_id: templateId }),
      ),
    );
    const refused = attempts.flatMap((attempt) => (attempt.error ? [attempt.error.message] : []));
    expect(attempts.filter((attempt) => !attempt.error)).toHaveLength(1);
    expect(refused).toEqual(Array.from({ length: 5 }, () => "inquiry_already_accepted"));

    // One set of stages, one entry in the history, one notification to the dentist.
    const stages = await api
      .from("job_stages")
      .select("name, sequence, status")
      .eq("job_id", inquiry.id)
      .order("sequence");
    expect(stages.data).toEqual([
      { name: "Priprema", sequence: 1, status: "available" },
      { name: "Izrada", sequence: 2, status: "pending" },
      { name: "Kontrola", sequence: 3, status: "pending" },
    ]);
    const events = await api
      .from("job_events")
      .select("id")
      .eq("job_id", inquiry.id)
      .eq("type", "inquiry.accepted");
    expect(events.data).toHaveLength(1);
    const told = await dentist.api
      .from("notifications")
      .select("type")
      .eq("job_id", inquiry.id)
      .eq("type", "inquiry_accepted");
    expect(told.data).toHaveLength(1);
  });
});

test.describe("who can see an inquiry", () => {
  test("employees never see inquiries, and neither does another clinic", async () => {
    const testInfo = test.info();
    test.skip(testInfo.project.name !== "desktop", NO_SCREEN);

    const api = await ownerApi();
    const [dentist, stranger, employee, accountant] = await Promise.all([
      newClinicWithDentist(api, testInfo),
      newClinicWithDentist(api, testInfo),
      apiSignIn(DEMO_ACCOUNTS.employee.email, DEMO_PASSWORD),
      apiSignIn(DEMO_ACCOUNTS.accountant.email, DEMO_PASSWORD),
    ]);
    const { workTypeId, templateId } = await ownCatalogue(api, testInfo);
    const patient = uniqueName("Pacijent Probni", testInfo);
    const inquiry = await newInquiry(dentist.api, workTypeId, {
      description: "Krunica 11",
      patientName: patient,
    });
    const asked = await api.rpc("request_inquiry_info", {
      p_job_id: inquiry.id,
      p_message: "Koja je boja zuba?",
    });
    expect(asked.error).toBeNull();

    // The inquiry went in under the clinic of the account: nothing sent can change that.
    const forged = await dentist.api.rpc("submit_inquiry", {
      p_work_type_id: workTypeId,
      p_clinic_id: stranger.clinicId,
    });
    expect(forged.error, "a clinic sent along with an inquiry").not.toBeNull();
    const placed = await api.from("jobs").select("clinic_id, dentist_id").eq("id", inquiry.id);
    expect(placed.data).toEqual([{ clinic_id: dentist.clinicId, dentist_id: dentist.dentistId }]);

    // The owner and the clinic itself do see it (so the checks below are not trivially true).
    for (const [who, reader] of [
      ["owner", api],
      ["the clinic's dentist", dentist.api],
    ] as const) {
      const row = await reader.from("jobs").select("id").eq("id", inquiry.id);
      expect(row.data, `${who}: the inquiry`).toHaveLength(1);
      const messages = await reader
        .from("job_inquiry_messages")
        .select("body")
        .eq("job_id", inquiry.id);
      expect(messages.data, `${who}: the question`).toEqual([{ body: "Koja je boja zuba?" }]);
    }

    // Everything somebody else could try, with nothing coming back. An error (no right to
    // the table) is as good as no rows.
    for (const [who, outsider] of [
      ["employee", employee],
      ["accountant", accountant],
      ["a dentist of another clinic", stranger.api],
    ] as const) {
      const byId = await outsider.from("jobs").select("id, number").eq("id", inquiry.id);
      expect(byId.data ?? [], `${who}: the inquiry by its id`).toEqual([]);
      const byNumber = await outsider.from("jobs").select("id").eq("number", inquiry.number);
      expect(byNumber.data ?? [], `${who}: the inquiry by its number`).toEqual([]);
      const byStatus = await outsider
        .from("jobs")
        .select("id")
        .eq("status", "inquiry")
        .eq("clinic_id", dentist.clinicId);
      expect(byStatus.data ?? [], `${who}: the clinic's inquiries`).toEqual([]);
      const messages = await outsider
        .from("job_inquiry_messages")
        .select("id, body")
        .eq("job_id", inquiry.id);
      expect(messages.data ?? [], `${who}: the question`).toEqual([]);
      const patients = await outsider
        .from("job_patient_data")
        .select("patient_name")
        .eq("job_id", inquiry.id);
      expect(patients.data ?? [], `${who}: the patient`).toEqual([]);
      const events = await outsider.from("job_events").select("id").eq("job_id", inquiry.id);
      expect(events.data ?? [], `${who}: the history`).toEqual([]);
      const history = await outsider.rpc("job_history_for_dentist", { p_job_id: inquiry.id });
      expect(history.data ?? [], `${who}: the dentist's history`).toEqual([]);
      const told = await outsider.from("notifications").select("id").eq("job_id", inquiry.id);
      expect(told.data ?? [], `${who}: notifications about it`).toEqual([]);

      // Nor can they do anything to it.
      const attempts = {
        accept: await outsider.rpc("accept_inquiry", {
          p_job_id: inquiry.id,
          p_template_id: templateId,
        }),
        reject: await outsider.rpc("reject_inquiry", { p_job_id: inquiry.id, p_reason: "Ne" }),
        ask: await outsider.rpc("request_inquiry_info", {
          p_job_id: inquiry.id,
          p_message: "Tko je pacijent?",
        }),
        answer: await outsider.rpc("answer_inquiry_info", {
          p_job_id: inquiry.id,
          p_message: "Odgovor",
        }),
        update: await outsider.rpc("update_inquiry", {
          p_job_id: inquiry.id,
          p_work_type_id: workTypeId,
          p_description: "Promijenjeno izvana",
        }),
        upload: await outsider.rpc("start_file_upload", {
          p_job_id: inquiry.id,
          p_category: "photo",
          p_original_name: "slika.png",
          p_size_bytes: 100,
        }),
      };
      for (const [what, attempt] of Object.entries(attempts)) {
        expect(attempt.error, `${who}: ${what}`).not.toBeNull();
      }
    }

    // Only a dentist sends an inquiry: not the owner, not an employee.
    for (const [who, other] of [
      ["owner", api],
      ["employee", employee],
    ] as const) {
      const sent = await other.rpc("submit_inquiry", { p_work_type_id: workTypeId });
      expect(sent.error, `${who}: sending an inquiry`).not.toBeNull();
    }

    // Nothing was changed by any of it.
    const after = await api
      .from("jobs")
      .select("status, needs_info, description")
      .eq("id", inquiry.id)
      .single();
    expect(after.data).toEqual({ status: "inquiry", needs_info: true, description: "Krunica 11" });

    // Once accepted it is a job like any other: an employee sees the job, and still neither
    // the patient nor what the laboratory and the clinic said to each other.
    const accepted = await api.rpc("accept_inquiry", {
      p_job_id: inquiry.id,
      p_template_id: templateId,
    });
    expect(accepted.error).toBeNull();
    const job = await employee.from("jobs").select("number, status").eq("id", inquiry.id);
    expect(job.data).toEqual([{ number: inquiry.number, status: "started" }]);
    const talk = await employee.from("job_inquiry_messages").select("id").eq("job_id", inquiry.id);
    expect(talk.data ?? []).toEqual([]);
    const patientRow = await employee
      .from("job_patient_data")
      .select("patient_name")
      .eq("job_id", inquiry.id);
    expect(patientRow.data ?? []).toEqual([]);
    const seen = await employee.from("job_events").select("type, details").eq("job_id", inquiry.id);
    expect(JSON.stringify(seen.data ?? [])).not.toContain(patient);
    expect(JSON.stringify(seen.data ?? [])).not.toContain("boja zuba");
  });
});
