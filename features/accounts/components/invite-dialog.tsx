"use client";

import { useState } from "react";
import { FormDialog } from "@/components/ui/form-dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { t } from "@/lib/i18n";
import { createInvitationAction } from "../actions";
import type { ClinicOption } from "../queries";
import { invitableRoles, type InvitableRole } from "../schemas";
import type { InvitationLink } from "../types";

/** Inviting an existing dentist record: role and clinic are already decided. */
export interface DentistPreset {
  clinicId: string;
  dentistId: string;
  fullName: string;
  email: string | null;
  phone: string | null;
}

export function InviteDialog({
  clinics,
  preset,
  roles = invitableRoles,
  onClose,
  onCreated,
}: {
  clinics: ClinicOption[];
  preset?: DentistPreset;
  /** The roles offered: the owner's three, or the system administrator's four. */
  roles?: readonly InvitableRole[];
  onClose: () => void;
  onCreated: (link: InvitationLink) => void;
}) {
  const [role, setRole] = useState<string>(preset ? "dentist" : (roles[0] ?? "employee"));
  const [clinicId, setClinicId] = useState<string>(preset?.clinicId ?? "");

  const isDentist = role === "dentist";
  const unlinked = clinics.find((clinic) => clinic.id === clinicId)?.unlinkedDentists ?? [];

  return (
    <FormDialog<InvitationLink>
      title={t("invitations.dialogTitle")}
      description={t("invitations.dialogDescription")}
      submitLabel={t("invitations.submit")}
      action={createInvitationAction}
      onClose={onClose}
      onSuccess={(state) => {
        if (state.data) onCreated(state.data);
      }}
    >
      {(state) => (
        <>
          {preset ? (
            <>
              <input type="hidden" name="role" value="dentist" />
              <input type="hidden" name="clinicId" value={preset.clinicId} />
              <input type="hidden" name="dentistId" value={preset.dentistId} />
            </>
          ) : (
            <Select
              label={t("invitations.role")}
              name="role"
              value={role}
              onChange={(event) => setRole(event.target.value)}
              hint={role === "owner" ? t("invitations.ownerHint") : undefined}
              error={state.fieldErrors?.role}
            >
              {roles.map((option) => (
                <option key={option} value={option}>
                  {t(`roles.${option}`)}
                </option>
              ))}
            </Select>
          )}

          {isDentist && !preset ? (
            <>
              <Select
                label={t("invitations.clinic")}
                name="clinicId"
                value={clinicId}
                onChange={(event) => setClinicId(event.target.value)}
                placeholder={t("invitations.selectClinic")}
                hint={clinics.length === 0 ? t("invitations.noClinics") : undefined}
                error={state.fieldErrors?.clinicId}
              >
                {clinics.map((clinic) => (
                  <option key={clinic.id} value={clinic.id}>
                    {clinic.kind === "laboratory"
                      ? t("clinics.kind.named", { name: clinic.name })
                      : clinic.name}
                  </option>
                ))}
              </Select>
              {unlinked.length > 0 ? (
                <Select
                  label={t("invitations.dentistRecord")}
                  name="dentistId"
                  defaultValue=""
                  hint={t("owner.approve.dentistRecordHint")}
                  error={state.fieldErrors?.dentistId}
                >
                  <option value="">{t("invitations.newDentistRecord")}</option>
                  {unlinked.map((dentist) => (
                    <option key={dentist.id} value={dentist.id}>
                      {dentist.fullName}
                    </option>
                  ))}
                </Select>
              ) : null}
            </>
          ) : null}

          <Input
            label={t("common.fullName")}
            name="fullName"
            defaultValue={state.values?.fullName ?? preset?.fullName ?? ""}
            error={state.fieldErrors?.fullName}
          />
          <Input
            label={t("common.email")}
            name="email"
            type="email"
            inputMode="email"
            autoCapitalize="none"
            defaultValue={state.values?.email ?? preset?.email ?? ""}
            error={state.fieldErrors?.email}
          />
          <Input
            label={t("common.phone")}
            name="phone"
            type="tel"
            inputMode="tel"
            optional
            defaultValue={state.values?.phone ?? preset?.phone ?? ""}
            error={state.fieldErrors?.phone}
          />
        </>
      )}
    </FormDialog>
  );
}
