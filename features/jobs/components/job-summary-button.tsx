"use client";

import { FileDown } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { formatDate, todayInZagreb } from "@/lib/format";
import { t } from "@/lib/i18n";
import type { JobSummaryPage } from "../pdf/summary-layout";
import { saveJobSummaryPdf } from "../summary-pdf";

/**
 * "Posao skraćeno" (the owner, 2027-01-01): a PDF of the boxes "Podaci" and "Pacijent" of
 * a job, for the bench or the bag that goes with the work. The page hands over what the
 * two boxes say; nothing is read again, and nothing is stored.
 */
export function JobSummaryButton({
  number,
  summary,
}: {
  /**
   * The job's number, for the file's name alone, so that two saved sheets differ. It is
   * not on the sheet (the owner, 2027-01-02: "i dont want to see JOB-002 field on it").
   */
  number: string;
  summary: Omit<JobSummaryPage, "documentTitle" | "subtitle">;
}) {
  const toast = useToast();
  const [drawing, setDrawing] = useState(false);

  async function save() {
    setDrawing(true);
    const saved = await saveJobSummaryPdf(
      {
        ...summary,
        documentTitle: t("jobs.summary.documentTitle"),
        // The day is the day of the press, not of the page's loading.
        subtitle: t("jobs.summary.subtitle", { date: formatDate(todayInZagreb()) }),
      },
      t("jobs.summary.fileName", { number }),
    );
    setDrawing(false);
    if (!saved) toast.error(t("jobs.summary.failed"));
  }

  return (
    <Button
      variant="secondary"
      loading={drawing}
      icon={<FileDown aria-hidden="true" className="size-5" />}
      onClick={save}
    >
      {t("jobs.summary.button")}
    </Button>
  );
}
