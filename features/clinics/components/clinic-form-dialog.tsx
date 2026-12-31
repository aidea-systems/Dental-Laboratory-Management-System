"use client";

import { useState } from "react";
import { FormDialog } from "@/components/ui/form-dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { t, tk } from "@/lib/i18n";
import { createClinicAction, setClinicKindAction, updateClinicAction } from "../actions";
import { CLINIC_KINDS, toClinicKind, type ClinicKind } from "../kind";

export interface ClinicFormValues {
  id: string;
  name: string;
  kind: ClinicKind;
  address: string | null;
  oib: string | null;
  email: string | null;
  phone: string | null;
}

/**
 * Adds a clinic, or edits `clinic` when one is given. With `kindOnly` the form holds the
 * kind and nothing else: the clinic's people have an account and change its name and
 * contact themselves.
 */
export function ClinicFormDialog({
  clinic,
  kindOnly = false,
  onClose,
}: {
  clinic?: ClinicFormValues;
  kindOnly?: boolean;
  onClose: () => void;
}) {
  const toast = useToast();
  // Kept in state: React resets a form after its action, and the choice must stay.
  const [kind, setKind] = useState<ClinicKind>(clinic?.kind ?? "clinic");

  if (clinic && kindOnly) {
    return (
      <FormDialog
        title={t("connections.owner.changeKind")}
        description={tk(clinic.kind, "connections.owner.kindOnly")}
        submitLabel={t("common.save")}
        action={setClinicKindAction.bind(null, clinic.id)}
        onClose={onClose}
        onSuccess={(state) => {
          onClose();
          if (state.message) toast.success(state.message);
        }}
      >
        {(state) => (
          <Select
            label={t("clinics.kind.label")}
            name="kind"
            value={kind}
            onChange={(event) => setKind(toClinicKind(event.target.value))}
            hint={t("clinics.kind.hint")}
            error={state.fieldErrors?.kind}
          >
            {CLINIC_KINDS.map((option) => (
              <option key={option} value={option}>
                {t(`clinics.kind.${option}`)}
              </option>
            ))}
          </Select>
        )}
      </FormDialog>
    );
  }

  return (
    <FormDialog
      title={clinic ? tk(clinic.kind, "clinics.edit") : t("clinics.new")}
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
          <Select
            label={t("clinics.kind.label")}
            name="kind"
            value={kind}
            onChange={(event) => setKind(toClinicKind(event.target.value))}
            hint={t("clinics.kind.hint")}
            error={state.fieldErrors?.kind}
          >
            {CLINIC_KINDS.map((option) => (
              <option key={option} value={option}>
                {t(`clinics.kind.${option}`)}
              </option>
            ))}
          </Select>
          <Input
            label={tk(kind, "clinics.name")}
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
