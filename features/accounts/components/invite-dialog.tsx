"use client";

import { useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { FormDialog } from "@/components/ui/form-dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { t } from "@/lib/i18n";
import { createInvitationAction } from "../actions";
import type { LaboratoryOption } from "@/features/laboratories/queries";
import type { ClinicOption } from "../queries";
import { invitableRoles, joinsLaboratory, type InvitableRole } from "../schemas";
import type { InvitationLink } from "../types";

export function InviteDialog({
  clinics = [],
  roles = invitableRoles,
  laboratories,
  onClose,
  onCreated,
}: {
  /**
   * The system administrator's dialog only: the clinics a dentist can be invited into.
   * An owner invites no dentist.
   */
  clinics?: ClinicOption[];
  /** The roles offered: the owner's two, or the system administrator's four. */
  roles?: readonly InvitableRole[];
  /**
   * The system administrator's dialog only: the laboratories, one of which an owner, an
   * employee or an accountant joins. An owner's dialog has none: the invitation is for
   * the owner's own laboratory.
   */
  laboratories?: LaboratoryOption[];
  onClose: () => void;
  onCreated: (link: InvitationLink) => void;
}) {
  const [role, setRole] = useState<string>(roles[0] ?? "employee");
  const [clinicId, setClinicId] = useState<string>("");
  // With one laboratory there is nothing to choose; with several nothing is chosen for
  // the administrator.
  const [laboratoryId, setLaboratoryId] = useState<string>(
    laboratories?.length === 1 ? (laboratories[0]?.id ?? "") : "",
  );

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
          <Select
            label={t("invitations.role")}
            name="role"
            value={role}
            onChange={(event) => setRole(event.target.value)}
            hint={
              role === "owner"
                ? t("invitations.ownerHint")
                : role === "dentist"
                  ? t("invitations.dentistHint")
                  : undefined
            }
            error={state.fieldErrors?.role}
          >
            {roles.map((option) => (
              <option key={option} value={option}>
                {t(`roles.${option}`)}
              </option>
            ))}
          </Select>

          {laboratories && joinsLaboratory(role) ? (
            <Select
              label={t("admin.laboratories.field")}
              name="laboratoryId"
              value={laboratoryId}
              onChange={(event) => setLaboratoryId(event.target.value)}
              placeholder={t("admin.laboratories.select")}
              error={state.fieldErrors?.laboratoryId}
            >
              {laboratories.map((laboratory) => (
                <option key={laboratory.id} value={laboratory.id}>
                  {laboratory.name}
                </option>
              ))}
            </Select>
          ) : null}

          {isDentist ? (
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
            defaultValue={state.values?.fullName ?? ""}
            error={state.fieldErrors?.fullName}
          />
          <Input
            label={t("common.email")}
            name="email"
            type="email"
            inputMode="email"
            autoCapitalize="none"
            defaultValue={state.values?.email ?? ""}
            error={state.fieldErrors?.email}
          />
          <Input
            label={t("common.phone")}
            name="phone"
            type="tel"
            inputMode="tel"
            optional
            defaultValue={state.values?.phone ?? ""}
            error={state.fieldErrors?.phone}
          />
          {/* A senior employee can open jobs when the owner is not around (2027-01-01). */}
          {role === "employee" ? (
            <Checkbox
              key="canCreateJobs"
              name="canCreateJobs"
              label={t("invitations.canCreateJobs")}
              hint={t("invitations.canCreateJobsHint")}
              defaultChecked={state.values?.canCreateJobs === "on"}
            />
          ) : null}
        </>
      )}
    </FormDialog>
  );
}
