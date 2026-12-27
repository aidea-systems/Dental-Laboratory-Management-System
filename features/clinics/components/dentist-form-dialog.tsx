"use client";

import { FormDialog } from "@/components/ui/form-dialog";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { t } from "@/lib/i18n";
import { createDentistAction, updateDentistAction } from "../actions";

export interface DentistFormValues {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
}

/** Adds a dentist to `clinicId`, or edits `dentist` when one is given. No login is created. */
export function DentistFormDialog({
  clinicId,
  dentist,
  onClose,
}: {
  clinicId: string;
  dentist?: DentistFormValues;
  onClose: () => void;
}) {
  const toast = useToast();

  return (
    <FormDialog
      title={dentist ? t("dentists.edit") : t("dentists.new")}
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
            hint={t("dentists.emailForInvite")}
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
