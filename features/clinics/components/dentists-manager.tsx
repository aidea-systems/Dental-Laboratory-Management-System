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
import { t, tk } from "@/lib/i18n";
import { setDentistActiveAction } from "../actions";
import type { ClinicKind } from "../kind";
import type { DentistRecord } from "../queries";
import { DentistFormDialog } from "./dentist-form-dialog";

/**
 * The dentists of one clinic, for the owner. A dentist can be on the list without a login
 * (D13); "Pozovi" turns the record into an invitation. With `readOnly` the list only
 * names them: the laboratory does not keep the clinic (it stands on its own, or the two
 * parted), and the database lets no laboratory add, invite or deactivate its people.
 */
export function DentistsManager({
  clinicId,
  kind,
  clinicIsActive,
  dentists,
  clinics,
  readOnly = false,
}: {
  clinicId: string;
  /** A partner laboratory has contact persons where a clinic has dentists. */
  kind: ClinicKind;
  clinicIsActive: boolean;
  dentists: DentistRecord[];
  clinics: ClinicOption[];
  readOnly?: boolean;
}) {
  const [dialog, setDialog] = useState<"new" | DentistRecord | null>(null);

  return (
    <section>
      <SectionTitle
        action={
          readOnly ? null : (
            <Button
              variant="secondary"
              icon={<Plus aria-hidden="true" className="size-5" />}
              onClick={() => setDialog("new")}
            >
              {tk(kind, "dentists.new")}
            </Button>
          )
        }
      >
        {tk(kind, "dentists.title")}
      </SectionTitle>

      {dentists.length === 0 ? (
        <Card>
          <EmptyState title={tk(kind, "dentists.empty")} />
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
                      {dentist.hasAccount
                        ? tk(kind, "dentists.hasAccount")
                        : tk(kind, "dentists.noAccount")}
                    </Badge>
                    {dentist.isActive ? null : (
                      <Badge tone="warning">{tk(kind, "dentists.inactive")}</Badge>
                    )}
                  </div>
                </div>

                {readOnly ? null : (
                  <div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
                    {!dentist.hasAccount && dentist.isActive && clinicIsActive ? (
                      <InviteButton
                        clinics={clinics}
                        label={tk(kind, "dentists.invite")}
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
                        successMessage={tk(kind, "dentists.deactivated")}
                        confirm={{
                          title: tk(kind, "dentists.deactivateTitle", { name: dentist.fullName }),
                          description: tk(kind, "dentists.deactivateDescription"),
                          confirmLabel: tk(kind, "dentists.deactivateConfirm"),
                          tone: "danger",
                        }}
                      >
                        {tk(kind, "dentists.deactivate")}
                      </ActionButton>
                    ) : (
                      <ActionButton
                        action={setDentistActiveAction.bind(null, dentist.id, true)}
                        successMessage={tk(kind, "dentists.activated")}
                      >
                        {tk(kind, "dentists.activate")}
                      </ActionButton>
                    )}
                  </div>
                )}
              </Card>
            </li>
          ))}
        </ul>
      )}

      {dialog === "new" ? (
        <DentistFormDialog clinicId={clinicId} kind={kind} onClose={() => setDialog(null)} />
      ) : null}
      {dialog && dialog !== "new" ? (
        <DentistFormDialog
          clinicId={clinicId}
          kind={kind}
          dentist={dialog}
          onClose={() => setDialog(null)}
        />
      ) : null}
    </section>
  );
}
