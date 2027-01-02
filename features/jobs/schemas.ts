import { requiredPriceField } from "@/features/finance/schemas";
import { jobKindsField } from "@/features/work-types/job-kinds";
import { z } from "@/lib/validation/zod";
import {
  optionalDateField,
  optionalText,
  patientNameField,
  uuidField,
} from "@/lib/validation/fields";

// The limits match the columns of jobs, job_patient_data and job_lab_instructions.

/** What the owner may change on a job after it was created. */
const details = {
  priority: z.enum(["normal", "high", "urgent"]),
  requestedDate: optionalDateField,
  expectedDate: optionalDateField,
  description: optionalText(4000),
  labInstruction: optionalText(4000),
  patientName: patientNameField,
  patientReference: optionalText(80),
  caseDescription: optionalText(4000),
};

/**
 * Method B: the first four and the patient's name are required. The kinds of work are a
 * list, one or several, each with its quantity.
 */
export const createJobSchema = z.object({
  clinicId: uuidField,
  dentistId: uuidField,
  workTypes: jobKindsField,
  templateId: uuidField,
  ...details,
});

/** The clinic is not here: it decides who sees the job and cannot be changed. */
export const updateJobSchema = z.object({
  dentistId: uuidField,
  workTypes: jobKindsField,
  ...details,
});

// A job of a partner laboratory needs no patient (the owner, 2026-12-30). The form says
// which kind of clinic it shows; whether that is true is the database's to decide: for a
// clinic it refuses a job without a patient whatever was sent (`patient_required`).
const partnerDetails = { ...details, patientName: optionalText(160) };

export const createPartnerJobSchema = createJobSchema.extend(partnerDetails);
export const updatePartnerJobSchema = updateJobSchema.extend(partnerDetails);

// A free laboratory (lib/auth/tiers.ts) chooses no template, the database has its one,
// and types the price every time.
export const createSimpleJobSchema = createJobSchema
  .omit({ templateId: true })
  .extend({ price: requiredPriceField });
export const createSimplePartnerJobSchema = createSimpleJobSchema.extend(partnerDetails);

/** What creating a job hands back: where to go, and the number to announce. */
export interface CreatedJob {
  id: string;
  number: string | null;
}
