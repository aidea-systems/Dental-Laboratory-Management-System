import { z } from "@/lib/validation/zod";
import { requiredPriceField } from "@/features/finance/schemas";
import { t } from "@/lib/i18n";
import {
  optionalDateField,
  optionalText,
  patientNameField,
  requiredText,
} from "@/lib/validation/fields";

// The limits match the columns of jobs, job_patient_data, job_lab_instructions and
// job_inquiry_messages. The clinic and the dentist are not here: the database reads them
// from the account of the person who is signed in.

/** What a dentist sends (SRS 4.1, Method A). The kind of work and the patient's name are required. */
export const inquirySchema = z.object({
  workTypeId: z.uuid({ error: t("inquiries.form.workTypeRequired") }),
  requestedDate: optionalDateField,
  description: optionalText(4000),
  patientName: patientNameField,
  patientReference: optionalText(80),
  caseDescription: optionalText(4000),
});

/**
 * The same from a partner laboratory: its jobs need no patient (the owner, 2026-12-30:
 * "optional but it will be extremely rare that they insert patient"). Which of the two
 * applies is the account's own (`clinicKind`); the database decides it again.
 */
export const partnerInquirySchema = inquirySchema.extend({ patientName: optionalText(160) });

/** What the owner decides when accepting an inquiry. Only the template is required. */
export const acceptInquirySchema = z.object({
  templateId: z.uuid({ error: t("inquiries.accept.templateRequired") }),
  expectedDate: optionalDateField,
  priority: z.enum(["normal", "high", "urgent"]),
  labInstruction: optionalText(4000),
});

/** A free laboratory accepts: no template to choose, and the price every time. */
export const acceptSimpleInquirySchema = acceptInquirySchema
  .omit({ templateId: true })
  .extend({ price: requiredPriceField });

/** A question to the clinic, the clinic's answer, or the reason of a rejection. */
export const inquiryMessageSchema = z.object({ message: requiredText(2000) });

export const MAX_INQUIRY_MESSAGE_LENGTH = 2000;

/** What sending an inquiry hands back: where to go, and the number to announce. */
export interface SubmittedInquiry {
  id: string;
  number: string | null;
}
