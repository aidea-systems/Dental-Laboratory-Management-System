import { expect, test } from "@playwright/test";
import { totpCode } from "../../scripts/lite/totp.mjs";
import {
  apiClient,
  apiSignIn,
  authFile,
  DEMO_ACCOUNTS,
  DEMO_PASSWORD,
  latestRecoveryLink,
  OWNER_SECOND_STEP,
  ownerCode,
  secretFor,
  signIn,
  typeOwnerCode,
  wrongOwnerCode,
} from "./support/env";
import { newClinicJob, newClinicWithDentist, ownerApi } from "./support/jobs";
import { alertWith, freshWindow, statusWith } from "./support/screen";

// Phase 10: the owner signs in in two steps.
//
// "Done when: the owner cannot reach any data without the second factor." The first
// sign-in of an owner (the set-up of a device on screen) and the recovery of an owner who
// lost every device are in `auth.setup.ts`: the demo owner goes through both before any
// other test runs. Here: what a session with the password alone reaches (nothing), a
// wrong code, a second device, and a password reset.
//
// There is one owner, shared by all tests. These tests sign in beside the shared session
// and never end it; the one that adds a device takes it away again, and runs on the
// desktop project only so that the list of devices is what it expects.

const owner = DEMO_ACCOUNTS.owner;

// These tests need the second step switched on (lib/auth/second-step-switch.ts).
test.skip(!OWNER_SECOND_STEP, "the owner's second step is switched off");

test.describe("with the password alone", () => {
  test("no page of the owner opens, and a wrong code is refused", async ({ page }) => {
    await signIn(page, owner.email, DEMO_PASSWORD);
    await expect(page).toHaveURL(/\/dva-koraka$/);
    await expect(page.getByText("Otvorite aplikaciju za kodove na mobitelu")).toBeVisible();

    // Every address of the owner leads back here. So does the start page.
    for (const address of [
      "/vlasnik",
      "/vlasnik/poslovi",
      "/vlasnik/korisnici",
      "/vlasnik/racuni",
      "/vlasnik/profil",
      "/vlasnik/profil/dva-koraka",
      "/",
    ]) {
      await page.goto(address);
      await expect(page, address).toHaveURL(/\/dva-koraka$/);
    }
    // No other role's area either.
    await page.goto("/zaposlenik");
    await expect(page).toHaveURL(/\/dva-koraka$/);
    await expect(page.getByRole("navigation", { name: "Glavni izbornik" })).toHaveCount(0);

    // Something that is not a code at all is caught before anything is asked.
    await page.getByLabel("Kod iz aplikacije").fill("12");
    await page.getByRole("button", { name: "Potvrdi", exact: true }).click();
    await expect(page.getByText("Upišite šest znamenki iz aplikacije.")).toBeVisible();

    await page.getByLabel("Kod iz aplikacije").fill(wrongOwnerCode());
    await page.getByRole("button", { name: "Potvrdi", exact: true }).click();
    await expect(alertWith(page, "Kod nije ispravan ili je istekao")).toBeVisible();
    await page.goto("/vlasnik");
    await expect(page).toHaveURL(/\/dva-koraka$/);

    // A code copied with a space in the middle is the same code.
    const code = ownerCode();
    await page.getByLabel("Kod iz aplikacije").fill(`${code.slice(0, 3)} ${code.slice(3)}`);
    await page.getByRole("button", { name: "Potvrdi", exact: true }).click();
    await expect(page).toHaveURL(/\/vlasnik$/);
    await expect(page.getByRole("navigation", { name: "Glavni izbornik" }).first()).toBeVisible();

    // Passed: the page of the second step has nothing more to ask.
    await page.goto("/dva-koraka");
    await expect(page).toHaveURL(/\/vlasnik$/);
  });

  test("a script reads nothing of the laboratory and cannot let itself in", async () => {
    // What somebody who has learnt the owner's password can do from outside the
    // application: sign in, and then ask the database and Auth directly.
    const intruder = apiClient();
    const signedIn = await intruder.auth.signInWithPassword({
      email: owner.email,
      password: DEMO_PASSWORD,
    });
    expect(signedIn.error).toBeNull();
    const level = await intruder.auth.mfa.getAuthenticatorAssuranceLevel();
    expect(level.data?.currentLevel).toBe("aal1");
    expect(level.data?.nextLevel).toBe("aal2");

    // The real owner, for comparison: the same questions have answers.
    const real = await apiSignIn(owner.email, DEMO_PASSWORD);
    for (const table of [
      "jobs",
      "clinics",
      "dentists",
      "job_patient_data",
      "materials",
      "lot_costs",
      "invoices",
      "audit_log",
      "invitations",
      "notifications",
    ]) {
      const hidden = await intruder.from(table).select("*").limit(5);
      expect(hidden.data ?? [], `${table} with the password alone`).toEqual([]);
    }
    const realClinics = await real.from("clinics").select("id").limit(1);
    expect(realClinics.data?.length).toBe(1);

    // Their own account row, and nobody else's.
    const profiles = await intruder.from("profiles").select("email, role");
    expect(profiles.data).toEqual([{ email: owner.email, role: "owner" }]);
    const realProfiles = await real.from("profiles").select("id");
    expect(realProfiles.data?.length).toBeGreaterThan(1);

    // The functions of the owner refuse, as they refuse an account with no role.
    for (const [name, args] of [
      ["owner_jobs", {}],
      ["owner_dashboard", {}],
    ] as const) {
      const refused = await intruder.rpc(name, args);
      expect(refused.error?.code, name).toBe("42501");
    }
    expect((await real.rpc("owner_dashboard", {})).error).toBeNull();
    // A list that answers "none" to whoever may not read it.
    expect((await intruder.rpc("invoice_clinics")).data ?? []).toEqual([]);

    // And the session cannot make itself a full one: a device of their own is refused
    // while the owner has one, and so is a new password.
    const ownDevice = await intruder.auth.mfa.enroll({
      factorType: "totp",
      friendlyName: "Tuđi mobitel",
    });
    expect(ownDevice.error?.code).toBe("insufficient_aal");
    const samePassword = await intruder.auth.updateUser({ password: DEMO_PASSWORD });
    expect(samePassword.error?.code).toBe("insufficient_aal");

    const factors = await intruder.auth.mfa.listFactors();
    const first = factors.data?.totp[0];
    expect(first).toBeTruthy();
    const removed = await intruder.auth.mfa.unenroll({ factorId: first!.id });
    expect(removed.error?.code).toBe("insufficient_aal");
    const guessed = await intruder.auth.mfa.challengeAndVerify({
      factorId: first!.id,
      code: wrongOwnerCode(),
    });
    expect(guessed.error?.code).toBe("mfa_verification_failed");
    expect((await intruder.from("clinics").select("id").limit(1)).data).toEqual([]);
  });

  test("a password reset is one step too: the code comes before the new password", async ({
    page,
  }) => {
    await page.goto("/zaboravljena-lozinka");
    await page.getByLabel("E-pošta").fill(owner.email);
    await page.getByRole("button", { name: "Pošalji poveznicu" }).click();
    await expect(page.getByText("Ako račun s tom e-poštom postoji")).toBeVisible();

    await page.goto(await latestRecoveryLink(owner.email));
    await page.getByRole("button", { name: "Nastavi" }).click();
    // Whoever reads the owner's mailbox gets this far, and no further.
    await expect(page).toHaveURL(/\/dva-koraka\?next=%2Fnova-lozinka$/);
    await page.goto("/vlasnik");
    await expect(page).toHaveURL(/\/dva-koraka$/);

    await page.goto("/dva-koraka?next=%2Fnova-lozinka");
    await typeOwnerCode(page);
    await expect(page).toHaveURL(/\/nova-lozinka$/);
    // The shared demo owner keeps its password: the form is reached, and left alone.
    await expect(page.getByLabel("Nova lozinka")).toBeVisible();
  });
});

test.describe("the owner's devices", () => {
  test.use({ storageState: authFile("owner") });

  test("a second device is added, gives codes that work, and is removed", async ({
    page,
    browser,
    baseURL,
  }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "one test at a time changes the devices");

    await page.goto("/vlasnik/profil");
    await page.getByRole("link", { name: "Uređaji za prijavu" }).click();
    await expect(page).toHaveURL(/\/vlasnik\/profil\/dva-koraka$/);

    const devices = page.getByRole("list", { name: "Uređaji" });
    await expect(devices.getByRole("listitem")).toHaveCount(1);
    // The only device cannot be removed, and the page says why a second one is wise.
    await expect(devices.getByRole("button", { name: /^Ukloni/ })).toBeDisabled();
    await expect(page.getByText("Imate samo jedan uređaj.")).toBeVisible();

    await page.getByRole("button", { name: "Dodaj drugi uređaj" }).click();
    await page.getByLabel("Naziv uređaja").fill("Rezervni mobitel");
    await page.getByRole("button", { name: "Započni postavljanje" }).click();
    const secret = (await page.getByTestId("second-step-secret").innerText()).trim();

    // Not added until a code from it is confirmed; a wrong one adds nothing.
    await page.getByLabel("Kod iz aplikacije").fill("000 000");
    await page.getByRole("button", { name: "Potvrdi i uključi" }).click();
    if (totpCode(secret) !== "000000") {
      await expect(alertWith(page, "Kod nije ispravan ili je istekao")).toBeVisible();
    }
    await page.getByLabel("Kod iz aplikacije").fill(totpCode(secret));
    await page.getByRole("button", { name: "Potvrdi i uključi" }).click();
    await expect(statusWith(page, "Uređaj je dodan.")).toBeVisible();
    await expect(devices.getByRole("listitem")).toHaveCount(2);
    const spare = devices.getByRole("listitem").filter({ hasText: "Rezervni mobitel" });
    await expect(spare).toHaveCount(1);
    await expect(page.getByText("Imate samo jedan uređaj.")).toHaveCount(0);

    // A sign-in beside this one, with a code of the NEW device.
    const other = await browser.newContext({ baseURL, storageState: undefined });
    const second = await other.newPage();
    await signIn(second, owner.email, DEMO_PASSWORD);
    await expect(second).toHaveURL(/\/dva-koraka$/);
    await second.getByLabel("Kod iz aplikacije").fill(totpCode(secret));
    await second.getByRole("button", { name: "Potvrdi", exact: true }).click();
    await expect(second).toHaveURL(/\/vlasnik$/);
    await other.close();

    // Taken away again: asked first, then gone, and its codes open nothing.
    await devices.getByRole("button", { name: "Ukloni Rezervni mobitel" }).click();
    const question = page.getByRole("dialog", { name: "Ukloniti uređaj „Rezervni mobitel“?" });
    await question.getByRole("button", { name: "Ukloni", exact: true }).click();
    await expect(statusWith(page, "Uređaj je uklonjen.")).toBeVisible();
    await expect(devices.getByRole("listitem")).toHaveCount(1);
    await expect(spare).toHaveCount(0);

    const stale = apiClient();
    await stale.auth.signInWithPassword({ email: owner.email, password: DEMO_PASSWORD });
    const left = await stale.auth.mfa.listFactors();
    expect(left.data?.totp.length).toBe(1);
    const refused = await stale.auth.mfa.challengeAndVerify({
      factorId: left.data!.totp[0]!.id,
      code: totpCode(secret),
    });
    // (One chance in a million that the two devices show the same six digits.)
    if (totpCode(secret) !== ownerCode()) {
      expect(refused.error?.code).toBe("mfa_verification_failed");
    }
  });
});

// The people of a clinic sign in in two steps as well (the owner, 2027-01-01: "clinic
// people should also have authenticator"). A doctor's first sign-in, which sets the
// device up, is in `auth.setup.ts` (the demo's doctor) and in `admin.spec.ts` (a doctor
// who accepts an invitation). Here: what the password alone reaches, and the devices.
test.describe("a clinic's person", () => {
  test("reaches nothing with the password alone, on screen or with a script", async ({
    browser,
  }, testInfo) => {
    const owner = await ownerApi();
    const clinic = await newClinicWithDentist(owner, testInfo);
    const job = await newClinicJob(owner, testInfo, clinic);

    // A script that knows the doctor's password, and nothing of the doctor's phone.
    const intruder = apiClient();
    const signedIn = await intruder.auth.signInWithPassword({
      email: clinic.email,
      password: clinic.password,
    });
    expect(signedIn.error).toBeNull();
    const level = await intruder.auth.mfa.getAuthenticatorAssuranceLevel();
    expect(level.data?.currentLevel).toBe("aal1");
    expect(level.data?.nextLevel).toBe("aal2");
    for (const table of [
      "jobs",
      "clinics",
      "dentists",
      "job_patient_data",
      "job_files",
      "external_comments",
      "notifications",
      "laboratories",
    ]) {
      const hidden = await intruder.from(table).select("*").limit(5);
      expect(hidden.data ?? [], `${table} with the password alone`).toEqual([]);
    }
    expect((await intruder.rpc("clinic_invoices")).error, "clinic_invoices").not.toBeNull();
    expect((await intruder.rpc("clinic_debt")).error, "clinic_debt").not.toBeNull();
    expect((await intruder.rpc("my_connection_code")).error, "my_connection_code").not.toBeNull();
    const sent = await intruder.rpc("send_external_comment", {
      p_job_id: job.id,
      p_body: "Poruka bez drugog koraka.",
    });
    expect(sent.error, "send_external_comment").not.toBeNull();
    // Its own account row is all it reads.
    const own = await intruder.from("profiles").select("id");
    expect(own.data?.length).toBe(1);
    // The doctor, past the second step, reads the job.
    expect((await clinic.api.from("jobs").select("id").eq("id", job.id)).data).toEqual([
      { id: job.id },
    ]);

    // On screen: the password leads to the code, and no page of the doctor opens.
    const page = await freshWindow(browser);
    await signIn(page, clinic.email, clinic.password);
    await expect(page).toHaveURL(/\/dva-koraka$/);
    for (const address of ["/doktor", `/doktor/poslovi/${job.id}`, "/doktor/racuni"]) {
      await page.goto(address);
      await expect(page).toHaveURL(/\/dva-koraka/);
    }
    await page.getByLabel("Kod iz aplikacije").fill(totpCode(secretFor(clinic.email)));
    await page.getByRole("button", { name: "Potvrdi", exact: true }).click();
    await expect(page).toHaveURL(/\/doktor$/);

    // The doctor's devices: the one from the first sign-in, and the warning about one.
    await page.goto("/doktor/profil");
    await page.getByRole("link", { name: "Uređaji za prijavu" }).click();
    await expect(page).toHaveURL(/\/doktor\/profil\/dva-koraka$/);
    const devices = page.getByRole("list", { name: "Uređaji" });
    await expect(devices.getByRole("listitem")).toHaveCount(1);
    await expect(page.getByText(/^Imate samo jedan uređaj\./)).toBeVisible();
    await page.context().close();
  });
});
