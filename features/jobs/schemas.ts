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

/** Method B: the first four and the patient's name are required. */
export const createJobSchema = z.object({
  clinicId: uuidField,
  dentistId: uuidField,
  workTypeId: uuidField,
  templateId: uuidField,
  ...details,
});

/** The clinic is not here: it decides who sees the job and cannot be changed. */
export const updateJobSchema = z.object({
  dentistId: uuidField,
  workTypeId: uuidField,
  ...details,
});

/** What creating a job hands back: where to go, and the number to announce. */
export interface CreatedJob {
  id: string;
  number: string | null;
}
