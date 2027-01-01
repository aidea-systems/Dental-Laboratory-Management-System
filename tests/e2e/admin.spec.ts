import { expect, test, type Page } from "@playwright/test";
import { totpCode } from "../../scripts/lite/totp.mjs";
import {
  ADMIN_AUTH_FILE,
  ADMIN_HOME,
  apiSignIn,
  authFile,
  DEMO_ACCOUNTS,
  DEMO_ADMIN,
  DEMO_CLINIC,
  DEMO_LABORATORY,
  DEMO_PASSWORD,
  DEMO_SECOND_LABORATORY,
  OWNER_SECOND_STEP,
  passSecondStepOnScreen,
  signIn,
  supabaseUrl,
  typeAdminCode,
  uniqueEmail,
  uniqueName,
} from "./support/env";

// The system administrator (the owner, 2026-12-31): the account that opens accounts and
// manages all of them, and reads nothing of a laboratory's work.
//
// There is one invented administrator, shared by all tests. These tests never sign it out
// and never change it; what they make (an owner, a clinic, a laboratory, invitations)
// is their own.

const PASSWORD = "Probna-lozinka-1";

/**
 * The invitation the application e-mailed to an address: the link in its text. The local
 * stack stands in for the e-mail service and keeps what it is handed.
 */
async function emailedLink(address: string): Promise<string> {
  const response = await fetch(`${supabaseUrl}/__lite/sent-emails`);
  expect(response.status, "the local stack's list of e-mails").toBe(200);
  const mails = (await response.json()) as { to: string[]; subject: string; text: string }[];
  const mail = mails.filter((one) => one.to.includes(address)).at(-1);
  expect(mail, `an invitation e-mailed to ${address}`).toBeDefined();
  expect(mail?.subject).toBe("Pozivnica u aplikaciju za dentalne laboratorije i ordinacije");
  const link = /https?:\/\/\S+\/pozivnica\/[A-Za-z0-9_-]{43}/.exec(mail?.text ?? "")?.[0];
  expect(link, "the link in the message").toBeDefined();
  return link as string;
}
const mainNav = (page: Page) => page.getByRole("navigation", { name: "Glavni izbornik" });

test.describe("the administrator's own area", () => {
  test.use({ storageState: ADMIN_AUTH_FILE });

  test("lands on the accounts and has four pages, none of them a laboratory's work", async ({
    page,
  }, testInfo) => {
    // The website sends a signed-in administrator on, as it does everybody.
    await page.goto("/");
    await expect(page).toHaveURL(new RegExp(`${ADMIN_HOME}$`));
    await expect(page.getByRole("heading", { level: 1, name: "Korisnici" })).toBeVisible();
    await expect(
      page.getByText("Poslove, datoteke i financije laboratorija ne vidite."),
    ).toBeVisible();

    const links = mainNav(page).filter({ visible: true }).getByRole("link");
    await expect(links).toHaveText(["Korisnici", "Laboratoriji", "Ordinacije", "Profil"]);
    // The bell: the administrator is told when an invitation of its is accepted.
    await expect(page.getByRole("link", { name: /obavijesti/i })).toHaveAttribute(
      "href",
      "/admin/obavijesti",
    );
    if (testInfo.project.name !== "mobile") {
      await expect(page.getByText("Administrator sustava").first()).toBeVisible();
    }

    // Every account is listed, the owner's included, and the administrator is "Vi".
    const accounts = page.getByRole("listitem");
    await expect(accounts.filter({ hasText: DEMO_ACCOUNTS.owner.email }).first()).toContainText(
      "Vlasnik",
    );
    await expect(accounts.filter({ hasText: DEMO_ADMIN.email }).first()).toContainText("Vi");

    // The pages of the other roles lead back here.
    for (const address of [
      "/vlasnik",
      "/vlasnik/poslovi",
      "/vlasnik/financije",
      "/zaposlenik",
      "/doktor",
      "/racunovodstvo",
    ]) {
      await page.goto(address);
      await expect(page, address).toHaveURL(new RegExp(`${ADMIN_HOME}$`));
    }
  });

  test("opens a clinic together with its first doctor, who gets the invitation by e-mail and gets in; then invites a second doctor", async ({
    page,
    browser,
  }, testInfo) => {
    const clinicName = uniqueName("Ordinacija Admin", testInfo);
    const firstEmail = uniqueEmail("admin.prvi.doktor", testInfo);
    const firstName = uniqueName("Doktor Prvi", testInfo);
    const email = uniqueEmail("admin.doktor", testInfo);

    await page.goto("/admin/ordinacije");
    await expect(page.getByRole("heading", { level: 1, name: "Ordinacije" })).toBeVisible();
    await page.getByRole("button", { name: "Nova ordinacija" }).click();
    const clinicDialog = page.getByRole("dialog", {
      name: "Nova ordinacija ili partnerski laboratorij",
    });
    // Nothing is made without the person who signs in first.
    await clinicDialog.getByLabel("Naziv ordinacije").fill(clinicName);
    await clinicDialog.getByRole("button", { name: "Otvori ordinaciju" }).click();
    await expect(clinicDialog.getByText("Ovo polje je obavezno.").first()).toBeVisible();
    await clinicDialog.getByLabel("Ime i prezime doktora").fill(firstName);
    await clinicDialog.getByLabel("E-pošta doktora").fill(firstEmail);
    await clinicDialog.getByRole("button", { name: "Otvori ordinaciju" }).click();

    // The invitation went to the doctor's address, and its link is shown once as well.
    const firstLink = page.getByRole("dialog", { name: "Pozivnica je spremna" });
    await expect(firstLink).toContainText(`Pozivnica je poslana na ${firstEmail}.`);
    const shown = await firstLink.getByLabel("Poveznica").inputValue();
    expect(shown).toMatch(/\/pozivnica\/[A-Za-z0-9_-]{43}$/);
    await expect(firstLink.getByRole("link", { name: "Pošalji e-poštom" })).toHaveCount(0);
    await firstLink.getByRole("button", { name: "Gotovo" }).click();
    expect(await emailedLink(firstEmail)).toBe(shown);

    const clinics = page.getByRole("list", { name: "Popis ordinacija" });
    const clinic = clinics.getByRole("listitem").filter({ hasText: clinicName });
    // The doctor is written down when the invitation is accepted.
    await expect(clinic).toContainText("0 doktora");
    // The administrator belongs to no laboratory, so with several laboratories a clinic
    // it adds works with none yet, and the page says so. A clinic an owner added works
    // with that owner's laboratory.
    await expect(clinic).toContainText("Bez laboratorija");
    await expect(
      page.getByText("Ordinacija bez laboratorija još ne može slati upite."),
    ).toBeVisible();
    await expect(
      clinics.getByRole("listitem").filter({ hasText: DEMO_CLINIC }).first(),
    ).toContainText(`Radi s: ${DEMO_LABORATORY}`);
    // The list is for reading: a clinic's details are the laboratory's to change.
    await expect(clinic.getByRole("link")).toHaveCount(0);
    await expect(clinic.getByRole("button")).toHaveCount(0);

    await page.goto("/admin");
    await page.getByRole("button", { name: "Pozovi korisnika" }).click();
    const form = page.getByRole("dialog", { name: "Pozovi korisnika" });
    await form.getByLabel("Uloga").selectOption({ label: "Doktor" });
    await form.getByLabel("Ordinacija", { exact: true }).selectOption({ label: clinicName });
    await form.getByLabel("Ime i prezime").fill("Doktor Pozvan Od Administratora");
    await form.getByLabel("E-pošta").fill(email);
    await form.getByRole("button", { name: "Izradi pozivnicu" }).click();
    const linkDialog = page.getByRole("dialog", { name: "Pozivnica je spremna" });
    await expect(linkDialog.getByLabel("Poveznica")).toHaveValue(/\/pozivnica\/[A-Za-z0-9_-]{43}$/);
    await linkDialog.getByRole("button", { name: "Gotovo" }).click();
    await expect(page.getByRole("listitem").filter({ hasText: email })).toContainText(clinicName);

    // The first doctor opens the link from the message, chooses a password and is in the
    // clinic: its code is there, to give to a laboratory.
    // A window of somebody who is not signed in (the tests here are the administrator's).
    const invitedContext = await browser.newContext({
      storageState: { cookies: [], origins: [] },
    });
    const invited = await invitedContext.newPage();
    await invited.goto(shown);
    await expect(
      invited.getByRole("heading", { level: 1, name: `Dobro došli, ${firstName}` }),
    ).toBeVisible();
    await expect(invited.getByText("Uloga: Doktor")).toBeVisible();
    await invited.getByLabel("Lozinka", { exact: true }).fill(PASSWORD);
    await invited.getByLabel("Ponovite lozinku").fill(PASSWORD);
    await invited.getByRole("button", { name: "Izradi račun" }).click();
    // A clinic's person signs in in two steps: the first sign-in sets the device up.
    await expect(invited).toHaveURL(/\/dva-koraka$/);
    await invited.goto("/doktor");
    await expect(invited).toHaveURL(/\/dva-koraka$/);
    await passSecondStepOnScreen(invited, email);
    await expect(invited).toHaveURL(/\/doktor$/);
    await invited.goto("/doktor/ordinacija");
    await expect(invited.getByRole("main")).toContainText(clinicName);
    await expect(invited.getByRole("main")).toContainText(/[A-Z0-9]{4}-[A-Z0-9]{4}/);
    await invitedContext.close();

    await page.goto("/admin/ordinacije");
    await expect(
      page
        .getByRole("list", { name: "Popis ordinacija" })
        .getByRole("listitem")
        .filter({ hasText: clinicName }),
    ).toContainText("1 doktor");
  });

  test("opens a partner laboratory together with its contact person", async ({
    page,
    browser,
  }, testInfo) => {
    const name = uniqueName("Laboratorij Partner Admin", testInfo);
    const contactEmail = uniqueEmail("admin.kontakt", testInfo);
    const contactName = uniqueName("Kontakt Partnera", testInfo);

    await page.goto("/admin/ordinacije");
    await page.getByRole("button", { name: "Nova ordinacija" }).click();
    const dialog = page.getByRole("dialog", { name: "Nova ordinacija ili partnerski laboratorij" });
    // The words follow the kind.
    await dialog.getByLabel("Vrsta").selectOption({ label: "Partnerski laboratorij" });
    await dialog.getByLabel("Naziv laboratorija").fill(name);
    await dialog.getByLabel("Ime i prezime kontakt osobe").fill(contactName);
    await dialog.getByLabel("E-pošta kontakt osobe").fill(contactEmail);
    await dialog.getByRole("button", { name: "Otvori partnerski laboratorij" }).click();

    const linkDialog = page.getByRole("dialog", { name: "Pozivnica je spremna" });
    await expect(linkDialog).toContainText(`Pozivnica je poslana na ${contactEmail}.`);
    await linkDialog.getByRole("button", { name: "Gotovo" }).click();
    const item = page
      .getByRole("list", { name: "Popis ordinacija" })
      .getByRole("listitem")
      .filter({ hasText: name });
    await expect(item).toContainText("Partnerski laboratorij");

    // The contact person gets in from the message, and reads a laboratory's words.
    // A window of somebody who is not signed in (the tests here are the administrator's).
    const invitedContext = await browser.newContext({
      storageState: { cookies: [], origins: [] },
    });
    const invited = await invitedContext.newPage();
    await invited.goto(await emailedLink(contactEmail));
    await invited.getByLabel("Lozinka", { exact: true }).fill(PASSWORD);
    await invited.getByLabel("Ponovite lozinku").fill(PASSWORD);
    await invited.getByRole("button", { name: "Izradi račun" }).click();
    // A partner laboratory's contact person sets a device up too.
    await passSecondStepOnScreen(invited, contactEmail);
    await expect(invited).toHaveURL(/\/doktor$/);
    await invited.goto("/doktor/ordinacija");
    await expect(invited.getByRole("heading", { level: 1, name: "Laboratorij" })).toBeVisible();
    await expect(invited.getByRole("main")).toContainText(name);
    await invitedContext.close();
  });

  test("the devices of its second step are on its profile", async ({ page }) => {
    test.skip(!OWNER_SECOND_STEP, "the second step is switched off");
    await page.goto("/admin/profil");
    await expect(page.getByText(DEMO_ADMIN.email)).toBeVisible();
    await page.getByRole("link", { name: "Uređaji za prijavu" }).click();
    await expect(page).toHaveURL(/\/admin\/profil\/dva-koraka$/);
    await expect(page.getByRole("list", { name: "Uređaji" }).getByRole("listitem")).toContainText([
      "Testovi",
    ]);
  });
});

test.describe("an owner invited by the administrator", () => {
  test("chooses a password, sets up the second step, gets in; the administrator can deactivate them", async ({
    browser,
  }, testInfo) => {
    test.skip(!OWNER_SECOND_STEP, "the second step is switched off");
    const email = uniqueEmail("novi.vlasnik", testInfo);
    const name = uniqueName("Vlasnik Novi", testInfo);

    const adminContext = await browser.newContext({ storageState: ADMIN_AUTH_FILE });
    const admin = await adminContext.newPage();
    await admin.goto("/admin");
    await admin.getByRole("button", { name: "Pozovi korisnika" }).click();
    const form = admin.getByRole("dialog", { name: "Pozovi korisnika" });
    // The administrator's list of roles begins with the one only it can invite.
    await expect(form.getByLabel("Uloga").getByRole("option")).toHaveText([
      "Vlasnik",
      "Zaposlenik",
      "Računovodstvo",
      "Doktor",
    ]);
    await form.getByLabel("Uloga").selectOption({ label: "Vlasnik" });
    // The administrator belongs to no laboratory, so it says which one the owner joins.
    // Nothing is chosen for it while there is more than one.
    await form.getByLabel("Ime i prezime").fill(name);
    await form.getByLabel("E-pošta").fill(email);
    await form.getByRole("button", { name: "Izradi pozivnicu" }).click();
    await expect(form.getByText("Odaberite laboratorij.")).toBeVisible();
    await form
      .getByLabel("Laboratorij", { exact: true })
      .selectOption({ label: DEMO_SECOND_LABORATORY.name });
    await form.getByLabel("E-pošta").fill(email);
    await form.getByRole("button", { name: "Izradi pozivnicu" }).click();
    const linkDialog = admin.getByRole("dialog", { name: "Pozivnica je spremna" });
    const link = await linkDialog.getByLabel("Poveznica").inputValue();
    await linkDialog.getByRole("button", { name: "Gotovo" }).click();
    // The administrator's list says whose laboratory an invitation is for.
    await expect(admin.getByRole("listitem").filter({ hasText: email }).first()).toContainText(
      DEMO_SECOND_LABORATORY.name,
    );

    // The owner of another laboratory does not see this invitation, and is not offered
    // the role or a choice of laboratory. An owner invites the laboratory's own people:
    // a doctor's account is the administrator's to give.
    const ownerContext = await browser.newContext({ storageState: authFile("owner") });
    const owner = await ownerContext.newPage();
    await owner.goto("/vlasnik/korisnici");
    await expect(owner.getByRole("heading", { level: 1, name: "Korisnici" })).toBeVisible();
    await expect(owner.getByText(email)).toHaveCount(0);
    await expect(owner.getByText(DEMO_ADMIN.email)).toHaveCount(0);
    await owner.getByRole("button", { name: "Pozovi korisnika" }).click();
    await expect(
      owner
        .getByRole("dialog", { name: "Pozovi korisnika" })
        .getByLabel("Uloga")
        .getByRole("option"),
    ).toHaveText(["Zaposlenik", "Računovodstvo"]);
    await expect(
      owner
        .getByRole("dialog", { name: "Pozovi korisnika" })
        .getByLabel("Laboratorij", { exact: true }),
    ).toHaveCount(0);
    await ownerContext.close();

    // The invited person opens the link and chooses a password.
    const invitedContext = await browser.newContext();
    const invited = await invitedContext.newPage();
    await invited.goto(link);
    await expect(
      invited.getByRole("heading", { level: 1, name: `Dobro došli, ${name}` }),
    ).toBeVisible();
    await expect(invited.getByText("Uloga: Vlasnik")).toBeVisible();
    await invited.getByLabel("Lozinka", { exact: true }).fill(PASSWORD);
    await invited.getByLabel("Ponovite lozinku").fill(PASSWORD);
    await invited.getByRole("button", { name: "Izradi račun" }).click();

    // An owner: the password alone opens nothing but the set-up of the second step.
    await expect(invited).toHaveURL(/\/dva-koraka$/);
    await invited.goto("/vlasnik");
    await expect(invited).toHaveURL(/\/dva-koraka$/);
    await invited.getByRole("button", { name: "Započni postavljanje" }).click();
    const secret = (await invited.getByTestId("second-step-secret").innerText()).trim();
    await invited.getByLabel("Kod iz aplikacije").fill(totpCode(secret));
    await invited.getByRole("button", { name: "Potvrdi i uključi" }).click();
    await expect(invited).toHaveURL(/\/vlasnik$/);

    // The administrator is told that the invitation was accepted.
    await admin.goto("/admin/obavijesti");
    await expect(admin.getByText(`${name} je prihvatio/la pozivnicu`)).toBeVisible();

    // The administrator deactivates the owner; an owner could not.
    await admin.goto("/admin");
    const row = admin
      .getByRole("listitem")
      .filter({ hasText: email })
      .filter({ hasText: "Vlasnik" })
      .first();
    await row.getByRole("button", { name: "Deaktiviraj" }).click();
    await admin
      .getByRole("dialog", { name: `Deaktivirati račun ${name}?` })
      .getByRole("button", { name: "Deaktiviraj račun" })
      .click();
    await expect(admin.getByText("Račun je deaktiviran.")).toBeVisible();

    // The deactivated owner's next click leads out.
    await invited.goto("/vlasnik/poslovi");
    await expect(invited).toHaveURL(/\/pristup-onemogucen$/);

    await invitedContext.close();
    await adminContext.close();
  });
});

test.describe("laboratories", () => {
  test("the administrator opens a laboratory; its owner gets in and finds it empty", async ({
    browser,
  }, testInfo) => {
    test.skip(!OWNER_SECOND_STEP, "the second step is switched off");
    const laboratory = uniqueName("Laboratorij Novi", testInfo);
    const renamed = `${laboratory} d.o.o.`;
    const email = uniqueEmail("vlasnik.novog", testInfo);
    const name = uniqueName("Vlasnik Novog", testInfo);

    const adminContext = await browser.newContext({ storageState: ADMIN_AUTH_FILE });
    const admin = await adminContext.newPage();
    await admin.goto("/admin/laboratoriji");
    await expect(admin.getByRole("heading", { level: 1, name: "Laboratoriji" })).toBeVisible();
    const list = admin.getByRole("list", { name: "Popis laboratorija" });
    // The laboratory the stack starts with beside the first one, and its owner.
    await expect(
      list.getByRole("listitem").filter({ hasText: DEMO_SECOND_LABORATORY.name }),
    ).toContainText(`Vlasnik: ${DEMO_SECOND_LABORATORY.owner.fullName}`);

    await admin.getByRole("button", { name: "Novi laboratorij" }).click();
    const form = admin.getByRole("dialog", { name: "Novi laboratorij" });
    // A name another laboratory has is refused, whatever its capitals, and what was
    // typed stays.
    await form.getByLabel("Naziv laboratorija").fill(DEMO_SECOND_LABORATORY.name.toUpperCase());
    await form.getByLabel("Ime i prezime vlasnika").fill(name);
    await form.getByLabel("E-pošta vlasnika").fill(email);
    await form.getByRole("button", { name: "Otvori laboratorij" }).click();
    await expect(
      form.getByRole("alert").filter({ hasText: "Laboratorij s tim nazivom već postoji." }),
    ).toBeVisible();
    await expect(form.getByLabel("E-pošta vlasnika")).toHaveValue(email);
    await form.getByLabel("Naziv laboratorija").fill(laboratory);
    await form.getByRole("button", { name: "Otvori laboratorij" }).click();

    // The laboratory is made together with the invitation of its owner.
    const linkDialog = admin.getByRole("dialog", { name: "Pozivnica je spremna" });
    const link = await linkDialog.getByLabel("Poveznica").inputValue();
    expect(link).toMatch(/\/pozivnica\/[A-Za-z0-9_-]{43}$/);
    await linkDialog.getByRole("button", { name: "Gotovo" }).click();

    const row = list.getByRole("listitem").filter({ hasText: laboratory });
    await expect(row).toContainText("Nema vlasnika");
    await expect(row).toContainText(`Pozvan vlasnik: ${name}`);
    await expect(row).toContainText("0 korisnika");
    await expect(row).toContainText("0 ordinacija");

    // The owner opens the link, chooses a password and sets up the second step.
    const invitedContext = await browser.newContext();
    const invited = await invitedContext.newPage();
    await invited.goto(link);
    await expect(
      invited.getByRole("heading", { level: 1, name: `Dobro došli, ${name}` }),
    ).toBeVisible();
    await invited.getByLabel("Lozinka", { exact: true }).fill(PASSWORD);
    await invited.getByLabel("Ponovite lozinku").fill(PASSWORD);
    await invited.getByRole("button", { name: "Izradi račun" }).click();
    await expect(invited).toHaveURL(/\/dva-koraka$/);
    await invited.getByRole("button", { name: "Započni postavljanje" }).click();
    const secret = (await invited.getByTestId("second-step-secret").innerText()).trim();
    await invited.getByLabel("Kod iz aplikacije").fill(totpCode(secret));
    await invited.getByRole("button", { name: "Potvrdi i uključi" }).click();
    await expect(invited).toHaveURL(/\/vlasnik$/);

    // An empty laboratory: no clinic, no job, nobody but its owner. Nothing of the
    // laboratory beside it.
    await invited.goto("/vlasnik/ordinacije");
    await expect(invited.getByText("Još nema ordinacija.")).toBeVisible();
    await invited.goto("/vlasnik/poslovi");
    await expect(invited.getByText("Još nema poslova.")).toBeVisible();
    await invited.goto("/vlasnik/korisnici");
    await expect(invited.getByRole("heading", { level: 1, name: "Korisnici" })).toBeVisible();
    await expect(invited.getByRole("listitem").filter({ hasText: email })).toHaveCount(1);
    for (const account of [DEMO_ACCOUNTS.owner, DEMO_ACCOUNTS.employee, DEMO_ACCOUNTS.dentist]) {
      await expect(invited.getByText(account.email)).toHaveCount(0);
    }
    await expect(invited.getByText(DEMO_SECOND_LABORATORY.owner.email)).toHaveCount(0);
    await expect(invited.getByText("Nema pozivnica.")).toBeVisible();

    // No work type either: the first laboratory's catalogue is not this one's.
    await invited.goto("/vlasnik/vrste-radova");
    await expect(invited.getByText("Još nema vrsta radova.")).toBeVisible();

    // The administrator sees the owner, renames the laboratory, and reads its name
    // beside the owner's account.
    await admin.goto("/admin/laboratoriji");
    await expect(row).toContainText(`Vlasnik: ${name}`);
    await expect(row).toContainText("1 korisnik");
    await expect(row).not.toContainText("Nema vlasnika");
    await row.getByRole("button", { name: `Preimenuj ${laboratory}` }).click();
    const rename = admin.getByRole("dialog", { name: "Preimenuj laboratorij" });
    await expect(rename.getByLabel("Naziv laboratorija")).toHaveValue(laboratory);
    await rename.getByLabel("Naziv laboratorija").fill(renamed);
    await rename.getByRole("button", { name: "Spremi naziv" }).click();
    await expect(admin.getByText("Naziv je spremljen.")).toBeVisible();
    await expect(list.getByRole("listitem").filter({ hasText: renamed })).toBeVisible();

    await admin.goto("/admin");
    await expect(admin.getByRole("listitem").filter({ hasText: email }).first()).toContainText(
      renamed,
    );

    // The owner of the first laboratory sees nothing of the new one.
    const ownerContext = await browser.newContext({ storageState: authFile("owner") });
    const owner = await ownerContext.newPage();
    await owner.goto("/vlasnik/korisnici");
    await expect(owner.getByRole("heading", { level: 1, name: "Korisnici" })).toBeVisible();
    await expect(owner.getByText(email)).toHaveCount(0);
    await ownerContext.close();

    await invitedContext.close();
    await adminContext.close();
  });

  test("a script of an owner cannot make or rename a laboratory, or invite into another", async () => {
    const api = await apiSignIn(DEMO_ACCOUNTS.owner.email, DEMO_PASSWORD);
    const mine = await api.from("laboratories").select("id, name");
    expect(mine.error).toBeNull();
    // One laboratory: the own. The second one is not there for this owner.
    expect((mine.data ?? []).map((row) => row.name)).toEqual([DEMO_LABORATORY]);

    const made = await api.rpc("create_laboratory", {
      p_name: "Laboratorij Uljez",
      p_owner_email: "uljez@lab.test",
      p_owner_name: "Uljez Proba",
      p_token_hash: "a".repeat(64),
    });
    expect(made.error?.code).toBe("42501");
    const renamed = await api.rpc("rename_laboratory", {
      p_laboratory_id: mine.data?.[0]?.id as string,
      p_name: "Moj laboratorij",
    });
    expect(renamed.error?.code).toBe("42501");
    const direct = await api.from("laboratories").insert({ name: "Laboratorij Uljez" });
    expect(direct.error).not.toBeNull();

    // An owner's invitation is for the own laboratory: naming one, even the own, is
    // refused.
    const invited = await api.rpc("create_invitation", {
      p_email: "uljez@lab.test",
      p_role: "employee",
      p_full_name: "Uljez Proba",
      p_token_hash: "b".repeat(64),
      p_laboratory_id: mine.data?.[0]?.id as string,
    });
    expect(invited.error?.message).toBe("laboratory_not_allowed");
  });
});

test.describe("what the administrator cannot reach", () => {
  test("with the password alone, nothing; with the code, its own area", async ({ page }) => {
    test.skip(!OWNER_SECOND_STEP, "the second step is switched off");
    await signIn(page, DEMO_ADMIN.email, DEMO_PASSWORD);
    await expect(page).toHaveURL(/\/dva-koraka$/);
    for (const address of ["/admin", "/admin/ordinacije", "/admin/profil", "/vlasnik", "/"]) {
      await page.goto(address);
      await expect(page, address).toHaveURL(/\/dva-koraka$/);
    }
    await typeAdminCode(page);
    await expect(page).toHaveURL(new RegExp(`${ADMIN_HOME}$`));
  });

  test("a script signed in as the administrator reads accounts and nothing of the work", async () => {
    const api = await apiSignIn(DEMO_ADMIN.email, DEMO_PASSWORD);

    // Its own business: accounts and clinics.
    const profiles = await api.from("profiles").select("id, role");
    expect(profiles.error).toBeNull();
    expect((profiles.data ?? []).some((profile) => profile.role === "owner")).toBe(true);
    const clinics = await api.from("clinics").select("id");
    expect(clinics.error).toBeNull();
    expect((clinics.data ?? []).length).toBeGreaterThan(0);

    // Nothing of a laboratory's work: the tables give no rows, the functions refuse.
    for (const table of [
      "jobs",
      "job_patient_data",
      "job_files",
      "job_events",
      "invoices",
      "statements",
      "payments",
      "job_financials",
      "materials",
      "work_types",
      "audit_log",
    ]) {
      const rows = await api.from(table).select("*").limit(5);
      expect(rows.data ?? [], table).toEqual([]);
    }
    // Its notifications are its own, and of two kinds, both about accounts: an
    // invitation was accepted, a login that nobody invited waits for approval.
    const self = (await api.auth.getUser()).data.user?.id;
    const told = await api.from("notifications").select("recipient_id, type");
    expect(told.error).toBeNull();
    for (const row of told.data ?? []) {
      expect(row.recipient_id).toBe(self);
      expect(["invitation_accepted", "dentist_pending"]).toContain(row.type);
    }
    // The laboratories: their names, and nothing of what they hold.
    const laboratories = await api.from("laboratories").select("name");
    expect(laboratories.error).toBeNull();
    expect((laboratories.data ?? []).map((row) => row.name)).toContain(DEMO_SECOND_LABORATORY.name);
    for (const table of ["counters", "invoice_settings", "retention_settings", "settings"]) {
      const rows = await api.from(table).select("*").limit(5);
      expect(rows.data ?? [], table).toEqual([]);
    }
    for (const name of ["owner_jobs", "owner_dashboard", "finance_overview"]) {
      const answer = await api.rpc(name);
      expect(answer.error, name).not.toBeNull();
    }

    // It changes no clinic and no other account's details.
    const firstClinic = clinics.data?.[0]?.id as string;
    const renamed = await api
      .from("clinics")
      .update({ name: "Promijenjeno" })
      .eq("id", firstClinic)
      .select("id");
    expect(renamed.data ?? []).toEqual([]);
    const owner = (profiles.data ?? []).find((profile) => profile.role === "owner");
    const promoted = await api
      .from("profiles")
      .update({ role: "admin" })
      .eq("id", owner?.id as string)
      .select("id");
    expect(promoted.data ?? []).toEqual([]);
  });
});
