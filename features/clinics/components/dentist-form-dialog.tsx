"use client";

import { FormDialog } from "@/components/ui/form-dialog";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { t, tk } from "@/lib/i18n";
import { createDentistAction, updateDentistAction } from "../actions";
import type { ClinicKind } from "../kind";

export interface DentistFormValues {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
}

/** Adds a dentist to `clinicId`, or edits `dentist` when one is given. No login is created. */
export function DentistFormDialog({
  clinicId,
  kind,
  dentist,
  onClose,
}: {
  clinicId: string;
  kind: ClinicKind;
  dentist?: DentistFormValues;
  onClose: () => void;
}) {
  const toast = useToast();

  return (
    <FormDialog
      title={dentist ? tk(kind, "dentists.edit") : tk(kind, "dentists.new")}
      submitLabel={t("common.save")}
      action={
        dentist
          ? updateDentistAction.bind(null, dentist.id)
          : createDentistAction.bind(null, clinicId)
      }
      onClose={onClose}
      onSuccess={(state) => {
        onClose();
        if (state.message) toast.success(state.message);
      }}
    >
      {(state) => (
        <>
          <input type="hidden" name="clinicKind" value={kind} />
          <Input
            label={t("common.fullName")}
            name="fullName"
            defaultValue={state.values?.fullName ?? dentist?.fullName ?? ""}
            error={state.fieldErrors?.fullName}
          />
          <Input
            label={t("common.email")}
            name="email"
            type="email"
            inputMode="email"
            autoCapitalize="none"
            optional
            hint={tk(kind, "dentists.emailForInvite")}
            defaultValue={state.values?.email ?? dentist?.email ?? ""}
            error={state.fieldErrors?.email}
          />
          <Input
            label={t("common.phone")}
            name="phone"
            type="tel"
            inputMode="tel"
            optional
            defaultValue={state.values?.phone ?? dentist?.phone ?? ""}
            error={state.fieldErrors?.phone}
          />
        </>
      )}
    </FormDialog>
  );
}
