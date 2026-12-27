"use client";

import { useState } from "react";
import { ActionButton } from "@/components/ui/action-button";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import { rejectDentistAction } from "../actions";
import type { ClinicOption, PendingDentist } from "../queries";
import { ApproveDialog } from "./approve-dialog";

/** Dentists who registered themselves and wait for the owner's decision. */
export function PendingDentists({
  dentists,
  clinics,
}: {
  dentists: PendingDentist[];
  clinics: ClinicOption[];
}) {
  const [approving, setApproving] = useState<PendingDentist | null>(null);

  return (
    <>
      <ul className="flex flex-col gap-3">
        {dentists.map((dentist) => (
          <li key={dentist.id}>
            <Card className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="truncate text-lg font-semibold text-slate-900">{dentist.fullName}</p>
                <p className="truncate text-slate-700">{dentist.email}</p>
                {dentist.phone ? <p className="text-slate-700">{dentist.phone}</p> : null}
                <p className="mt-1 text-sm text-slate-600">
                  {dentist.requestedClinicName
                    ? t("owner.home.requestedClinic", { clinic: dentist.requestedClinicName })
                    : t("owner.home.noRequestedClinic")}
                </p>
                <p className="text-sm text-slate-600">
                  {t("owner.home.registered", { date: formatDate(dentist.createdAt) })}
                </p>
              </div>
              <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
                <Button onClick={() => setApproving(dentist)}>{t("owner.home.approve")}</Button>
                <ActionButton
                  action={rejectDentistAction.bind(null, dentist.id)}
                  successMessage={t("owner.reject.done")}
                  confirm={{
                    title: t("owner.reject.title"),
                    description: t("owner.reject.description", { name: dentist.fullName }),
                    confirmLabel: t("owner.reject.confirm"),
                    tone: "danger",
                  }}
                >
                  {t("owner.home.reject")}
                </ActionButton>
              </div>
            </Card>
          </li>
        ))}
      </ul>
      {approving ? (
        <ApproveDialog candidate={approving} clinics={clinics} onClose={() => setApproving(null)} />
      ) : null}
    </>
  );
}
