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
const LABORATORY = "7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f";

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

  it("an owner cannot invite an owner or a dentist; the system administrator can", () => {
    expect(invitationSchema.safeParse({ ...invitation, role: "owner" }).success).toBe(false);
    expect(invitationSchema.safeParse({ ...invitation, role: "" }).success).toBe(false);
    // An account of a doctor is the administrator's to give, with a clinic or without.
    expect(invitationSchema.safeParse({ ...invitation, role: "dentist" }).success).toBe(false);
    expect(
      invitationSchema.safeParse({ ...invitation, role: "dentist", clinicId: CLINIC }).success,
    ).toBe(false);
    expect(
      adminInvitationSchema.safeParse({ ...invitation, role: "owner", laboratoryId: LABORATORY })
        .success,
    ).toBe(true);
    // A dentist without a clinic is refused in the administrator's form.
    expect(
      adminInvitationSchema.safeParse({ ...invitation, role: "dentist", laboratoryId: "" }).success,
    ).toBe(false);
  });

  it("the administrator says which laboratory a laboratory's person joins", () => {
    for (const role of ["owner", "employee", "accountant"]) {
      const result = adminInvitationSchema.safeParse({ ...invitation, role, laboratoryId: "" });
      if (result.success) throw new Error("expected a failure");
      expect(fieldErrors(result.error)).toEqual({ laboratoryId: "Odaberite laboratorij." });
      expect(
        adminInvitationSchema.safeParse({ ...invitation, role, laboratoryId: LABORATORY }).success,
      ).toBe(true);
    }
    // A dentist joins a clinic: no laboratory is asked for.
    expect(
      adminInvitationSchema.safeParse({
        ...invitation,
        role: "dentist",
        clinicId: CLINIC,
        laboratoryId: "",
      }).success,
    ).toBe(true);
    // Something that is not an id is refused in the application's own words.
    const wrong = adminInvitationSchema.safeParse({
      ...invitation,
      role: "owner",
      laboratoryId: "nije-id",
    });
    if (wrong.success) throw new Error("expected a failure");
    expect(fieldErrors(wrong.error)).toEqual({ laboratoryId: "Odaberite laboratorij." });
  });

  it("an owner's invitation says nothing about a laboratory", () => {
    const parsed = invitationSchema.safeParse({
      ...invitation,
      role: "employee",
      laboratoryId: LABORATORY,
    });
    if (!parsed.success) throw new Error("expected a success");
    expect("laboratoryId" in parsed.data).toBe(false);
  });

  it("nobody is invited as a system administrator", () => {
    expect(invitationSchema.safeParse({ ...invitation, role: "admin" }).success).toBe(false);
    expect(
      adminInvitationSchema.safeParse({ ...invitation, role: "admin", laboratoryId: LABORATORY })
        .success,
    ).toBe(false);
  });

  it("a dentist needs a clinic", () => {
    const result = adminInvitationSchema.safeParse({
      ...invitation,
      role: "dentist",
      laboratoryId: "",
    });
    if (result.success) throw new Error("expected a failure");
    expect(Object.keys(fieldErrors(result.error))).toEqual(["clinicId"]);
    expect(
      adminInvitationSchema.safeParse({
        ...invitation,
        role: "dentist",
        clinicId: CLINIC,
        laboratoryId: "",
      }).success,
    ).toBe(true);
  });
});
