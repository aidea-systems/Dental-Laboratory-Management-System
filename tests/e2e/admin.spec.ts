import { expect, test, type Page } from "@playwright/test";
import { totpCode } from "../../scripts/lite/totp.mjs";
import {
  ADMIN_AUTH_FILE,
  ADMIN_HOME,
  apiSignIn,
  authFile,
  DEMO_ACCOUNTS,
  DEMO_ADMIN,
  DEMO_PASSWORD,
  OWNER_SECOND_STEP,
  signIn,
  typeAdminCode,
  uniqueEmail,
  uniqueName,
} from "./support/env";

// The system administrator (the owner, 2026-12-31): the account that opens accounts and
// manages all of them, and reads nothing of a laboratory's work.
//
// There is one invented administrator, shared by all tests. These tests never sign it out
// and never change it; what they make (an owner, a clinic, invitations) is their own.

const PASSWORD = "Probna-lozinka-1";
const mainNav = (page: Page) => page.getByRole("navigation", { name: "Glavni izbornik" });

test.describe("the administrator's own area", () => {
  test.use({ storageState: ADMIN_AUTH_FILE });

  test("lands on the accounts and has three pages, none of them a laboratory's", async ({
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
    await expect(links).toHaveText(["Korisnici", "Ordinacije", "Profil"]);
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

  test("adds a clinic and invites its dentist", async ({ page }, testInfo) => {
    const clinicName = uniqueName("Ordinacija Admin", testInfo);
    const email = uniqueEmail("admin.doktor", testInfo);

    await page.goto("/admin/ordinacije");
    await expect(page.getByRole("heading", { level: 1, name: "Ordinacije" })).toBeVisible();
    await page.getByRole("button", { name: "Nova ordinacija" }).click();
    const clinicDialog = page.getByRole("dialog", { name: "Nova ordinacija" });
    await clinicDialog.getByLabel("Naziv ordinacije").fill(clinicName);
    await clinicDialog.getByRole("button", { name: "Spremi" }).click();
    await expect(page.getByText("Ordinacija je dodana.")).toBeVisible();

    const clinics = page.getByRole("list", { name: "Popis ordinacija" });
    const clinic = clinics.getByRole("listitem").filter({ hasText: clinicName });
    await expect(clinic).toContainText("0 doktora");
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
    await expect(form.getByText("Laboratoriji još nisu odvojeni")).toBeVisible();
    await form.getByLabel("Ime i prezime").fill(name);
    await form.getByLabel("E-pošta").fill(email);
    await form.getByRole("button", { name: "Izradi pozivnicu" }).click();
    const linkDialog = admin.getByRole("dialog", { name: "Pozivnica je spremna" });
    const link = await linkDialog.getByLabel("Poveznica").inputValue();
    await linkDialog.getByRole("button", { name: "Gotovo" }).click();

    // The owner of the laboratory that is already there does not see this invitation,
    // and is not offered the role.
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
    ).toHaveText(["Zaposlenik", "Računovodstvo", "Doktor"]);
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
    // Its notifications are its own, and all of one kind: an invitation was accepted.
    const self = (await api.auth.getUser()).data.user?.id;
    const told = await api.from("notifications").select("recipient_id, type");
    expect(told.error).toBeNull();
    for (const row of told.data ?? []) {
      expect(row).toEqual({ recipient_id: self, type: "invitation_accepted" });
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
