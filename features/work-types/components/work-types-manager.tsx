"use client";

import { Plus, Shapes } from "lucide-react";
import { useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { ActionButton } from "@/components/ui/action-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { FormDialog } from "@/components/ui/form-dialog";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { t } from "@/lib/i18n";
import { createWorkTypeAction, renameWorkTypeAction, setWorkTypeActiveAction } from "../actions";
import type { WorkType } from "../queries";

function WorkTypeDialog({ workType, onClose }: { workType?: WorkType; onClose: () => void }) {
  const toast = useToast();

  return (
    <FormDialog
      title={workType ? t("workTypes.renameTitle") : t("workTypes.new")}
      submitLabel={t("common.save")}
      action={workType ? renameWorkTypeAction.bind(null, workType.id) : createWorkTypeAction}
      onClose={onClose}
      onSuccess={(state) => {
        onClose();
        if (state.message) toast.success(state.message);
      }}
    >
      {(state) => (
        <Input
          label={t("workTypes.name")}
          name="name"
          maxLength={120}
          defaultValue={state.values?.name ?? workType?.name ?? ""}
          error={state.fieldErrors?.name}
        />
      )}
    </FormDialog>
  );
}

/**
 * The owner's list of work types. A work type that is no longer made is deactivated, not
 * deleted: it stays on the jobs that used it and is no longer offered for new ones.
 */
export function WorkTypesManager({ workTypes }: { workTypes: WorkType[] }) {
  const [dialog, setDialog] = useState<"new" | WorkType | null>(null);

  return (
    <>
      <PageHeader
        title={t("workTypes.title")}
        action={
          <Button
            icon={<Plus aria-hidden="true" className="size-5" />}
            onClick={() => setDialog("new")}
          >
            {t("workTypes.new")}
          </Button>
        }
      />

      {workTypes.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Shapes />}
            title={t("workTypes.empty")}
            description={t("workTypes.emptyHint")}
          />
        </Card>
      ) : (
        <ul className="flex flex-col gap-3">
          {workTypes.map((workType) => (
            <li key={workType.id}>
              <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="flex min-w-0 flex-wrap items-center gap-2 text-lg font-semibold text-slate-900">
                  <span className="break-words">{workType.name}</span>
                  {workType.isActive ? null : (
                    <Badge tone="warning">{t("workTypes.inactive")}</Badge>
                  )}
                </p>
                <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
                  <Button variant="secondary" onClick={() => setDialog(workType)}>
                    {t("workTypes.rename")}
                  </Button>
                  {workType.isActive ? (
                    <ActionButton
                      action={setWorkTypeActiveAction.bind(null, workType.id, false)}
                      successMessage={t("workTypes.deactivated")}
                    >
                      {t("workTypes.deactivate")}
                    </ActionButton>
                  ) : (
                    <ActionButton
                      action={setWorkTypeActiveAction.bind(null, workType.id, true)}
                      successMessage={t("workTypes.activated")}
                    >
                      {t("workTypes.activate")}
                    </ActionButton>
                  )}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      {dialog === "new" ? <WorkTypeDialog onClose={() => setDialog(null)} /> : null}
      {dialog && dialog !== "new" ? (
        <WorkTypeDialog workType={dialog} onClose={() => setDialog(null)} />
      ) : null}
    </>
  );
}
