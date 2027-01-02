import { expect, test, type Page } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { adminClient } from "../../scripts/lib/accounts.mjs";
import {
  ADMIN_AUTH_FILE,
  apiClient,
  apiSignIn,
  authFile,
  DEMO_ACCOUNTS,
  DEMO_ADMIN,
  DEMO_CLINIC,
  DEMO_PASSWORD,
  HOME,
  latestRecoveryLink,
  passSecondStepOnScreen,
  signIn,
  typeOwnerCode,
  OWNER_SECOND_STEP,
  secretKey,
  supabaseUrl,
  uniqueEmail,
  type DemoRole,
} from "./support/env";

// Phase 1: accounts, roles and clinics. Every "Done when" item of the phase has a test
// here that goes through the browser, and the permission ones also go around the
// application, straight to the API, the way a hand-written script would.
//
// All people and clinics are invented.

const PASSWORD = "Probna-lozinka-1";
const mainNav = (page: Page) => page.getByRole("navigation", { name: "Glavni izbornik" });
// Next.js keeps an empty element with the alert role for its own announcements, so an
// error message is always looked up together with its text.
const alertWith = (page: Page, text: string) => page.getByRole("alert").filter({ hasText: text });

test.describe("signed-out visitors", () => {
  test("while the second step is off, the owner's password is enough", async ({ page }) => {
    test.skip(OWNER_SECOND_STEP, "the owner's second step is switched on");
    await signIn(page, DEMO_ACCOUNTS.owner.email, DEMO_PASSWORD);
    await expect(page).toHaveURL(/\/vlasnik$/);
    // The pages of the second step lead home.
    await page.goto("/dva-koraka");
    await expect(page).toHaveURL(/\/vlasnik$/);
    await page.goto("/vlasnik/profil/dva-koraka");
    await expect(page).toHaveURL(/\/vlasnik\/profil$/);
    await expect(page.getByRole("heading", { name: "Prijava u dva koraka" })).toHaveCount(0);
  });

  test("a protected address leads to the login page and back after signing in", async ({
    page,
  }) => {
    await page.goto("/vlasnik/korisnici");
    await expect(page).toHaveURL(/\/prijava\?next=%2Fvlasnik%2Fkorisnici$/);

    await page.getByLabel("E-pošta").fill(DEMO_ACCOUNTS.owner.email);
    await page.getByLabel("Lozinka", { exact: true }).fill(DEMO_PASSWORD);
    await page.getByRole("button", { name: "Prijavi se" }).click();
    // The owner has a second step; the address they wanted travels through it.
    await typeOwnerCode(page);

    await expect(page).toHaveURL(/\/vlasnik\/korisnici$/);
    await expect(page.getByRole("heading", { level: 1, name: "Korisnici" })).toBeVisible();
  });

  test("the return address cannot point to another site", async ({ page }) => {
    await page.goto("/prijava?next=https://example.com/kradja");
    await page.getByLabel("E-pošta").fill(DEMO_ACCOUNTS.employee.email);
    await page.getByLabel("Lozinka", { exact: true }).fill(DEMO_PASSWORD);
    await page.getByRole("button", { name: "Prijavi se" }).click();
    await expect(page).toHaveURL(/\/zaposlenik$/);
  });

  test("a wrong password gets a plain message and no hint about which part was wrong", async ({
    page,
  }) => {
    await signIn(page, DEMO_ACCOUNTS.owner.email, "pogresna-lozinka");
    await expect(alertWith(page, "E-pošta ili lozinka nisu točni")).toBeVisible();
    await expect(page).toHaveURL(/\/prijava$/);
    // What was typed is kept, except the password.
    await expect(page.getByLabel("E-pošta")).toHaveValue(DEMO_ACCOUNTS.owner.email);

    await signIn(page, "nepostojeci@lab.test", "pogresna-lozinka");
    await expect(alertWith(page, "E-pošta ili lozinka nisu točni")).toBeVisible();
  });

  test("an empty login form says what is missing", async ({ page }) => {
    await page.goto("/prijava");
    await page.getByRole("button", { name: "Prijavi se" }).click();
    await expect(page.getByText("Ovo polje je obavezno.").first()).toBeVisible();
  });
});

test.describe("each role has its own home screen and navigation", () => {
  // The owner has more pages than fit in the bar at the bottom of a phone: there the less
  // used ones sit behind "Više", while the column on a wide screen lists them all.
  const OWNER_NAV = {
    desktop: [
      "Početna",
      "Poslovi",
      "Ordinacije",
      "Poruke",
      "Materijali",
      "Financije",
      "Zaposlenici",
      "Vrste radova i predlošci",
      "Brze napomene",
      "Korisnici",
      "Postavke",
      "Profil",
    ],
    mobile: ["Početna", "Poslovi", "Ordinacije", "Više"],
  };
  // The employee's bar on a phone holds the three lists of jobs and the profile; "Moja
  // aktivnost" is reached from "Moji poslovi" there.
  const EMPLOYEE_NAV = {
    // "Kalendar" is every job in production by its day, right under "Svi poslovi"; on a
    // phone it is reached from that page.
    desktop: ["Svi poslovi", "Kalendar", "Moji poslovi", "Dostupni", "Moja aktivnost", "Profil"],
    mobile: ["Svi poslovi", "Moji poslovi", "Dostupni", "Profil"],
  };
  // The dentist's bar on a phone holds the jobs, a new inquiry, the messages and the
  // profile; "Ordinacija" is reached from "Profil" there.
  const DENTIST_NAV = {
    // "Računi" is the clinic's invoices and purchase orders; on a phone it is reached
    // from "Profil", as "Ordinacija" is.
    desktop: ["Poslovi", "Novi upit", "Poruke", "Ordinacija", "Računi", "Profil"],
    mobile: ["Poslovi", "Novi upit", "Poruke", "Profil"],
  };
  const expectations: Record<Exclude<DemoRole, "pending">, { nav: string[]; bell: boolean }> = {
    owner: { nav: OWNER_NAV.desktop, bell: true },
    employee: { nav: EMPLOYEE_NAV.desktop, bell: true },
    dentist: { nav: DENTIST_NAV.desktop, bell: true },
    accountant: { nav: ["Računi", "Profil"], bell: false },
  };

  for (const [role, expected] of Object.entries(expectations) as [
    Exclude<DemoRole, "pending">,
    { nav: string[]; bell: boolean },
  ][]) {
    test.describe(role, () => {
      test.use({ storageState: authFile(role) });

      test("lands on its own home and sees only its own navigation", async ({ page }, testInfo) => {
        await page.goto("/");
        await expect(page).toHaveURL(new RegExp(`${HOME[role]}$`));
        const onPhone = testInfo.project.name === "mobile";
        const onThisPhone = {
          owner: OWNER_NAV.mobile,
          employee: EMPLOYEE_NAV.mobile,
          dentist: DENTIST_NAV.mobile,
        }[role as string];
        await expect(mainNav(page).getByRole("link")).toHaveText(
          onPhone && onThisPhone ? onThisPhone : expected.nav,
        );
        await expect(page.getByRole("link", { name: /Otvori obavijesti/ })).toHaveCount(
          expected.bell ? 1 : 0,
        );
      });

      test("is sent back from every other role's area", async ({ page }) => {
        for (const other of ["/vlasnik", "/zaposlenik", "/doktor", "/racunovodstvo"]) {
          if (other === HOME[role]) continue;
          await page.goto(`${other}/profil`);
          await expect(page).toHaveURL(new RegExp(`${HOME[role]}$`));
        }
        // Signed in already: the login page has nothing to offer.
        await page.goto("/prijava");
        await expect(page).toHaveURL(new RegExp(`${HOME[role]}$`));
      });
    });
  }

  test.describe("owner pages", () => {
    test.use({ storageState: authFile("owner") });

    test("every owner page opens", async ({ page }, testInfo) => {
      const onPhone = testInfo.project.name === "mobile";
      const title = (name: string) => page.getByRole("heading", { level: 1, name, exact: true });

      /** Opens a page from the main navigation; on a phone some pages are behind "Više". */
      const open = async (name: string, behindMore = false, heading = name) => {
        if (onPhone && behindMore) {
          await mainNav(page).getByRole("link", { name: "Više", exact: true }).click();
          await expect(title("Više")).toBeVisible();
          // "Više" stays marked as the current item on the pages it leads to.
          await page
            .getByRole("main")
            .getByRole("link", { name: new RegExp(`^${name}`) })
            .click();
        } else {
          await mainNav(page).getByRole("link", { name, exact: true }).click();
        }
        await expect(title(heading)).toBeVisible();
        if (onPhone && behindMore) {
          await expect(mainNav(page).getByRole("link", { name: "Više" })).toHaveAttribute(
            "aria-current",
            "page",
          );
        }
      };

      await page.goto("/vlasnik");
      await expect(page.getByRole("heading", { name: "Čekaju odobrenje" })).toBeVisible();

      await open("Poslovi");
      await expect(page.getByRole("link", { name: "Novi posao" })).toBeVisible();

      await open("Ordinacije");
      await expect(page.getByRole("link", { name: new RegExp(DEMO_CLINIC) })).toBeVisible();

      await open("Poruke", true);
      await expect(
        page
          .getByRole("main")
          .getByText("Razgovori s ordinacijama, po poslovima. Najnoviji je na vrhu.", {
            exact: true,
          }),
      ).toBeVisible();

      await open("Materijali", true);
      await expect(page.getByRole("button", { name: "Novi materijal" })).toBeVisible();

      /** A tab of a group of pages; the item of the navigation stays the current one. */
      const tab = async (group: string, name: string, item: string, heading = name) => {
        await page
          .getByRole("navigation", { name: group })
          .getByRole("link", { name, exact: true })
          .click();
        await expect(title(heading)).toBeVisible();
        await expect(
          page.getByRole("navigation", { name: group }).getByRole("link", { name, exact: true }),
        ).toHaveAttribute("aria-current", "page");
        await expect(
          mainNav(page).getByRole("link", { name: onPhone ? "Više" : item, exact: true }),
        ).toHaveAttribute("aria-current", "page");
      };

      // The invoices are a tab of "Financije" (the owner's words of 2026-12-29).
      await open("Financije", true);
      await tab("Financije i računi", "Računi", "Financije");
      await expect(page.getByRole("link", { name: "Učitaj račun" }).first()).toBeVisible();
      await tab("Financije i računi", "Pregled", "Financije", "Financije");

      // Work types and templates are one item with two tabs.
      await open("Vrste radova i predlošci", true, "Vrste radova");
      await expect(page.getByRole("button", { name: "Nova vrsta rada" })).toBeVisible();
      await tab("Vrste radova i predlošci", "Predlošci", "Vrste radova i predlošci");
      await expect(page.getByRole("link", { name: "Novi predložak" })).toBeVisible();

      await open("Brze napomene", true);
      await expect(page.getByRole("button", { name: "Nova napomena" })).toBeVisible();

      await open("Korisnici", true);
      await expect(page.getByText(DEMO_ACCOUNTS.employee.email).first()).toBeVisible();

      await page.getByRole("link", { name: /Otvori obavijesti/ }).click();
      await expect(title("Obavijesti")).toBeVisible();

      await open("Postavke", true);
      await expect(page.getByRole("textbox", { name: "Dana prije roka" })).toBeVisible();

      await open("Profil", true);
    });
  });

  test.describe("dentist pages", () => {
    test.use({ storageState: authFile("dentist") });

    // The clinic's details are its own to change once somebody of it has an account
    // (connections.spec.ts changes those of a clinic of its own; this one is shared).
    // Its doctors are not the clinic's to add, invite or switch off.
    test("a dentist sees their own clinic and manages nobody in it", async ({ page }) => {
      await page.goto("/doktor/ordinacija");
      const main = page.getByRole("main");
      await expect(page.getByRole("heading", { level: 1, name: DEMO_CLINIC })).toBeVisible();
      await expect(main.getByText(DEMO_ACCOUNTS.dentist.fullName, { exact: true })).toBeVisible();
      await expect(main.getByRole("button", { name: "Uredi podatke" })).toBeVisible();
      await expect(main.getByRole("heading", { name: "Laboratoriji" })).toBeVisible();
      await expect(
        main.getByRole("button", { name: /Dodaj doktora|Uredi doktora|Pozovi|Deaktiviraj/ }),
      ).toHaveCount(0);
    });
  });

  test.describe("the accountant's home", () => {
    test.use({ storageState: authFile("accountant") });

    // Until Phase 9 this page said "Uskoro". The list itself is tested in invoices.spec.ts.
    test("is the list of invoices, and nothing on it is labelled Uskoro", async ({ page }) => {
      await page.goto("/racunovodstvo");
      await expect(page.getByRole("heading", { level: 1, name: "Računi" })).toBeVisible();
      await expect(page.getByRole("main").getByText("Uskoro")).toHaveCount(0);
    });
  });
});

test.describe("a dentist waiting for approval", () => {
  test.use({ storageState: authFile("pending") });

  test("sees only the waiting page, whatever address they try", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/ceka-odobrenje$/);
    await expect(page.getByRole("heading", { level: 1, name: "Čeka odobrenje" })).toBeVisible();
    await expect(page.getByText(DEMO_ACCOUNTS.pending.clinicName)).toBeVisible();

    for (const address of [
      "/doktor",
      "/doktor/ordinacija",
      "/vlasnik",
      "/vlasnik/korisnici",
      "/zaposlenik",
    ]) {
      await page.goto(address);
      await expect(page).toHaveURL(/\/ceka-odobrenje$/);
    }
  });

  test("reads nothing through a direct API call", async () => {
    const api = await apiSignIn(DEMO_ACCOUNTS.pending.email, DEMO_PASSWORD);

    for (const table of [
      "clinics",
      "dentists",
      "invitations",
      "notifications",
      "audit_log",
      "settings",
      "counters",
    ]) {
      const { data, error } = await api.from(table).select("*");
      expect(error !== null || data?.length === 0, `${table} must give nothing`).toBe(true);
    }

    // The one thing it can read: its own profile row, which is how it learns its status.
    const own = await api.from("profiles").select("role, status");
    expect(own.data).toEqual([{ role: "dentist", status: "pending" }]);

    const promote = await api
      .from("profiles")
      .update({ role: "owner", status: "active" })
      .neq("role", "owner");
    expect(promote.error?.code).toBe("42501");

    const rename = await api
      .from("profiles")
      .update({ full_name: "Promijenjen" })
      .neq("role", "owner")
      .select();
    expect(rename.data ?? []).toHaveLength(0);

    const { data: claims } = await api.auth.getClaims();
    const approveSelf = await api.rpc("approve_dentist", {
      p_profile_id: claims?.claims.sub,
      p_new_clinic_name: "Moja ordinacija",
    });
    expect(approveSelf.error?.message).toBe("not_allowed");

    const clinic = await api.from("clinics").insert({ name: "Ubačena ordinacija" });
    expect(clinic.error?.code).toBe("42501");
  });
});

test.describe("nobody can change their own role, status or clinic", () => {
  for (const role of ["owner", "employee", "dentist", "accountant"] as const) {
    test(`${role}, by calling the API directly`, async () => {
      const api = await apiSignIn(DEMO_ACCOUNTS[role].email, DEMO_PASSWORD);
      const { data: claims } = await api.auth.getClaims();
      const self = claims?.claims.sub as string;

      const newRole = role === "owner" ? "employee" : "owner";
      const changeRole = await api.from("profiles").update({ role: newRole }).eq("id", self);
      expect(changeRole.error?.code).toBe("42501");

      const changeStatus = await api.from("profiles").update({ status: "pending" }).eq("id", self);
      expect(changeStatus.error?.code).toBe("42501");

      // Tying a login to a clinic is not something a direct write can do, for anyone.
      const changeClinic = await api
        .from("dentists")
        .update({ profile_id: self })
        .neq("full_name", "");
      expect(changeClinic.error?.code).toBe("42501");
      const moveClinic = await api
        .from("dentists")
        .update({ clinic_id: "00000000-0000-0000-0000-000000000000" })
        .neq("full_name", "");
      expect(moveClinic.error?.code).toBe("42501");

      const deactivateSelf = await api.rpc("set_user_active", {
        p_profile_id: self,
        p_active: false,
      });
      expect(deactivateSelf.error?.message).toBe(
        role === "owner" ? "cannot_change_self" : "not_allowed",
      );

      const still = await api.from("profiles").select("role, status").eq("id", self).single();
      expect(still.data).toEqual({ role, status: "active" });
    });
  }

  test("a registration request that asks for the owner role still makes a waiting dentist", async ({}, testInfo) => {
    const api = apiClient();
    const email = uniqueEmail("zli", testInfo);
    const { error } = await api.auth.signUp({
      email,
      password: PASSWORD,
      options: {
        data: { full_name: "Zli Test", role: "owner", status: "active", is_owner: true },
      },
    });
    expect(error).toBeNull();

    const own = await api.from("profiles").select("role, status, full_name");
    expect(own.data).toEqual([{ role: "dentist", status: "pending", full_name: "Zli Test" }]);
  });
});

// Nobody registers on screen any more (the owner, 2026-12-31: accounts are opened by
// the system administrator, by invitation). What is left of registration is the rule of
// the database: a login that somebody makes at the Auth service itself is a dentist who
// waits. It belongs to no laboratory, so the system administrator is told and approves or
// rejects it; with more than one laboratory no owner reads it.
async function waitingDentist(email: string, fullName: string, clinicName: string) {
  const registered = await apiClient().auth.signUp({
    email,
    password: PASSWORD,
    options: { data: { full_name: fullName, clinic_name: clinicName } },
  });
  expect(registered.error, "the login of a waiting dentist").toBeNull();
}

test.describe("registration is closed", () => {
  test("there is no registration page, and the login page says whom to write to", async ({
    page,
  }) => {
    // The address is like any other that needs a session: it leads to the login page.
    await page.goto("/registracija");
    await expect(page).toHaveURL(/\/prijava\?next=%2Fregistracija$/);
    await expect(page.getByRole("link", { name: /Registrirajte se/ })).toHaveCount(0);

    const contact = page.getByRole("link", { name: /Nemate račun\? Pišite nam na/ });
    await expect(contact).toHaveAttribute("href", /^mailto:info@aidea-systems\.com\?subject=/);
  });
});

test.describe("a dentist who waits for approval", () => {
  test("a waiting dentist is approved with a new clinic and gets in", async ({
    browser,
    page,
  }, testInfo) => {
    const email = uniqueEmail("novi.doktor", testInfo);
    const name = `Doktor Novi ${testInfo.project.name} ${Date.now() % 100000}`;
    const clinicName = `Ordinacija Nova ${testInfo.project.name} ${Date.now() % 100000}`;

    await waitingDentist(email, name, clinicName);
    await signIn(page, email, PASSWORD);
    await expect(page).toHaveURL(/\/ceka-odobrenje$/);
    await expect(page.getByText(clinicName)).toBeVisible();

    // No owner is told, and none reads the account: it is no laboratory's.
    const ownerContext = await browser.newContext({ storageState: authFile("owner") });
    const owner = await ownerContext.newPage();
    await owner.goto("/vlasnik/obavijesti");
    await expect(owner.getByRole("heading", { level: 1, name: "Obavijesti" })).toBeVisible();
    await expect(owner.getByText(`${name} čeka odobrenje računa.`)).toHaveCount(0);
    await owner.goto("/vlasnik/korisnici");
    await expect(owner.getByRole("heading", { level: 1, name: "Korisnici" })).toBeVisible();
    await expect(owner.getByText(email)).toHaveCount(0);
    await ownerContext.close();

    // The administrator is told and approves.
    const adminContext = await browser.newContext({ storageState: ADMIN_AUTH_FILE });
    const admin = await adminContext.newPage();
    await admin.goto("/admin/obavijesti");
    await expect(admin.getByText(`${name} čeka odobrenje računa.`)).toBeVisible();

    await admin.goto("/admin");
    const waiting = admin.getByRole("region", { name: "Čekaju odobrenje" });
    const card = waiting.getByRole("listitem").filter({ hasText: name });
    await expect(card).toContainText(clinicName);
    await card.getByRole("button", { name: "Odobri" }).click();

    const dialog = admin.getByRole("dialog", { name: "Odobri doktora" });
    // The typed clinic does not exist yet, so "new clinic" is offered with the name filled in.
    await expect(dialog.getByLabel("Naziv nove ordinacije")).toHaveValue(clinicName);
    await dialog.getByRole("button", { name: "Odobri račun" }).click();
    await expect(admin.getByText("Račun je odobren.")).toBeVisible();
    await expect(waiting.getByRole("listitem").filter({ hasText: name })).toHaveCount(0);
    await adminContext.close();

    // The dentist checks again and is in, with their clinic.
    await page.getByRole("link", { name: "Provjeri ponovno" }).click();
    // Approved, the account is a clinic's person: it sets its device up first.
    await passSecondStepOnScreen(page, email);
    await expect(page).toHaveURL(/\/doktor$/);
    await page.goto("/doktor/ordinacija");
    await expect(page.getByRole("heading", { level: 1, name: clinicName })).toBeVisible();
    await page.goto("/doktor/obavijesti");
    await expect(page.getByText("Vaš je račun odobren. Dobro došli!")).toBeVisible();
  });

  test("a rejected dentist is told so and gets nowhere", async ({ browser, page }, testInfo) => {
    const email = uniqueEmail("odbijeni", testInfo);
    const name = `Doktor Odbijeni ${testInfo.project.name} ${Date.now() % 100000}`;

    await waitingDentist(email, name, "Ordinacija Nepoznata");
    await signIn(page, email, PASSWORD);
    await expect(page).toHaveURL(/\/ceka-odobrenje$/);

    const adminContext = await browser.newContext({ storageState: ADMIN_AUTH_FILE });
    const admin = await adminContext.newPage();
    await admin.goto("/admin");
    await admin
      .getByRole("region", { name: "Čekaju odobrenje" })
      .getByRole("listitem")
      .filter({ hasText: name })
      .getByRole("button", { name: "Odbij" })
      .click();
    await admin
      .getByRole("dialog", { name: "Odbiti registraciju?" })
      .getByRole("button", { name: "Odbij registraciju" })
      .click();
    await expect(admin.getByText("Registracija je odbijena.")).toBeVisible();
    await adminContext.close();

    await page.getByRole("link", { name: "Provjeri ponovno" }).click();
    await expect(page).toHaveURL(/\/pristup-onemogucen$/);
    await expect(page.getByText("Laboratorij nije odobrio vašu registraciju")).toBeVisible();
    await page.goto("/doktor");
    await expect(page).toHaveURL(/\/pristup-onemogucen$/);
  });
});

test.describe("invitation, deactivation and reactivation", () => {
  test("the owner invites an employee by link; deactivating them works on their next click", async ({
    browser,
  }, testInfo) => {
    const email = uniqueEmail("pozvani", testInfo);
    const name = `Zaposlenik Pozvani ${testInfo.project.name} ${Date.now() % 100000}`;

    // The owner creates the invitation and copies the link.
    const ownerContext = await browser.newContext({ storageState: authFile("owner") });
    const owner = await ownerContext.newPage();
    await owner.goto("/vlasnik/korisnici");
    await owner.getByRole("button", { name: "Pozovi korisnika" }).click();

    const form = owner.getByRole("dialog", { name: "Pozovi korisnika" });
    await form.getByLabel("Ime i prezime").fill(name);
    await form.getByLabel("E-pošta").fill("nije-eposta");
    await form.getByRole("button", { name: "Izradi pozivnicu" }).click();
    // The mistake is shown inside the dialog, and the name is kept.
    await expect(form.getByText("Upišite ispravnu e-poštu")).toBeVisible();
    await expect(form.getByLabel("Ime i prezime")).toHaveValue(name);
    await form.getByLabel("E-pošta").fill(email);
    await form.getByRole("button", { name: "Izradi pozivnicu" }).click();

    const linkDialog = owner.getByRole("dialog", { name: "Pozivnica je spremna" });
    const link = await linkDialog.getByLabel("Poveznica").inputValue();
    expect(link).toMatch(/\/pozivnica\/[A-Za-z0-9_-]{43}$/);
    await linkDialog.getByRole("button", { name: "Gotovo" }).click();
    await expect(owner.getByRole("listitem").filter({ hasText: email })).toContainText("Aktivna");

    // The invited person opens the link and chooses a password.
    const invitedContext = await browser.newContext();
    const invited = await invitedContext.newPage();
    await invited.goto(link);
    await expect(
      invited.getByRole("heading", { level: 1, name: `Dobro došli, ${name}` }),
    ).toBeVisible();
    await expect(invited.getByText("Uloga: Zaposlenik")).toBeVisible();
    await invited.getByLabel("Lozinka", { exact: true }).fill(PASSWORD);
    await invited.getByLabel("Ponovite lozinku").fill(PASSWORD);
    await invited.getByRole("button", { name: "Izradi račun" }).click();
    await expect(invited).toHaveURL(/\/zaposlenik$/);

    // The link works once.
    const secondContext = await browser.newContext();
    const second = await secondContext.newPage();
    await second.goto(link);
    await expect(second.getByText("Ova je pozivnica već iskorištena")).toBeVisible();
    await secondContext.close();

    // A session opened over the API before the deactivation, to check it afterwards.
    const api = await apiSignIn(email, PASSWORD);
    const before = await api.from("profiles").select("role, status");
    expect(before.data).toEqual([{ role: "employee", status: "active" }]);

    // The owner deactivates the account.
    await owner.reload();
    const row = owner
      .getByRole("listitem")
      .filter({ hasText: email })
      .filter({ hasText: "Zaposlenik" })
      .first();
    await row.getByRole("button", { name: "Deaktiviraj" }).click();
    await owner
      .getByRole("dialog", { name: `Deaktivirati račun ${name}?` })
      .getByRole("button", { name: "Deaktiviraj račun" })
      .click();
    await expect(owner.getByText("Račun je deaktiviran.")).toBeVisible();

    // The employee's open session: the next click leads out.
    await mainNav(invited).getByRole("link", { name: "Profil" }).click();
    await expect(invited).toHaveURL(/\/pristup-onemogucen$/);
    await expect(invited.getByText("Vaš je račun isključen")).toBeVisible();

    // And the API session opened earlier now reads only its own status.
    const after = await api.from("profiles").select("role, status");
    expect(after.data).toEqual([{ role: "employee", status: "deactivated" }]);
    const notifications = await api.from("notifications").select("id");
    expect(notifications.data ?? []).toHaveLength(0);

    // Reactivated: back in.
    await owner
      .getByRole("listitem")
      .filter({ hasText: email })
      .filter({ hasText: "Deaktiviran" })
      .getByRole("button", { name: "Aktiviraj" })
      .click();
    await expect(owner.getByText("Račun je ponovno aktivan.")).toBeVisible();
    await invited.goto("/");
    await expect(invited).toHaveURL(/\/zaposlenik$/);

    await invitedContext.close();
    await ownerContext.close();
  });

  test.describe("managing an invitation", () => {
    test.use({ storageState: authFile("owner") });

    test("a new link replaces the old one, and a revoked invitation stops working", async ({
      browser,
      page,
    }, testInfo) => {
      const email = uniqueEmail("obnova", testInfo);
      const name = `Računovodstvo Obnova ${testInfo.project.name} ${Date.now() % 100000}`;
      const form = page.getByRole("dialog", { name: "Pozovi korisnika" });
      const linkDialog = page.getByRole("dialog", { name: "Pozivnica je spremna" });
      const rows = page.getByRole("listitem").filter({ hasText: email });

      /** Invites the address through the dialog and gives back the link that is shown. */
      async function invite(): Promise<string> {
        await page.getByRole("button", { name: "Pozovi korisnika" }).click();
        await form.getByLabel("Uloga").selectOption({ label: "Računovodstvo" });
        await form.getByLabel("Ime i prezime").fill(name);
        await form.getByLabel("E-pošta").fill(email);
        await form.getByRole("button", { name: "Izradi pozivnicu" }).click();
        const link = await linkDialog.getByLabel("Poveznica").inputValue();
        expect(link).toMatch(/\/pozivnica\/[A-Za-z0-9_-]{43}$/);
        await linkDialog.getByRole("button", { name: "Gotovo" }).click();
        return link;
      }

      await page.goto("/vlasnik/korisnici");

      // Someone who already has an account cannot be invited; the reason is in the dialog.
      await page.getByRole("button", { name: "Pozovi korisnika" }).click();
      await form.getByLabel("Ime i prezime").fill(name);
      await form.getByLabel("E-pošta").fill(DEMO_ACCOUNTS.employee.email);
      await form.getByRole("button", { name: "Izradi pozivnicu" }).click();
      await expect(form.getByRole("alert").filter({ hasText: "već postoji" })).toBeVisible();
      await form.getByRole("button", { name: "Odustani" }).click();

      const firstLink = await invite();

      // "Nova poveznica": the old link stops working, the new one works.
      await rows.getByRole("button", { name: "Nova poveznica" }).click();
      const secondLink = await linkDialog.getByLabel("Poveznica").inputValue();
      expect(secondLink).not.toBe(firstLink);
      await linkDialog.getByRole("button", { name: "Gotovo" }).click();

      const visitorContext = await browser.newContext({
        storageState: { cookies: [], origins: [] },
      });
      const visitor = await visitorContext.newPage();
      await visitor.goto(firstLink);
      await expect(
        visitor.getByRole("heading", { level: 1, name: "Pozivnica ne vrijedi" }),
      ).toBeVisible();
      await visitor.goto(secondLink);
      await expect(
        visitor.getByRole("heading", { level: 1, name: `Dobro došli, ${name}` }),
      ).toBeVisible();
      await expect(visitor.getByText("Uloga: Računovodstvo")).toBeVisible();

      // "Opozovi": the link that was sent is dead.
      await rows.getByRole("button", { name: "Opozovi" }).click();
      await page
        .getByRole("dialog", { name: `Opozvati pozivnicu za ${name}?` })
        .getByRole("button", { name: "Opozovi pozivnicu" })
        .click();
      await expect(page.getByText("Pozivnica je opozvana.")).toBeVisible();
      await expect(rows).toContainText("Opozvana");
      await expect(rows.getByRole("button", { name: "Nova poveznica" })).toHaveCount(0);
      await visitor.reload();
      await expect(visitor.getByText("Ova je pozivnica opozvana")).toBeVisible();
      await expect(visitor.getByRole("button", { name: "Izradi račun" })).toHaveCount(0);

      // Inviting the same address again is allowed, and only the newest invitation is open.
      const thirdLink = await invite();
      const fourthLink = await invite();
      await expect(rows).toHaveCount(3);
      await expect(rows.filter({ hasText: "Aktivna" })).toHaveCount(1);
      await visitor.goto(thirdLink);
      await expect(visitor.getByText("Ova je pozivnica opozvana")).toBeVisible();
      await visitor.goto(fourthLink);
      await expect(
        visitor.getByRole("heading", { level: 1, name: `Dobro došli, ${name}` }),
      ).toBeVisible();
      await visitorContext.close();
    });
  });

  test("an invitation link that was never issued is refused", async ({ page }) => {
    await page.goto(`/pozivnica/${"A".repeat(43)}`);
    await expect(
      page.getByRole("heading", { level: 1, name: "Pozivnica ne vrijedi" }),
    ).toBeVisible();
    await page.goto("/pozivnica/kratko");
    await expect(page.getByText("Poveznica nije ispravna")).toBeVisible();
  });
});

test.describe("clinics and dentists", () => {
  test.use({ storageState: authFile("owner") });

  test("the owner adds a clinic and a dentist without a login, edits and deactivates; the account comes from the administrator", async ({
    page,
  }, testInfo) => {
    const clinicName = `Ordinacija Test ${testInfo.project.name} ${Date.now() % 100000}`;
    const dentistName = `Doktor Bez Računa ${Date.now() % 100000}`;

    await page.goto("/vlasnik/ordinacije");
    await page.getByRole("button", { name: "Nova ordinacija" }).click();
    const clinicDialog = page.getByRole("dialog", { name: "Nova ordinacija" });
    await clinicDialog.getByLabel("Naziv ordinacije").fill(clinicName);
    // Eleven digits, but the check digit is wrong.
    await clinicDialog.getByLabel("OIB").fill("12345678901");
    await clinicDialog.getByRole("button", { name: "Spremi" }).click();
    await expect(clinicDialog.getByText(/^Ovaj broj nije ispravan OIB/)).toBeVisible();
    await clinicDialog.getByLabel("OIB").fill("12345678903");
    await clinicDialog.getByRole("button", { name: "Spremi" }).click();
    await expect(page.getByText("Ordinacija je dodana.")).toBeVisible();

    await page.getByRole("link", { name: new RegExp(clinicName) }).click();
    await expect(page.getByRole("heading", { level: 1, name: clinicName })).toBeVisible();
    await expect(page.getByText("12345678903")).toBeVisible();
    await expect(page.getByText("U ovoj ordinaciji još nema doktora.")).toBeVisible();

    // A dentist who has no login (D13).
    await page.getByRole("button", { name: "Dodaj doktora" }).click();
    const dentistDialog = page.getByRole("dialog", { name: "Dodaj doktora" });
    await dentistDialog.getByLabel("Ime i prezime").fill(dentistName);
    await dentistDialog.getByRole("button", { name: "Spremi" }).click();
    await expect(page.getByText("Doktor je dodan.")).toBeVisible();
    const dentist = page.getByRole("listitem").filter({ hasText: dentistName });
    await expect(dentist).toContainText("Bez računa");

    await dentist.getByRole("button", { name: "Uredi" }).click();
    const editDialog = page.getByRole("dialog", { name: "Uredi doktora" });
    await editDialog.getByLabel("Telefon").fill("091 000 111");
    await editDialog.getByRole("button", { name: "Spremi" }).click();
    await expect(dentist).toContainText("091 000 111");

    // The laboratory writes the doctor down and gives no sign-in: every account of a
    // doctor comes from the system administrator, and the page says where to ask.
    await expect(
      page.getByText(/^Doktor ovdje ne dobiva račun za prijavu\. Račun mu otvara administrator/),
    ).toBeVisible();
    await expect(dentist.getByRole("button", { name: /Pozovi/ })).toHaveCount(0);
    // The same from a script, with the ids the page knows.
    const clinicId = page.url().split("/").pop() as string;
    const owner = await apiSignIn(DEMO_ACCOUNTS.owner.email, DEMO_PASSWORD);
    const record = await owner
      .from("dentists")
      .select("id")
      .eq("clinic_id", clinicId)
      .eq("full_name", dentistName)
      .single();
    expect(record.error).toBeNull();
    const email = uniqueEmail("doktor.evidencija", testInfo);
    // The hash of a link's secret, as the application would send it.
    const tokenHash = randomBytes(32).toString("hex");
    const refused = await owner.rpc("create_invitation", {
      p_email: email,
      p_role: "dentist",
      p_full_name: dentistName,
      p_token_hash: tokenHash,
      p_clinic_id: clinicId,
      p_dentist_id: record.data?.id as string,
    });
    expect(refused.error?.message).toBe("dentist_account_by_admin");

    // The administrator gives that very record its account: the invitation names the
    // clinic and the doctor the laboratory wrote down, so there is one doctor, not two.
    const administrator = await apiSignIn(DEMO_ADMIN.email, DEMO_PASSWORD);
    const invited = await administrator.rpc("create_invitation", {
      p_email: email,
      p_role: "dentist",
      p_full_name: dentistName,
      p_token_hash: tokenHash,
      p_clinic_id: clinicId,
      p_dentist_id: record.data?.id as string,
    });
    expect(invited.error).toBeNull();
    // The invitation is the administrator's: the owner's list does not hold it, and the
    // owner's script gets no new link for it. The page says who gives such accounts.
    await page.goto("/vlasnik/korisnici");
    await expect(page.getByText(/Račune doktora otvara administrator sustava\.$/)).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "Pozivnice" })).toBeVisible();
    await expect(page.getByText(email)).toHaveCount(0);
    const renewed = await owner.rpc("renew_invitation", {
      p_invitation_id: invited.data as string,
      p_token_hash: randomBytes(32).toString("hex"),
    });
    expect(renewed.error?.message).toBe("invitation_closed");

    // The doctor accepts, the way the invitation page does it.
    const server = adminClient(supabaseUrl, secretKey);
    const login = await server.auth.admin.createUser({
      email,
      password: PASSWORD,
      email_confirm: true,
      app_metadata: { onboarding: "invitation" },
    });
    expect(login.error).toBeNull();
    const accepted = await server.rpc("redeem_invitation", {
      p_token_hash: tokenHash,
      p_user_id: login.data.user?.id as string,
    });
    expect(accepted.error).toBeNull();

    // On the laboratory's list it is the same doctor, now with an account.
    await page.goto(`/vlasnik/ordinacije/${clinicId}`);
    await expect(page.getByRole("heading", { level: 1, name: clinicName })).toBeVisible();
    await expect(dentist).toHaveCount(1);
    await expect(dentist).toContainText("Ima račun");

    await dentist.getByRole("button", { name: "Deaktiviraj" }).click();
    await page
      .getByRole("dialog", { name: `Deaktivirati doktora ${dentistName}?` })
      .getByRole("button", { name: "Deaktiviraj doktora" })
      .click();
    await expect(dentist).toContainText("Neaktivan");

    await page.getByRole("button", { name: "Deaktiviraj ordinaciju" }).click();
    await page
      .getByRole("dialog", { name: `Deaktivirati ordinaciju ${clinicName}?` })
      .getByRole("button", { name: "Deaktiviraj ordinaciju" })
      .click();
    await expect(page.getByText("Ordinacija je deaktivirana.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Aktiviraj ordinaciju" })).toBeVisible();
  });

  test("an address that is not a clinic shows the not-found page", async ({ page }) => {
    await page.goto("/vlasnik/ordinacije/nije-ordinacija");
    await expect(page.getByText("Stranica ne postoji")).toBeVisible();
  });
});

test.describe("password, profile and log-out", () => {
  test("a forgotten password is replaced through the link in the e-mail", async ({
    page,
  }, testInfo) => {
    const email = uniqueEmail("zaboravni", testInfo);
    const signUp = await apiClient().auth.signUp({
      email,
      password: PASSWORD,
      options: { data: { full_name: "Doktor Zaboravni", clinic_name: "Ordinacija Zaboravna" } },
    });
    expect(signUp.error).toBeNull();

    await page.goto("/zaboravljena-lozinka");
    await page.getByLabel("E-pošta").fill(email);
    await page.getByRole("button", { name: "Pošalji poveznicu" }).click();
    await expect(page.getByText("Ako račun s tom e-poštom postoji")).toBeVisible();

    const link = await latestRecoveryLink(email);
    await page.goto(link);
    // Opening the link does not spend it; pressing the button does.
    await page.getByRole("button", { name: "Nastavi" }).click();
    await expect(page).toHaveURL(/\/nova-lozinka$/);

    const newPassword = "Sasvim-nova-lozinka-9";
    await page.getByLabel("Nova lozinka").fill(newPassword);
    await page.getByLabel("Ponovite lozinku").fill(newPassword);
    await page.getByRole("button", { name: "Spremi lozinku" }).click();
    await expect(page).toHaveURL(/\/ceka-odobrenje$/);

    await page.getByRole("button", { name: "Odjavi se" }).click();
    await expect(page).toHaveURL(/\/prijava$/);

    await signIn(page, email, PASSWORD);
    await expect(alertWith(page, "E-pošta ili lozinka nisu točni")).toBeVisible();
    await signIn(page, email, newPassword);
    await expect(page).toHaveURL(/\/ceka-odobrenje$/);

    // The link is single-use.
    await page.getByRole("button", { name: "Odjavi se" }).click();
    await page.goto(link);
    await page.getByRole("button", { name: "Nastavi" }).click();
    await expect(alertWith(page, "Poveznica nije ispravna ili je istekla")).toBeVisible();
  });

  test("asking for a reset of an unknown address gives the same answer", async ({ page }) => {
    await page.goto("/zaboravljena-lozinka");
    await page.getByLabel("E-pošta").fill("nitko.takav@lab.test");
    await page.getByRole("button", { name: "Pošalji poveznicu" }).click();
    await expect(page.getByText("Ako račun s tom e-poštom postoji")).toBeVisible();
  });

  test.describe("signed in", () => {
    test.use({ storageState: authFile("accountant") });

    test("a user changes their own phone; the password needs the current one", async ({ page }) => {
      const phone = `091 ${String(Date.now() % 1000000).padStart(6, "0")}`;
      await page.goto("/racunovodstvo/profil");
      await expect(page.getByText(DEMO_ACCOUNTS.accountant.email)).toBeVisible();
      await page.getByLabel("Telefon").fill(phone);
      await page.getByRole("button", { name: "Spremi", exact: true }).click();
      await expect(page.getByText("Podaci su spremljeni.")).toBeVisible();
      await page.reload();
      await expect(page.getByLabel("Telefon")).toHaveValue(phone);

      await page.getByLabel("Trenutačna lozinka").fill("nije-moja-lozinka");
      await page.getByLabel("Nova lozinka").fill("Neka-druga-lozinka-3");
      await page.getByLabel("Ponovite lozinku").fill("Neka-druga-lozinka-3");
      await page.getByRole("button", { name: "Spremi lozinku" }).click();
      await expect(page.getByText("Trenutačna lozinka nije točna.")).toBeVisible();
    });
  });

  test("logging out ends the session on this device", async ({ page }) => {
    await signIn(page, DEMO_ACCOUNTS.dentist.email, DEMO_PASSWORD);
    await passSecondStepOnScreen(page, DEMO_ACCOUNTS.dentist.email);
    await expect(page).toHaveURL(/\/doktor$/);
    await page.goto("/doktor/profil");
    await page.getByRole("main").getByRole("button", { name: "Odjavi se" }).click();
    await expect(page).toHaveURL(/\/prijava$/);

    await page.goto("/doktor");
    await expect(page).toHaveURL(/\/prijava\?next=%2Fdoktor$/);
  });
});
