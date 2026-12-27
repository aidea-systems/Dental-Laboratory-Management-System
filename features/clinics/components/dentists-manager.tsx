"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { ActionButton } from "@/components/ui/action-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { SectionTitle } from "@/components/layout/page-header";
import { InviteButton } from "@/features/accounts/components/invite-button";
import type { ClinicOption } from "@/features/accounts/queries";
import { t } from "@/lib/i18n";
import { setDentistActiveAction } from "../actions";
import type { DentistRecord } from "../queries";
import { DentistFormDialog } from "./dentist-form-dialog";

/**
 * The dentists of one clinic, for the owner. A dentist can be on the list without a login
 * (D13); "Pozovi" turns the record into an invitation.
 */
export function DentistsManager({
  clinicId,
  clinicIsActive,
  dentists,
  clinics,
}: {
  clinicId: string;
  clinicIsActive: boolean;
  dentists: DentistRecord[];
  clinics: ClinicOption[];
}) {
  const [dialog, setDialog] = useState<"new" | DentistRecord | null>(null);

  return (
    <section>
      <SectionTitle
        action={
          <Button
            variant="secondary"
            icon={<Plus aria-hidden="true" className="size-5" />}
            onClick={() => setDialog("new")}
          >
            {t("dentists.new")}
          </Button>
        }
      >
        {t("dentists.title")}
      </SectionTitle>

      {dentists.length === 0 ? (
        <Card>
          <EmptyState title={t("dentists.empty")} />
        </Card>
      ) : (
        <ul className="flex flex-col gap-3">
          {dentists.map((dentist) => (
            <li key={dentist.id}>
              <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="truncate text-lg font-semibold text-slate-900">
                    {dentist.fullName}
                  </p>
                  {dentist.email ? (
                    <p className="truncate text-slate-700">{dentist.email}</p>
                  ) : null}
                  {dentist.phone ? <p className="text-slate-700">{dentist.phone}</p> : null}
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Badge tone={dentist.hasAccount ? "success" : "neutral"}>
                      {dentist.hasAccount ? t("dentists.hasAccount") : t("dentists.noAccount")}
                    </Badge>
                    {dentist.isActive ? null : (
                      <Badge tone="warning">{t("dentists.inactive")}</Badge>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
                  {!dentist.hasAccount && dentist.isActive && clinicIsActive ? (
                    <InviteButton
                      clinics={clinics}
                      label={t("dentists.invite")}
                      variant="secondary"
                      preset={{
                        clinicId,
                        dentistId: dentist.id,
                        fullName: dentist.fullName,
                        email: dentist.email,
                        phone: dentist.phone,
                      }}
                    />
                  ) : null}
                  <Button variant="secondary" onClick={() => setDialog(dentist)}>
                    {t("common.edit")}
                  </Button>
                  {dentist.isActive ? (
                    <ActionButton
                      action={setDentistActiveAction.bind(null, dentist.id, false)}
                      successMessage={t("dentists.deactivated")}
                      confirm={{
                        title: t("dentists.deactivateTitle", { name: dentist.fullName }),
                        description: t("dentists.deactivateDescription"),
                        confirmLabel: t("dentists.deactivateConfirm"),
                        tone: "danger",
                      }}
                    >
                      {t("dentists.deactivate")}
                    </ActionButton>
                  ) : (
                    <ActionButton
                      action={setDentistActiveAction.bind(null, dentist.id, true)}
                      successMessage={t("dentists.activated")}
                    >
                      {t("dentists.activate")}
                    </ActionButton>
                  )}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      {dialog === "new" ? (
        <DentistFormDialog clinicId={clinicId} onClose={() => setDialog(null)} />
      ) : null}
      {dialog && dialog !== "new" ? (
        <DentistFormDialog clinicId={clinicId} dentist={dialog} onClose={() => setDialog(null)} />
      ) : null}
    </section>
  );
}
