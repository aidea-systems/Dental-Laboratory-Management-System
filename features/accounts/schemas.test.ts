import { describe, expect, it } from "vitest";
import { fieldErrors } from "@/lib/validation/form-state";
import {
  adminInvitationSchema,
  approveDentistSchema,
  invitationSchema,
  NEW_CLINIC,
} from "./schemas";

const CLINIC = "3f2b8c1e-5a4d-4e6f-9a7b-1c2d3e4f5a6b";
const DENTIST = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";

describe("approving a dentist", () => {
  it("links to an existing clinic, optionally to an existing dentist record", () => {
    expect(
      approveDentistSchema.parse({ clinicId: CLINIC, newClinicName: "", dentistId: DENTIST }),
    ).toEqual({ clinicId: CLINIC, newClinicName: null, dentistId: DENTIST });
  });

  it("a new clinic needs a name", () => {
    expect(
      approveDentistSchema.parse({ clinicId: NEW_CLINIC, newClinicName: " Nova ", dentistId: "" })
        .newClinicName,
    ).toBe("Nova");

    const result = approveDentistSchema.safeParse({
      clinicId: NEW_CLINIC,
      newClinicName: "  ",
      dentistId: "",
    });
    if (result.success) throw new Error("expected a failure");
    expect(Object.keys(fieldErrors(result.error))).toEqual(["newClinicName"]);
  });

  it("refuses a clinic that is neither chosen nor new", () => {
    for (const clinicId of ["", "nije-id", "1"]) {
      expect(
        approveDentistSchema.safeParse({ clinicId, newClinicName: "", dentistId: "" }).success,
        clinicId,
      ).toBe(false);
    }
  });
});

describe("inviting a user", () => {
  const invitation = {
    role: "employee",
    fullName: "Zaposlenik Proba",
    email: "Zaposlenik.Proba@Lab.Test",
    phone: "",
    clinicId: "",
    dentistId: "",
  };

  it("accepts an employee or an accountant without a clinic", () => {
    expect(invitationSchema.parse(invitation).email).toBe("zaposlenik.proba@lab.test");
    expect(invitationSchema.safeParse({ ...invitation, role: "accountant" }).success).toBe(true);
  });

  it("an owner cannot invite an owner; the system administrator can", () => {
    expect(invitationSchema.safeParse({ ...invitation, role: "owner" }).success).toBe(false);
    expect(invitationSchema.safeParse({ ...invitation, role: "" }).success).toBe(false);
    expect(adminInvitationSchema.safeParse({ ...invitation, role: "owner" }).success).toBe(true);
    // The administrator's form keeps the rules of the owner's.
    expect(adminInvitationSchema.safeParse({ ...invitation, role: "dentist" }).success).toBe(false);
  });

  it("nobody is invited as a system administrator", () => {
    for (const rule of [invitationSchema, adminInvitationSchema]) {
      expect(rule.safeParse({ ...invitation, role: "admin" }).success).toBe(false);
    }
  });

  it("a dentist needs a clinic", () => {
    const result = invitationSchema.safeParse({ ...invitation, role: "dentist" });
    if (result.success) throw new Error("expected a failure");
    expect(Object.keys(fieldErrors(result.error))).toEqual(["clinicId"]);
    expect(
      invitationSchema.safeParse({ ...invitation, role: "dentist", clinicId: CLINIC }).success,
    ).toBe(true);
  });
});
