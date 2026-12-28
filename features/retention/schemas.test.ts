import { describe, expect, it } from "vitest";
import { t } from "@/lib/i18n";
import { deletionSchema, isRetentionCategory, retentionPeriodSchema } from "./schemas";

const JOB = "3f2b8c1e-1111-4222-8333-444455556666";

describe("a retention period", () => {
  it("is a whole number of years, or nothing at all", () => {
    expect(retentionPeriodSchema.parse({ years: "" }).years).toBeNull();
    expect(retentionPeriodSchema.parse({ years: "  " }).years).toBeNull();
    expect(retentionPeriodSchema.parse({ years: " 10 " }).years).toBe(10);
    expect(retentionPeriodSchema.parse({ years: "100" }).years).toBe(100);
  });

  it("refuses anything else with a sentence of its own", () => {
    for (const years of ["0", "101", "pet", "1,5", "1.5", "-3", "1000"]) {
      const result = retentionPeriodSchema.safeParse({ years });
      expect(result.success, years).toBe(false);
      expect(result.error?.issues[0]?.message, years).toBe(t("retention.errors.years"));
    }
  });

  it("belongs to one of the two categories that can be deleted", () => {
    expect(isRetentionCategory("patient_data")).toBe(true);
    expect(isRetentionCategory("job_files")).toBe(true);
    expect(isRetentionCategory("invoices")).toBe(false);
    expect(isRetentionCategory(undefined)).toBe(false);
  });
});

describe("the confirmation of a deletion", () => {
  it("is the number of the job, typed", () => {
    expect(deletionSchema.parse({ jobId: JOB, confirm: " job-0042 " }).confirm).toBe("job-0042");
    const empty = deletionSchema.safeParse({ jobId: JOB, confirm: "  " });
    expect(empty.error?.issues[0]?.message).toBe(t("retention.errors.confirmRequired"));
  });

  it("names a job by its id, and says so in Croatian when it does not", () => {
    const result = deletionSchema.safeParse({ jobId: "JOB-0042", confirm: "JOB-0042" });
    expect(result.error?.issues[0]?.message).toBe(t("errors.generic"));
  });
});
