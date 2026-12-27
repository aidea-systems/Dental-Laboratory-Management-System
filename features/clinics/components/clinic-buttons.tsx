"use client";

import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { ActionButton } from "@/components/ui/action-button";
import { Button } from "@/components/ui/button";
import { t } from "@/lib/i18n";
import { setClinicActiveAction } from "../actions";
import { ClinicFormDialog, type ClinicFormValues } from "./clinic-form-dialog";

export function NewClinicButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button icon={<Plus aria-hidden="true" className="size-5" />} onClick={() => setOpen(true)}>
        {t("clinics.new")}
      </Button>
      {open ? <ClinicFormDialog onClose={() => setOpen(false)} /> : null}
    </>
  );
}

/** Edit, and deactivate or reactivate. Deactivating asks first; reactivating does not. */
export function ClinicActions({
  clinic,
  isActive,
}: {
  clinic: ClinicFormValues;
  isActive: boolean;
}) {
  const [editing, setEditing] = useState(false);
  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      <Button
        variant="secondary"
        icon={<Pencil aria-hidden="true" className="size-5" />}
        onClick={() => setEditing(true)}
      >
        {t("clinics.edit")}
      </Button>
      {isActive ? (
        <ActionButton
          action={setClinicActiveAction.bind(null, clinic.id, false)}
          successMessage={t("clinics.deactivated")}
          confirm={{
            title: t("clinics.deactivateTitle", { name: clinic.name }),
            description: t("clinics.deactivateDescription"),
            confirmLabel: t("clinics.deactivate"),
            tone: "danger",
          }}
        >
          {t("clinics.deactivate")}
        </ActionButton>
      ) : (
        <ActionButton
          action={setClinicActiveAction.bind(null, clinic.id, true)}
          successMessage={t("clinics.activated")}
        >
          {t("clinics.activate")}
        </ActionButton>
      )}
      {editing ? <ClinicFormDialog clinic={clinic} onClose={() => setEditing(false)} /> : null}
    </div>
  );
}
