import { expect, test } from "@playwright/test";
import { DEMO_ACCOUNTS } from "./support/env";
import { newClinicJob, newClinicWithDentist, newEmployee, ownerApi } from "./support/jobs";
import {
  button,
  choose,
  download,
  field,
  freshWindow,
  heading,
  invented,
  navLink,
  NO_SCREEN,
  ownerWindow,
  rowOf,
  shown,
  signInDentist,
  signInEmployee,
  statusWith,
} from "./support/screen";

// Phase 7, the two conversations of a job (SRS 10), and the phase's "Done when" item:
//
//   - a dentist cannot read internal comments, nor an employee external ones, through
//     the API
//
// with what BUILD_PHASES asks to watch out for: sending an internal note to the dentist is
// the worst likely mistake here, so the owner has two boxes with two buttons that name
// their audience ("Pošalji doktoru", "Pošalji zaposlenicima"), never one box with a
// switch; and the text of a notification says nothing of what was written.
//
// Every test makes its own clinic, dentist, employee and job. The patient is invented.

const PATIENT = "Pacijent Probni Skriveni";
const TO_DENTIST = "Poruka za doktora: proba je u četvrtak.";
const TO_STAFF = "Napomena za tim: paziti na boju A2.";
const FROM_DENTIST = "Odgovor ordinacije: četvrtak odgovara.";
const FROM_STAFF = "Odgovor zaposlenika: koristim cirkon.";

test.describe("the two conversations of a job", () => {
  test("the owner writes to the doctor and to the employees from two different boxes, and neither side reads the other", async ({
    page,
    browser,
  }, testInfo) => {
    test.setTimeout(300_000);
    const owner = await ownerApi();
    const [dentist, ana] = await Promise.all([
      newClinicWithDentist(owner, testInfo),
      newEmployee(owner, testInfo, "Ana"),
    ]);
    const job = await newClinicJob(owner, testInfo, dentist, { patientName: PATIENT });
    const [first] = job.stageIds as [string, string, string];
    expect((await ana.api.rpc("take_stage", { p_stage_id: first })).error).toBeNull();

    // The owner's card has two conversations that say who reads them, and two buttons
    // that name their audience. There is no switch between them.
    const ownerPage = await ownerWindow(browser);
    await ownerPage.goto(`/vlasnik/poslovi/${job.id}`);
    await expect(ownerPage.getByRole("heading", { name: "Poruke s ordinacijom" })).toBeVisible();
    await expect(shown(ownerPage, "Vidi doktor")).toBeVisible();
    await expect(
      shown(
        ownerPage,
        `Sve što ovdje napišete vide doktori ordinacije ${dentist.clinicName}. Zaposlenici laboratorija ovo ne vide.`,
      ),
    ).toBeVisible();
    await expect(ownerPage.getByRole("heading", { name: "Interne napomene" })).toBeVisible();
    await expect(shown(ownerPage, "Samo laboratorij")).toBeVisible();
    await expect(
      shown(
        ownerPage,
        "Ovo vide samo vlasnik i zaposlenici laboratorija. Doktor i ordinacija ovo ne vide.",
      ),
    ).toBeVisible();
    await expect(button(ownerPage, "Pošalji doktoru")).toHaveCount(1);
    await expect(button(ownerPage, "Pošalji zaposlenicima")).toHaveCount(1);
    await expect(ownerPage.getByRole("main").getByRole("switch")).toHaveCount(0);
    await expect(ownerPage.getByRole("main").getByRole("radio")).toHaveCount(0);

    // An empty message is not sent.
    await button(ownerPage, "Pošalji doktoru").click();
    await expect(shown(ownerPage, "Upišite poruku.")).toBeVisible();

    await field(ownerPage, "Poruka doktoru").fill(TO_DENTIST);
    await button(ownerPage, "Pošalji doktoru").click();
    await expect(statusWith(ownerPage, "Poruka je poslana doktoru.")).toBeVisible();
    await expect(field(ownerPage, "Poruka doktoru")).toHaveValue("");
    await field(ownerPage, "Napomena zaposlenicima").fill(TO_STAFF);
    await button(ownerPage, "Pošalji zaposlenicima").click();
    await expect(statusWith(ownerPage, "Napomena je poslana zaposlenicima.")).toBeVisible();
    await expect(field(ownerPage, "Napomena zaposlenicima")).toHaveValue("");

    const external = ownerPage.getByRole("list", { name: "Poruke s ordinacijom" });
    const internal = ownerPage.getByRole("list", { name: "Interne napomene" });
    await expect(external).toContainText(TO_DENTIST);
    await expect(external).not.toContainText(TO_STAFF);
    await expect(internal).toContainText(TO_STAFF);
    await expect(internal).not.toContainText(TO_DENTIST);

    // Each message is in its own table, and nowhere else.
    const inExternal = await owner.from("external_comments").select("body").eq("job_id", job.id);
    expect(inExternal.data).toEqual([{ body: TO_DENTIST }]);
    const inInternal = await owner.from("internal_comments").select("body").eq("job_id", job.id);
    expect(inInternal.data).toEqual([{ body: TO_STAFF }]);

    // The dentist: "Poruke" lists the conversation with its unread mark. The notification
    // says that a message arrived, never what it says.
    await signInDentist(page, dentist);
    await page.getByRole("link", { name: /Otvori obavijesti/ }).click();
    await expect(
      page.getByRole("link", { name: `Laboratorij vam je poslao poruku o poslu ${PATIENT}.` }),
    ).toBeVisible();
    await expect(page.getByRole("main")).not.toContainText(TO_DENTIST);
    await navLink(page, "Poruke").click();
    await expect(heading(page, "Poruke")).toBeVisible();
    const conversation = rowOf(page, job.number);
    await expect(conversation).toContainText("1 nepročitana poruka");
    await expect(conversation).toContainText(`Laboratorij: ${TO_DENTIST}`);
    await conversation.click();
    await expect(page).toHaveURL(new RegExp(`/doktor/poslovi/${job.id}#poruke$`));
    const thread = page.getByRole("list", { name: "Poruke s laboratorijem" });
    await expect(thread).toContainText(TO_DENTIST);
    // The laboratory has no names for a dentist (D5).
    await expect(thread.getByRole("listitem").first()).toContainText("Laboratorij");
    await expect(page.getByRole("main")).not.toContainText(DEMO_ACCOUNTS.owner.fullName);
    // Nothing of the internal conversation is on the dentist's page.
    await expect(page.getByRole("main")).not.toContainText(TO_STAFF);
    await expect(page.getByRole("heading", { name: "Interne napomene" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Interne datoteke" })).toHaveCount(0);

    // Having it on screen marks it as read, before anything is answered.
    await expect
      .poll(async () => {
        const list = await dentist.api.rpc("external_conversations");
        return list.data?.map((row: { unread_count: number }) => Number(row.unread_count));
      })
      .toEqual([0]);

    await field(page, "Poruka laboratoriju").fill(FROM_DENTIST);
    await button(page, "Pošalji laboratoriju").click();
    await expect(statusWith(page, "Poruka je poslana laboratoriju.")).toBeVisible();
    await expect(thread).toContainText(FROM_DENTIST);
    // Opening the conversation marked it as read.
    await navLink(page, "Poruke").click();
    await expect(rowOf(page, job.number)).toContainText(`Ordinacija: ${FROM_DENTIST}`);
    await expect(rowOf(page, job.number)).not.toContainText("nepročitan");

    // Through the API the dentist gets nothing of the internal side, whatever is asked.
    for (const table of ["internal_comments", "internal_files", "correction_instructions"]) {
      const rows = await dentist.api.from(table).select("*");
      expect(rows.data ?? [], table).toEqual([]);
    }
    const asDentist = await dentist.api.rpc("send_internal_comment", {
      p_job_id: job.id,
      p_body: "Pokušaj doktora.",
    });
    expect(asDentist.error?.message).toBe("not_allowed");
    const markAsDentist = await dentist.api.rpc("mark_internal_comments_read", {
      p_job_id: job.id,
    });
    // The internal side of a job does not exist for a dentist.
    expect(markAsDentist.error?.message).toBe("job_not_found");

    // The employee: the internal notes, and nothing of what was said with the clinic.
    const anaPage = await freshWindow(browser);
    await signInEmployee(anaPage, ana);
    await anaPage.getByRole("link", { name: /Otvori obavijesti/ }).click();
    await expect(anaPage.getByRole("main")).not.toContainText(TO_STAFF);
    await anaPage
      .getByRole("link", {
        name: `${DEMO_ACCOUNTS.owner.fullName} je napisao/la internu napomenu na poslu ${PATIENT}.`,
      })
      .click();
    await expect(heading(anaPage, job.number)).toBeVisible();
    const notes = anaPage.getByRole("list", { name: "Interne napomene" });
    await expect(notes).toContainText(TO_STAFF);
    await expect(notes).toContainText(DEMO_ACCOUNTS.owner.fullName);
    await expect(anaPage.getByRole("main")).not.toContainText(TO_DENTIST);
    await expect(anaPage.getByRole("main")).not.toContainText(FROM_DENTIST);
    // The patient's name is what the job is called, also for an employee.
    await expect(heading(anaPage, PATIENT)).toBeVisible();
    await expect(anaPage.getByRole("heading", { name: /Poruke s/ })).toHaveCount(0);
    // An employee's screen shows the day of a note, never its time of day (SRS 7.3).
    await expect(notes).not.toContainText(/\d{1,2}:\d{2}/);

    await field(anaPage, "Napomena za laboratorij").fill(FROM_STAFF);
    await button(anaPage, "Pošalji napomenu").click();
    await expect(statusWith(anaPage, "Napomena je poslana.")).toBeVisible();
    await expect(notes).toContainText(FROM_STAFF);

    // Through the API the employee gets nothing of the external side.
    for (const table of ["external_comments", "correction_requests", "prototype_reviews"]) {
      const rows = await ana.api.from(table).select("*");
      expect(rows.data ?? [], table).toEqual([]);
    }
    const asEmployee = await ana.api.rpc("send_external_comment", {
      p_job_id: job.id,
      p_body: "Pokušaj zaposlenika.",
    });
    expect(asEmployee.error?.message).toBe("not_allowed");
    expect((await ana.api.rpc("external_conversations")).data ?? []).toEqual([]);

    // The owner sees both answers, each in its own conversation, with who wrote it.
    await ownerPage.reload();
    await expect(external).toContainText(FROM_DENTIST);
    await expect(external).toContainText(dentist.dentistName);
    await expect(external).not.toContainText(FROM_STAFF);
    await expect(internal).toContainText(FROM_STAFF);
    await expect(internal).toContainText(ana.name);
    await expect(internal).not.toContainText(FROM_DENTIST);

    // An internal file: the owner adds it, the employee downloads it, the dentist cannot
    // even learn that it exists.
    const sketch = invented("skica-interna.pdf", 3_000, "application/pdf");
    await choose(ownerPage, button(ownerPage, "Dodaj internu datoteku"), [sketch]);
    await expect(button(ownerPage, `Preuzmi ${sketch.name}`)).toBeVisible({ timeout: 30_000 });
    await ownerPage.context().close();

    await anaPage.reload();
    const saved = await download(anaPage, button(anaPage, `Preuzmi ${sketch.name}`));
    expect(saved.name).toBe(sketch.name);
    expect(saved.bytes.equals(sketch.buffer)).toBe(true);
    await anaPage.context().close();

    const stored = await owner
      .from("internal_files")
      .select("bucket, storage_path")
      .eq("job_id", job.id)
      .single();
    expect(stored.data?.bucket).toBe("internal-files");
    const path = stored.data?.storage_path as string;
    const link = await dentist.api.storage.from("internal-files").createSignedUrl(path, 60);
    expect(link.data).toBeNull();
    const direct = await dentist.api.storage.from("internal-files").download(path);
    expect(direct.data).toBeNull();
    await page.reload();
    await expect(page.getByRole("main")).not.toContainText(sketch.name);
  });

  test("messages are refused for another clinic and without a text, and nobody writes into the tables", async ({}, testInfo) => {
    test.skip(testInfo.project.name === "mobile", NO_SCREEN);
    const owner = await ownerApi();
    const [dentist, stranger] = await Promise.all([
      newClinicWithDentist(owner, testInfo),
      newClinicWithDentist(owner, testInfo),
    ]);
    const job = await newClinicJob(owner, testInfo, dentist);

    const sent = await owner.rpc("send_external_comment", {
      p_job_id: job.id,
      p_body: "Za ordinaciju.",
    });
    expect(sent.error).toBeNull();

    // Another clinic's dentist: the job does not exist for them.
    expect((await stranger.api.from("external_comments").select("id")).data).toEqual([]);
    const foreign = await stranger.api.rpc("send_external_comment", {
      p_job_id: job.id,
      p_body: "Tuđi posao.",
    });
    expect(foreign.error?.message).toBe("job_not_found");
    const foreignCorrection = await stranger.api.rpc("request_correction", {
      p_job_id: job.id,
      p_description: "Tuđi posao.",
      p_request_key: crypto.randomUUID(),
    });
    expect(foreignCorrection.error?.message).toBe("job_not_found");

    // Nothing is sent without a text, and nobody writes straight into the tables.
    const empty = await dentist.api.rpc("send_external_comment", {
      p_job_id: job.id,
      p_body: "  ",
    });
    expect(empty.error?.message).toBe("message_required");
    const direct = await dentist.api
      .from("external_comments")
      .insert({ job_id: job.id, clinic_id: dentist.clinicId, body: "Mimo funkcije." });
    expect(direct.error).not.toBeNull();
    const directInternal = await owner
      .from("internal_comments")
      .insert({ job_id: job.id, body: "Mimo funkcije." });
    expect(directInternal.error).not.toBeNull();

    // A notification never carries the text of a message.
    const notes = await dentist.api
      .from("notifications")
      .select("type, payload")
      .eq("job_id", job.id);
    expect(notes.data).toEqual([{ type: "laboratory_comment", payload: { number: job.number } }]);
  });
});
