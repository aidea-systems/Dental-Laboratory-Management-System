"use client";

import { FormDialog } from "@/components/ui/form-dialog";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { t } from "@/lib/i18n";
import { createClinicAction, updateClinicAction } from "../actions";

export interface ClinicFormValues {
  id: string;
  name: string;
  address: string | null;
  oib: string | null;
  email: string | null;
  phone: string | null;
}

/** Adds a clinic, or edits `clinic` when one is given. */
export function ClinicFormDialog({
  clinic,
  onClose,
}: {
  clinic?: ClinicFormValues;
  onClose: () => void;
}) {
  const toast = useToast();

  return (
    <FormDialog
      title={clinic ? t("clinics.edit") : t("clinics.new")}
      submitLabel={t("common.save")}
      action={clinic ? updateClinicAction.bind(null, clinic.id) : createClinicAction}
      onClose={onClose}
      onSuccess={(state) => {
        onClose();
        if (state.message) toast.success(state.message);
      }}
    >
      {(state) => (
        <>
          <Input
            label={t("clinics.name")}
            name="name"
            defaultValue={state.values?.name ?? clinic?.name ?? ""}
            error={state.fieldErrors?.name}
          />
          <Input
            label={t("clinics.address")}
            name="address"
            optional
            autoComplete="street-address"
            defaultValue={state.values?.address ?? clinic?.address ?? ""}
            error={state.fieldErrors?.address}
          />
          <Input
            label={t("clinics.oib")}
            name="oib"
            optional
            inputMode="numeric"
            defaultValue={state.values?.oib ?? clinic?.oib ?? ""}
            error={state.fieldErrors?.oib}
          />
          <Input
            label={t("common.email")}
            name="email"
            type="email"
            inputMode="email"
            autoCapitalize="none"
            optional
            defaultValue={state.values?.email ?? clinic?.email ?? ""}
            error={state.fieldErrors?.email}
          />
          <Input
            label={t("common.phone")}
            name="phone"
            type="tel"
            inputMode="tel"
            optional
            defaultValue={state.values?.phone ?? clinic?.phone ?? ""}
            error={state.fieldErrors?.phone}
          />
        </>
      )}
    </FormDialog>
  );
}
