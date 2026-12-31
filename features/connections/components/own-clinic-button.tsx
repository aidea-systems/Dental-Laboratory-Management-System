"use client";

import { Pencil } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/form-dialog";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import type { ClinicKind } from "@/features/clinics/kind";
import { t, tk } from "@/lib/i18n";
import { updateOwnClinicAction } from "../actions";

export interface OwnClinicValues {
  name: string;
  address: string | null;
  oib: string | null;
  email: string | null;
  phone: string | null;
}

/**
 * A clinic's people change the clinic's own details (the owner, 2026-12-31: a clinic
 * edits its details once it has an account). No field for the kind, and none that says
 * which clinic: the database takes the clinic from the account.
 */
export function OwnClinicButton({
  clinic,
  kind,
}: {
  clinic: OwnClinicValues;
  kind: ClinicKind | null;
}) {
  const [open, setOpen] = useState(false);
  const toast = useToast();

  return (
    <>
      <Button
        variant="secondary"
        icon={<Pencil aria-hidden="true" className="size-5" />}
        onClick={() => setOpen(true)}
      >
        {t("connections.clinic.edit")}
      </Button>
      {open ? (
        <FormDialog
          title={tk(kind, "connections.clinic.editTitle")}
          description={t("connections.clinic.ownHint")}
          submitLabel={t("common.save")}
          action={updateOwnClinicAction}
          onClose={() => setOpen(false)}
          onSuccess={(state) => {
            setOpen(false);
            if (state.message) toast.success(state.message);
          }}
        >
          {(state) => (
            <>
              <Input
                label={tk(kind, "clinics.name")}
                name="name"
                defaultValue={state.values?.name ?? clinic.name}
                error={state.fieldErrors?.name}
              />
              <Input
                label={t("clinics.address")}
                name="address"
                optional
                autoComplete="street-address"
                defaultValue={state.values?.address ?? clinic.address ?? ""}
                error={state.fieldErrors?.address}
              />
              <Input
                label={t("clinics.oib")}
                name="oib"
                optional
                inputMode="numeric"
                defaultValue={state.values?.oib ?? clinic.oib ?? ""}
                error={state.fieldErrors?.oib}
              />
              <Input
                label={t("common.email")}
                name="email"
                type="email"
                inputMode="email"
                autoCapitalize="none"
                optional
                defaultValue={state.values?.email ?? clinic.email ?? ""}
                error={state.fieldErrors?.email}
              />
              <Input
                label={t("common.phone")}
                name="phone"
                type="tel"
                inputMode="tel"
                optional
                defaultValue={state.values?.phone ?? clinic.phone ?? ""}
                error={state.fieldErrors?.phone}
              />
            </>
          )}
        </FormDialog>
      ) : null}
    </>
  );
}
