"use client";

import { useState } from "react";
import { FormDialog } from "@/components/ui/form-dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { t } from "@/lib/i18n";
import { approveDentistAction } from "../actions";
import type { ClinicOption } from "../queries";
import { NEW_CLINIC } from "../schemas";

export interface ApprovalCandidate {
  id: string;
  fullName: string;
  requestedClinicName: string | null;
}

/** Picks the clinic the typed name most likely means, so the common case is one click. */
function suggestedClinic(candidate: ApprovalCandidate, clinics: ClinicOption[]): string {
  const typed = candidate.requestedClinicName?.trim().toLowerCase();
  const match = typed
    ? clinics.find((clinic) => clinic.name.trim().toLowerCase() === typed)
    : undefined;
  return match?.id ?? NEW_CLINIC;
}

/**
 * Approving a self-registered dentist means tying the login to a clinic (D9): an existing
 * clinic or a new one, and, in an existing clinic, optionally a dentist the owner has
 * already entered by hand.
 */
export function ApproveDialog({
  candidate,
  clinics,
  onClose,
}: {
  candidate: ApprovalCandidate;
  clinics: ClinicOption[];
  onClose: () => void;
}) {
  const toast = useToast();
  const [clinicId, setClinicId] = useState(() => suggestedClinic(candidate, clinics));
  const isNew = clinicId === NEW_CLINIC;
  const unlinked = clinics.find((clinic) => clinic.id === clinicId)?.unlinkedDentists ?? [];

  return (
    <FormDialog
      title={t("owner.approve.title")}
      description={t("owner.approve.description", { name: candidate.fullName })}
      submitLabel={t("owner.approve.submit")}
      action={approveDentistAction.bind(null, candidate.id)}
      onClose={onClose}
      onSuccess={(state) => {
        onClose();
        if (state.message) toast.success(state.message);
      }}
    >
      {(state) => (
        <>
          <Select
            label={t("owner.approve.clinic")}
            name="clinicId"
            value={clinicId}
            onChange={(event) => setClinicId(event.target.value)}
            error={state.fieldErrors?.clinicId}
          >
            {clinics.map((clinic) => (
              <option key={clinic.id} value={clinic.id}>
                {clinic.name}
              </option>
            ))}
            <option value={NEW_CLINIC}>{t("owner.approve.newClinicOption")}</option>
          </Select>

          {isNew ? (
            <Input
              label={t("owner.approve.newClinicName")}
              name="newClinicName"
              defaultValue={state.values?.newClinicName ?? candidate.requestedClinicName ?? ""}
              error={state.fieldErrors?.newClinicName}
            />
          ) : null}

          {!isNew && unlinked.length > 0 ? (
            <Select
              label={t("owner.approve.dentistRecord")}
              name="dentistId"
              defaultValue=""
              hint={t("owner.approve.dentistRecordHint")}
              error={state.fieldErrors?.dentistId}
            >
              <option value="">{t("owner.approve.newDentistRecord")}</option>
              {unlinked.map((dentist) => (
                <option key={dentist.id} value={dentist.id}>
                  {dentist.fullName}
                </option>
              ))}
            </Select>
          ) : null}
        </>
      )}
    </FormDialog>
  );
}
