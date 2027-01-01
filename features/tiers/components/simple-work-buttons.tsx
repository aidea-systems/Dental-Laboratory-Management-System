"use client";

import { Check, Play } from "lucide-react";
import { ActionButton } from "@/components/ui/action-button";
import { t } from "@/lib/i18n";
import { finishWorkAction, startWorkAction } from "../actions";

/** "Započni rad": from "accepted" to "in work". */
export function StartWorkButton({ jobId }: { jobId: string }) {
  return (
    <ActionButton
      variant="primary"
      icon={<Play aria-hidden="true" className="size-5" />}
      action={startWorkAction.bind(null, jobId)}
      successMessage={t("simpleWork.started")}
    >
      {t("simpleWork.start")}
    </ActionButton>
  );
}

/** "Završi rad": from "in work" to "finished". Asked first: a finished step stays finished. */
export function FinishWorkButton({ jobId }: { jobId: string }) {
  return (
    <ActionButton
      variant="primary"
      icon={<Check aria-hidden="true" className="size-5" />}
      action={finishWorkAction.bind(null, jobId)}
      successMessage={t("simpleWork.finished")}
      confirm={{
        title: t("simpleWork.finishTitle"),
        description: t("simpleWork.finishDescription"),
        confirmLabel: t("simpleWork.finish"),
      }}
    >
      {t("simpleWork.finish")}
    </ActionButton>
  );
}
