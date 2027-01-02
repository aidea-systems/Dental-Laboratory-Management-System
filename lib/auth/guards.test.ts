import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ROLE_HOME, type UserRole } from "./routes";
import { FULL_TIER_AREAS, LOCKED_PATH } from "./tiers";

// Standing guards, read from the source files themselves.
//
// A layout does not run again when a user moves between pages, so the role is checked at
// the top of EVERY page and EVERY Server Action. This test fails as soon as someone adds a
// page or an action and forgets the check. (The database refuses the data regardless, but
// a page that renders for the wrong role is still a fault.)

const root = path.resolve(__dirname, "..", "..");

function filesUnder(directory: string, matches: (name: string) => boolean): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) found.push(...filesUnder(full, matches));
    else if (matches(entry.name)) found.push(full);
  }
  return found;
}

const relative = (file: string) => path.relative(root, file).replaceAll("\\", "/");
const ROLES = Object.keys(ROLE_HOME) as UserRole[];

describe("role areas", () => {
  for (const role of ROLES) {
    const area = path.join(root, "app", ROLE_HOME[role].slice(1));

    it(`every page under ${ROLE_HOME[role]} asks for the ${role} role, and no other`, () => {
      const pages = filesUnder(area, (name) => name === "page.tsx");
      expect(pages.length).toBeGreaterThan(0);
      for (const page of pages) {
        const source = readFileSync(page, "utf8");
        const asked = [...source.matchAll(/requireRole\(\s*"([a-z]+)"\s*\)/g)].map((m) => m[1]);
        expect(asked, relative(page)).toEqual([role]);
      }
    });

    it(`no page under ${ROLE_HOME[role]} waits for anything but its address before the check`, () => {
      // A page may start its reads before the check (`begin`, `beginAs`, a `preload…`),
      // so that they travel together. It may not wait for one: what was read is looked
      // at only after the role is known. `io()` reads nothing: it says "not before
      // somebody asks for the page", for a page that looks at the clock.
      for (const page of filesUnder(area, (name) => name === "page.tsx")) {
        const source = readFileSync(page, "utf8");
        const body = source.slice(source.indexOf("export default async function"));
        const check = body.indexOf("await requireRole(");
        expect(check, relative(page)).toBeGreaterThan(-1);
        const awaited = [...body.slice(0, check).matchAll(/\bawait\s+([\w$.]+)/g)].map(
          (match) => match[1],
        );
        expect(
          awaited.filter((name) => name !== "params" && name !== "searchParams" && name !== "io"),
          relative(page),
        ).toEqual([]);

        // The check waits for the request (`io()`) before anything else. A page that
        // looks at the clock above its check has to say so itself, or Next.js stops
        // preparing the page ahead of a click with an error.
        const head = body.slice(0, check);
        const clock = head.search(/todayInZagreb\(|new Date\(\)|Date\.now\(/);
        if (clock > -1) expect(head.slice(0, clock), relative(page)).toContain("await io()");
      }
    });

    it(`the layout of ${ROLE_HOME[role]} is the ${role} shell`, () => {
      const source = readFileSync(path.join(area, "layout.tsx"), "utf8");
      expect(source).toContain(`<RoleShell role="${role}">`);
    });

    it(`route handlers under ${ROLE_HOME[role]} would need the same check`, () => {
      // None exist in Phase 1. When one is added, extend this test to read it.
      expect(filesUnder(area, (name) => name === "route.ts")).toEqual([]);
    });
  }
});

describe("the pages of the full tier", () => {
  // The owner of a free laboratory sees the items of the paid parts locked. A locked
  // item is not a wall: the address can be typed. So every page of such an area sends a
  // free laboratory's owner to the page that says what the full tier holds. (The
  // database refuses the writes regardless, and a free laboratory has no such rows.)
  const area = path.join(root, "app", "vlasnik");
  const pages = filesUnder(area, (name) => name === "page.tsx");
  const addressOf = (page: string) =>
    `/${relative(page)
      .replace(/^app\//, "")
      .replace(/\/?page\.tsx$/, "")}`;
  const inFullTier = (address: string) =>
    FULL_TIER_AREAS.some((full) => address === full || address.startsWith(`${full}/`));

  it("each area named in the list exists", () => {
    const addresses = pages.map(addressOf);
    for (const full of FULL_TIER_AREAS) {
      expect(
        addresses.some((address) => address === full || address.startsWith(`${full}/`)),
        full,
      ).toBe(true);
    }
  });

  it("a page of the full tier turns a free laboratory away, and no other page does", () => {
    for (const page of pages) {
      const source = readFileSync(page, "utf8");
      expect(source.includes("requireFullTier("), relative(page)).toBe(inFullTier(addressOf(page)));
    }
  });

  it("the page a free laboratory is sent to is not one of them", () => {
    expect(inFullTier(LOCKED_PATH)).toBe(false);
    expect(pages.map(addressOf)).toContain(LOCKED_PATH);
  });
});

describe("server actions", () => {
  // Actions a signed-out visitor must be able to call, each with what protects it instead.
  const PUBLIC_ACTIONS: Record<string, string> = {
    signInAction: "checks e-mail and password",
    forgotPasswordAction: "same answer whether or not the account exists",
    confirmEmailLinkAction: "needs the one-time code from the e-mail",
    setNewPasswordAction: "needs a verified session; changes only that user's own password",
    acceptInvitationAction: "needs the secret from the invitation link",
    // The partner laboratory's button "Demo": off unless DEMO_VIEWER is "on"; takes nothing
    // from the caller; signs in to one fixed account and closes the session again unless
    // the database says that account's requests are read-only.
    enterDemoAction: "demo only: DEMO_VIEWER, one fixed account that can change nothing",
  };
  // What the owner does before the second step is passed (Phase 10): setting a device
  // up and typing a code. Nothing else may open with the weaker check, which lets in a
  // session that has only the password.
  const BEFORE_SECOND_STEP = ["startSetupAction", "confirmSetupAction", "verifyCodeAction"];
  const GUARD =
    /^\s*(?:const \w+ = )?await (requireRole\("[a-z]+"\)|requireAnyRole\("[a-z]+"(?:, "[a-z]+")+\)|requireActiveUser\(\)|requireOwnerBeforeSecondStep\(\));/;

  // In these features an action is the owner's unless it is named here, with exactly who
  // else may call it. The database decides again for every call (a dentist reaches only
  // the open inquiries of their own clinic); this list is so that opening an action to
  // another role is a decision somebody wrote down.
  const OWNER_FEATURES =
    /features\/(accounts|clinics|connections|corrections|declarations|delivery|export|files|finance|inquiries|invoices|jobs|materials|overview|production|retention|salaries|statements|templates|tiers|work-types)\//;
  const NOT_OWNER_ONLY: Record<string, string> = {
    // A dentist sends, corrects and answers an inquiry (Phase 4).
    submitInquiryAction: 'requireRole("dentist")',
    updateInquiryAction: 'requireRole("dentist")',
    answerInquiryInfoAction: 'requireRole("dentist")',
    // A dentist adds files to an open inquiry, and downloads what the clinic may read.
    startUploadAction: 'requireAnyRole("owner", "dentist")',
    finishUploadAction: 'requireAnyRole("owner", "dentist")',
    cancelUploadAction: 'requireAnyRole("owner", "dentist")',
    getDownloadUrlAction: 'requireAnyRole("owner", "dentist")',
    // An employee takes a stage, or takes it over from a colleague; the owner assigns
    // instead. A stage is completed by the employee who has it, or by the owner (Phase 5).
    // The owner works as well (2027-01-01) and takes a free stage as an employee does.
    takeStageAction: 'requireAnyRole("owner", "employee")',
    // An employee the owner gave the right to creates a job as the owner does; the
    // database says which employee that is.
    createJobAction: 'requireAnyRole("owner", "employee")',
    takeOverStageAction: 'requireRole("employee")',
    completeStageAction: 'requireAnyRole("owner", "employee")',
    // An employee adds a material or a LOT that is missing while completing a stage
    // (Phase 6, D23). Everything else about materials is the owner's.
    addMissingMaterialAction: 'requireRole("employee")',
    addMissingLotAction: 'requireRole("employee")',
    // A dentist approves a prototype and asks for a correction (Phase 7). What the owner
    // enters on a dentist's behalf are other actions, which a dentist cannot call (D15).
    approvePrototypeAction: 'requireRole("dentist")',
    requestCorrectionAction: 'requireRole("dentist")',
    // The accountant downloads the PDF of an invoice (Phase 9, D27). Uploading and
    // correcting are the owner's.
    getInvoiceUrlAction: 'requireAnyRole("owner", "accountant")',
    // The accountant downloads a whole list, a month for example (Phase 12).
    listInvoiceFilesAction: 'requireAnyRole("owner", "accountant")',
    // A dentist downloads an invoice of the clinic, when the laboratory shows them.
    getClinicInvoiceUrlAction: 'requireRole("dentist")',
    createClinicOrderAction: 'requireRole("dentist")',
    getClinicOrderAction: 'requireRole("dentist")',
    // The system administrator manages accounts (2026-12-31), beside the owner: invites,
    // approves, deactivates. The database decides what each of the two may do. It adds a
    // clinic too, for a dentist's account to belong to.
    approveDentistAction: 'requireAnyRole("owner", "admin")',
    rejectDentistAction: 'requireAnyRole("owner", "admin")',
    setUserActiveAction: 'requireAnyRole("owner", "admin")',
    createInvitationAction: 'requireAnyRole("owner", "admin")',
    renewInvitationAction: 'requireAnyRole("owner", "admin")',
    revokeInvitationAction: 'requireAnyRole("owner", "admin")',
    openClinicAction: 'requireRole("admin")',
    // A laboratory and a clinic find each other by code (2026-12-31): an owner types a
    // clinic's code, a doctor a laboratory's; each has a code of its own to replace, and
    // either ends the connection. Whose side a call is on comes from the account. A
    // clinic's own details are its people's to change, and nobody else's.
    connectByCodeAction: 'requireAnyRole("owner", "dentist")',
    replaceCodeAction: 'requireAnyRole("owner", "dentist")',
    endConnectionAction: 'requireAnyRole("owner", "dentist")',
    updateOwnClinicAction: 'requireRole("dentist")',
  };

  const actionFiles = [
    ...filesUnder(path.join(root, "features"), (name) => /\.tsx?$/.test(name)),
    ...filesUnder(path.join(root, "app"), (name) => /\.tsx?$/.test(name)),
    ...filesUnder(path.join(root, "lib"), (name) => /\.tsx?$/.test(name)),
    ...filesUnder(path.join(root, "components"), (name) => /\.tsx?$/.test(name)),
  ].filter((file) => /^\s*["']use server["'];?\s*$/m.test(readFileSync(file, "utf8")));

  it("live only in the feature folders, one file per feature", () => {
    expect(actionFiles.map(relative).sort()).toEqual([
      "features/accounts/actions.ts",
      "features/auth/actions.ts",
      "features/clinics/actions.ts",
      "features/communication/actions.ts",
      "features/connections/actions.ts",
      "features/corrections/actions.ts",
      "features/declarations/actions.ts",
      "features/delivery/actions.ts",
      "features/demo-viewer/actions.ts",
      "features/export/actions.ts",
      "features/files/actions.ts",
      "features/finance/actions.ts",
      "features/inquiries/actions.ts",
      "features/invoices/actions.ts",
      "features/jobs/actions.ts",
      "features/laboratories/actions.ts",
      "features/logos/actions.ts",
      "features/materials/actions.ts",
      "features/notifications/actions.ts",
      "features/overview/actions.ts",
      "features/production/actions.ts",
      "features/retention/actions.ts",
      "features/salaries/actions.ts",
      "features/second-step/actions.ts",
      "features/statements/actions.ts",
      "features/templates/actions.ts",
      "features/tiers/actions.ts",
      "features/work-types/actions.ts",
    ]);
  });

  it("check the user before doing anything else", () => {
    const seen: string[] = [];
    for (const file of actionFiles) {
      const source = readFileSync(file, "utf8");
      // "use server" must open the file: inside a function it would create an inline action
      // this test does not read.
      expect(source.trimStart().startsWith('"use server";'), relative(file)).toBe(true);

      const exported = [...source.matchAll(/^export (?:async )?function (\w+)\(/gm)];
      expect(exported.length, relative(file)).toBeGreaterThan(0);
      // Nothing else may be exported from an action file: every export is callable from
      // the browser.
      const exportLines = source.split("\n").filter((line) => line.startsWith("export "));
      expect(exportLines.length, relative(file)).toBe(exported.length);

      for (const match of exported) {
        const name = match[1] as string;
        seen.push(name);
        if (name in PUBLIC_ACTIONS) continue;

        // The first statement of the body: the line after the signature's closing "{".
        const body = source.slice(match.index).split(/\)(?:: [^{]+)? \{\n/)[1] ?? "";
        const firstLine = body.split("\n")[0] ?? "";
        expect(firstLine, `${relative(file)}: ${name} must start with a role check`).toMatch(GUARD);
        expect(
          firstLine.includes("requireOwnerBeforeSecondStep"),
          `${relative(file)}: ${name} and the weaker check of the second step`,
        ).toBe(BEFORE_SECOND_STEP.includes(name));

        if (OWNER_FEATURES.test(relative(file))) {
          // The check itself, whole; the line may keep the account it returns
          // ("const user = await ..."), which changes nothing about who gets through.
          expect(firstLine.trim().replace(/^const \w+ = /, ""), `${relative(file)}: ${name}`).toBe(
            `await ${NOT_OWNER_ONLY[name] ?? 'requireRole("owner")'};`,
          );
        }
      }
    }

    // Neither list has a stale name in it.
    for (const name of Object.keys(NOT_OWNER_ONLY)) expect(seen, name).toContain(name);

    for (const name of Object.keys(PUBLIC_ACTIONS)) expect(seen, name).toContain(name);
    for (const name of BEFORE_SECOND_STEP) expect(seen, name).toContain(name);
  });

  it("only the page of the second step opens before the second step", () => {
    const users = ["app", "components", "features"]
      .flatMap((folder) =>
        filesUnder(
          path.join(root, folder),
          (name) => /\.tsx?$/.test(name) && !/\.test\./.test(name),
        ),
      )
      .filter((file) => readFileSync(file, "utf8").includes("requireOwnerBeforeSecondStep"))
      .map(relative)
      .sort();
    expect(users).toEqual(["app/(auth)/dva-koraka/page.tsx", "features/second-step/actions.ts"]);
  });
});

describe("the secret key", () => {
  // It bypasses Row Level Security (BUILD_PHASES 3.1: account administration and scheduled
  // jobs only). Every file that may use it is named here, so a new use is a decision
  // somebody made, not something that slipped in.
  const ALLOWED = [
    "app/(auth)/pozivnica/[token]/page.tsx", // looks an invitation up for a signed-out visitor
    "features/auth/actions.ts", // accepts an invitation: creates the login
    // Phase 10, the owner's decision of 2026-12-28: counts sign-in attempts of visitors
    // who are not signed in, through two functions that only this key may call.
    "lib/auth/login-limit.ts",
  ];

  const sources = ["app", "components", "features", "lib"].flatMap((folder) =>
    filesUnder(path.join(root, folder), (name) => /\.tsx?$/.test(name) && !/\.test\./.test(name)),
  );

  it("is imported only by the invitation page, the invitation action and the login limit", () => {
    const users = sources
      .filter((file) => /from "@\/lib\/supabase\/admin"/.test(readFileSync(file, "utf8")))
      .map(relative)
      .sort();
    expect(users).toEqual([...ALLOWED].sort());
  });

  it("is read from the environment in one module, which cannot reach the browser", () => {
    const readers = sources
      .filter((file) => readFileSync(file, "utf8").includes("SUPABASE_SECRET_KEY"))
      .map(relative);
    expect(readers).toEqual(["lib/supabase/admin.ts"]);
    const admin = readFileSync(path.join(root, "lib/supabase/admin.ts"), "utf8");
    expect(admin.trimStart().startsWith('import "server-only";')).toBe(true);
    // A NEXT_PUBLIC_ name would be copied into the browser bundle.
    for (const file of sources) {
      expect(readFileSync(file, "utf8"), relative(file)).not.toMatch(/NEXT_PUBLIC_\w*SECRET/);
    }
  });
});
