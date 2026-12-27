// Fixed values for the Docker-free local stack. None of these is a secret: the stack
// listens on this computer only, holds invented data and forgets everything when stopped.

export const LITE_PORT = 54421;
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
