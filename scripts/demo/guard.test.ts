import { describe, expect, it } from "vitest";
import { DEMO_ACCOUNTS, DEMO_PARTNER, DEMO_VIEWER } from "../lite/config.mjs";
import { isLocalAddress, notDemoLogins, projectRefOf, refusal } from "./guard.mjs";
import { DEMO_CLINICS, DEMO_EMAIL_DOMAIN, DEMO_EMPLOYEES, demoPdf, demoStl } from "./seed.mjs";

const REF = "abcdefghijklmnopqrst";
const URL_OF_PROJECT = `https://${REF}.supabase.co`;
const demoUsers = [{ email: "vlasnik@lab.test" }, { email: "Ana@LAB.test" }];

describe("the guard of the demo reset", () => {
  it("reads the project from a hosted address and nothing from any other", () => {
    expect(projectRefOf(URL_OF_PROJECT)).toBe(REF);
    expect(projectRefOf("http://127.0.0.1:54421")).toBeNull();
    expect(projectRefOf("https://example.com")).toBeNull();
    expect(projectRefOf("https://abc.supabase.co.example.com")).toBeNull();
    expect(projectRefOf("not an address")).toBeNull();
  });

  it("knows this computer", () => {
    expect(isLocalAddress("http://127.0.0.1:54421")).toBe(true);
    expect(isLocalAddress("http://localhost:54321")).toBe(true);
    expect(isLocalAddress(URL_OF_PROJECT)).toBe(false);
    expect(isLocalAddress("")).toBe(false);
  });

  it("counts every login that is not a demo address, also one without an address", () => {
    expect(notDemoLogins(demoUsers)).toEqual([]);
    expect(
      notDemoLogins([
        ...demoUsers,
        { email: "netko@primjer.hr" },
        { email: null },
        {},
        { email: "lab.test@primjer.hr" },
        { email: "netko@lab.test.hr" },
      ]),
    ).toHaveLength(5);
  });

  it("allows a project that holds demo logins only, or none", () => {
    expect(refusal({ url: URL_OF_PROJECT, linkedRef: `${REF}\n`, users: demoUsers })).toBeNull();
    expect(refusal({ url: URL_OF_PROJECT, linkedRef: REF, users: [] })).toBeNull();
  });

  it("refuses a project with one real login, whatever else it holds", () => {
    const answer = refusal({
      url: URL_OF_PROJECT,
      linkedRef: REF,
      users: [...demoUsers, { email: "vlasnik@pravi-laboratorij.hr" }],
    });
    expect(answer).toContain("1 login that is not a demo account");
    expect(answer).toContain("Nothing was changed.");
  });

  it("refuses when the CLI is linked to another project, or to none", () => {
    expect(
      refusal({ url: URL_OF_PROJECT, linkedRef: "zyxwvutsrqponmlkjihg", users: [] }),
    ).toContain("They must be the same project.");
    expect(refusal({ url: URL_OF_PROJECT, linkedRef: null, users: [] })).toContain("not linked");
  });

  it("sends the local stack to `npm run demo` and refuses an address it does not know", () => {
    expect(refusal({ url: "http://127.0.0.1:54421", linkedRef: REF, users: [] })).toContain(
      "npm run demo",
    );
    expect(refusal({ url: "https://example.com", linkedRef: REF, users: [] })).toContain(
      "is not a Supabase project",
    );
  });
});

describe("the demo data", () => {
  it("has only addresses that cannot exist", () => {
    const emails = [
      ...Object.values(DEMO_ACCOUNTS).map((account) => account.email),
      DEMO_PARTNER.contact.email,
      DEMO_VIEWER.email,
      ...DEMO_EMPLOYEES.map((person) => person.email),
      ...DEMO_CLINICS.flatMap((clinic) => clinic.dentists.map((person) => person.email)),
    ];
    expect(emails.length).toBeGreaterThanOrEqual(12);
    for (const email of emails) expect(email.endsWith(DEMO_EMAIL_DOMAIN), email).toBe(true);
    expect(new Set(emails).size).toBe(emails.length);
  });

  it("makes a PDF whose table of contents points at its objects", () => {
    const pdf = demoPdf("DEMO - izmišljeni račun (R-1)").toString("latin1");
    expect(pdf.startsWith("%PDF-1.4\n")).toBe(true);
    expect(pdf.endsWith("%%EOF\n")).toBe(true);
    // Brackets are escaped and letters outside ASCII replaced: the text cannot break the file.
    expect(pdf).toContain("(DEMO - izmi?ljeni ra?un \\(R-1\\)) Tj");
    const start = Number(/startxref\n(\d+)\n/.exec(pdf)?.[1]);
    expect(pdf.slice(start, start + 4)).toBe("xref");
    const offsets = [...pdf.matchAll(/\n(\d{10}) 00000 n /g)].map((match) => Number(match[1]));
    expect(offsets).toHaveLength(5);
    offsets.forEach((offset, index) => {
      expect(pdf.slice(offset, offset + 7)).toBe(`${index + 1} 0 obj`);
    });
  });

  it("makes an STL file of four triangles that says it is a demo", () => {
    const stl = demoStl().toString();
    expect(stl.startsWith("solid demo_piramida")).toBe(true);
    expect(stl.match(/facet normal/g)).toHaveLength(4);
    expect(stl.trimEnd().endsWith("endsolid demo_piramida")).toBe(true);
  });
});
