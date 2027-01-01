// Fixed values for the Docker-free local stack. None of these is a secret: the stack
// listens on this computer only, holds invented data and forgets everything when stopped.

// LITE_PORT moves the stack of the browser tests to another port (with PORT for the
// application), so that they can run beside an `npm run local` that holds the usual two.
export const LITE_PORT = Number(process.env.LITE_PORT) || 54421;
export const LITE_URL = `http://127.0.0.1:${LITE_PORT}`;
export const LITE_PUBLISHABLE_KEY = "sb_publishable_lite_local_only";
export const LITE_SECRET_KEY = "sb_secret_lite_local_only";
export const LITE_JWT_SECRET = "lite-stack-jwt-secret-for-local-use-only-0123456789";

/** Invented accounts created by `npm run lite` and by the end-to-end tests. */
export const DEMO_PASSWORD = "Demo-lozinka-1";
export const DEMO_CLINIC = "Ordinacija Demo";
export const DEMO_ACCOUNTS = {
  owner: { email: "vlasnik@lab.test", fullName: "Vlasnik Demo" },
  employee: { email: "zaposlenik@lab.test", fullName: "Zaposlenik Demo" },
  accountant: { email: "racunovodstvo@lab.test", fullName: "Računovodstvo Demo" },
  dentist: { email: "doktor@lab.test", fullName: "Doktor Demo" },
  pending: { email: "ceka@lab.test", fullName: "Doktor Čeka", clinicName: "Ordinacija Na Čekanju" },
};

/**
 * The partner laboratory of the full demo (`scripts/demo/seed.mjs`): another laboratory
 * that orders work here, and its contact person. Invented, like everything else.
 */
export const DEMO_PARTNER = {
  name: "Laboratorij Partner Demo",
  contact: { key: "partner", email: "partner@lab.test", fullName: "Partner Demo" },
};

/**
 * The visitor of the demo (the owner, 2026-12-30: the partner laboratory's button "Demo"):
 * an owner that reads and can change nothing (20270118100000_demo_viewer.sql). Everybody
 * who presses the button shares this one login.
 */
export const DEMO_VIEWER = { email: "gost@lab.test", fullName: "Gost Demo" };

/**
 * The system administrator of the LOCAL stack and of the browser tests (the owner,
 * 2026-12-31: a role that manages accounts and reads nothing of a laboratory). Never made
 * on a hosted project: there the administrator is a real person, made by
 * `npm run setup:admin` with a password nobody else knows.
 */
export const DEMO_ADMIN = { email: "admin@lab.test", fullName: "Administrator Demo" };

/**
 * The name of the first laboratory. A hosted project that held its demo before the
 * platform held laboratories got its laboratory from a migration, named as its invoices
 * name it, which is this. A database made from nothing has no invoices yet, so the same
 * migration calls the laboratory "Laboratorij": on the LOCAL stack the invented
 * administrator renames it, so that both demos read the same.
 */
export const DEMO_LABORATORY = "Zubotehnički laboratorij Demo";

/**
 * A second laboratory of the LOCAL stack and of the browser tests (the owner,
 * 2026-12-31: the platform holds many laboratories). It is empty, has an owner of its
 * own, and is there from the start, so that everything is tried in a platform with more
 * than one laboratory. The invented administrator makes it, through the application's
 * own function, so it is never made on a hosted project.
 */
export const DEMO_SECOND_LABORATORY = {
  name: "Laboratorij Drugi",
  owner: { email: "vlasnik2@lab.test", fullName: "Vlasnik Drugi" },
};

/**
 * A partner laboratory on the free tier, in the full demo on this computer only
 * (`npm run local`, `npm run demo`): the invented administrator opens it as the page
 * "Laboratoriji" does, with "Paket" set to the free one. It has a clinic of its own with
 * a doctor, and three jobs, one at each of the first three statuses and one delivered.
 * The browser tests do not get it: each makes a free laboratory of its own.
 */
export const DEMO_FREE_LABORATORY = {
  name: "Laboratorij Besplatni",
  owner: { email: "besplatni@lab.test", fullName: "Vlasnik Besplatni" },
  clinic: "Ordinacija Uzorak",
  dentist: { email: "uzorak@lab.test", fullName: "Doktor Uzorak" },
};

/**
 * Invented work types and templates, so a job can be created right after `npm run lite`.
 * The stage lists are the two examples of SRS 6.1; a real laboratory enters its own.
 */
export const DEMO_CATALOGUE = {
  workTypes: ["Krunica", "Most", "All-on-4"],
  templates: [
    {
      name: "Krunica",
      description: "Jedna krunica",
      stages: [
        { name: "Priprema slučaja" },
        { name: "Dizajn" },
        { name: "Izrada" },
        { name: "Završna obrada" },
        { name: "Kontrola kvalitete" },
        { name: "Spremno za isporuku" },
      ],
    },
    {
      name: "All-on-4",
      description: "Rad na četiri implantata, s probom prototipa",
      stages: [
        { name: "Priprema slučaja" },
        { name: "Digitalno planiranje" },
        { name: "Dizajn" },
        { name: "Izrada prototipa" },
        { name: "Odobrenje prototipa", kind: "prototype_approval" },
        { name: "Završna izrada" },
        { name: "Završna obrada" },
        { name: "Kontrola kvalitete" },
        { name: "Spremno za isporuku" },
      ],
    },
  ],
};
