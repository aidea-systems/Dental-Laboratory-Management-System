import { describe, expect, it } from "vitest";
import { OWNER_SECOND_STEP } from "./second-step-switch";
import {
  BLOCKED_PATH,
  homePathFor,
  isPublicPath,
  isSignedOutOnlyPath,
  PENDING_PATH,
  ROLE_HOME,
  safeNextPath,
  hasSecondStep,
  needsSecondStep,
  SECOND_STEP_PATH,
  type AccountStatus,
  type UserRole,
} from "./routes";

const ROLES: UserRole[] = ["owner", "employee", "dentist", "accountant", "admin"];
/** The accounts that sign in in two steps: the owner, the administrator and a dentist. */
const TWO_STEP: UserRole[] = ["owner", "admin", "dentist"];

describe("homePathFor", () => {
  it("sends each active role to its own area", () => {
    expect(homePathFor({ role: "owner", status: "active", secondStep: true })).toBe("/vlasnik");
    expect(homePathFor({ role: "employee", status: "active", secondStep: false })).toBe(
      "/zaposlenik",
    );
    expect(homePathFor({ role: "dentist", status: "active", secondStep: true })).toBe("/doktor");
    expect(homePathFor({ role: "accountant", status: "active", secondStep: false })).toBe(
      "/racunovodstvo",
    );
    expect(homePathFor({ role: "admin", status: "active", secondStep: true })).toBe("/admin");
    expect(new Set(Object.values(ROLE_HOME)).size).toBe(ROLES.length);
  });

  it("never sends an account that is not active into a role's area, whatever its role", () => {
    for (const role of ROLES) {
      for (const secondStep of [false, true]) {
        expect(homePathFor({ role, status: "pending", secondStep })).toBe(PENDING_PATH);
        for (const status of ["rejected", "deactivated"] satisfies AccountStatus[]) {
          expect(homePathFor({ role, status, secondStep })).toBe(BLOCKED_PATH);
        }
      }
    }
  });

  it("while the second step is off, sends the owner with the password home", () => {
    if (OWNER_SECOND_STEP) return;
    expect(needsSecondStep({ role: "owner", status: "active", secondStep: false })).toBe(false);
    expect(homePathFor({ role: "owner", status: "active", secondStep: false })).toBe(
      ROLE_HOME.owner,
    );
  });

  it("sends an owner who has only typed the password to the second step, and nobody else", () => {
    // The rule when the switch is on (lib/auth/second-step-switch.ts).
    if (!OWNER_SECOND_STEP) return;
    for (const role of TWO_STEP) {
      expect(homePathFor({ role, status: "active", secondStep: false })).toBe(SECOND_STEP_PATH);
      // One who is not active is told so; the second step is not offered at all.
      expect(needsSecondStep({ role, status: "deactivated", secondStep: false })).toBe(false);
      expect(needsSecondStep({ role, status: "active", secondStep: true })).toBe(false);
    }
    for (const role of ROLES.filter((each) => !TWO_STEP.includes(each))) {
      expect(needsSecondStep({ role, status: "active", secondStep: false })).toBe(false);
      expect(homePathFor({ role, status: "active", secondStep: false })).toBe(ROLE_HOME[role]);
    }
  });

  it("asks no second step of the demo's visitor, whose account everybody shares", () => {
    const visitor = { role: "owner", status: "active", secondStep: false, viewOnly: true } as const;
    expect(hasSecondStep(visitor)).toBe(false);
    expect(needsSecondStep(visitor)).toBe(false);
    expect(homePathFor(visitor)).toBe(ROLE_HOME.owner);
    // The mark changes nothing for anybody else's rule.
    expect(hasSecondStep({ role: "owner", viewOnly: false })).toBe(OWNER_SECOND_STEP);
    expect(hasSecondStep({ role: "dentist" })).toBe(OWNER_SECOND_STEP);
    expect(hasSecondStep({ role: "employee" })).toBe(false);
    expect(hasSecondStep({ role: "accountant" })).toBe(false);
  });
});

describe("isPublicPath", () => {
  it("lets signed-out visitors reach only the website and the sign-in pages", () => {
    for (const path of [
      // The public website, and what tells a search engine that it is the only page.
      "/",
      "/robots.txt",
      "/prijava",
      "/zaboravljena-lozinka",
      "/pozivnica/abc",
      "/auth/confirm",
      "/odjava",
    ]) {
      expect(isPublicPath(path), path).toBe(true);
    }
  });

  it("treats everything else as needing a session", () => {
    for (const path of [
      // Nobody registers by themselves any more: the page is gone, and its address is
      // like any other that does not exist.
      "/registracija",
      // Where a signed-in person is sent on to their home.
      "/ulaz",
      "/admin",
      "/admin/ordinacije",
      "/robots.txt/x",
      "/vlasnik",
      "/vlasnik/korisnici",
      "/zaposlenik",
      "/doktor",
      "/racunovodstvo",
      "/ceka-odobrenje",
      "/pristup-onemogucen",
      "/nova-lozinka",
      "/api/obavijesti/broj",
      // A name that merely starts like a public one is not public.
      "/prijava-vlasnik",
      "/auth",
      "/auth/confirmx",
    ]) {
      expect(isPublicPath(path), path).toBe(false);
    }
  });
});

describe("isSignedOutOnlyPath", () => {
  it("covers the pages a signed-in user has no use for", () => {
    expect(isSignedOutOnlyPath("/prijava")).toBe(true);
    expect(isSignedOutOnlyPath("/registracija")).toBe(false);
    expect(isSignedOutOnlyPath("/zaboravljena-lozinka")).toBe(true);
    // An invitation or a reset link must still open while someone else is signed in.
    expect(isSignedOutOnlyPath("/pozivnica/abc")).toBe(false);
    expect(isSignedOutOnlyPath("/auth/confirm")).toBe(false);
  });
});

describe("safeNextPath", () => {
  it("keeps a path inside the application, with its query", () => {
    expect(safeNextPath("/vlasnik/korisnici")).toBe("/vlasnik/korisnici");
    expect(safeNextPath("/vlasnik/ordinacije?stranica=2")).toBe("/vlasnik/ordinacije?stranica=2");
    expect(safeNextPath("/a/../vlasnik")).toBe("/vlasnik");
    expect(safeNextPath("/vlasnik#dio")).toBe("/vlasnik");
  });

  it("refuses anything that could lead to another site", () => {
    for (const value of [
      null,
      undefined,
      "",
      "vlasnik",
      "https://example.com/kradja",
      "//example.com/kradja",
      "/\\example.com",
      "\\\\example.com",
      // Browsers drop tabs and line breaks inside an address, which would leave "//example.com".
      "/\t/example.com",
      "/\n/example.com",
      "javascript:alert(1)",
      "data:text/html,x",
    ]) {
      expect(safeNextPath(value), JSON.stringify(value)).toBeNull();
    }
  });
});
