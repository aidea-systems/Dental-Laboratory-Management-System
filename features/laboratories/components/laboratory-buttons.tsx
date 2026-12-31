"use client";

import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/form-dialog";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { InvitationLinkDialog } from "@/features/accounts/components/invitation-link-dialog";
import type { InvitationLink } from "@/features/accounts/types";
import { t } from "@/lib/i18n";
import { createLaboratoryAction, renameLaboratoryAction } from "../actions";

/**
 * Opens the form of a new laboratory, then shows the link of its owner's invitation: the
 * administrator hands that link over, as with every invitation.
 */
export function NewLaboratoryButton() {
  const [step, setStep] = useState<"closed" | "form" | InvitationLink>("closed");

  return (
    <>
      <Button icon={<Plus aria-hidden="true" className="size-5" />} onClick={() => setStep("form")}>
        {t("admin.laboratories.new")}
      </Button>
      {step === "form" ? (
        <FormDialog<InvitationLink>
          title={t("admin.laboratories.dialogTitle")}
          description={t("admin.laboratories.dialogDescription")}
          submitLabel={t("admin.laboratories.submit")}
          action={createLaboratoryAction}
          onClose={() => setStep("closed")}
          onSuccess={(state) => setStep(state.data ?? "closed")}
        >
          {(state) => (
            <>
              <Input
                label={t("admin.laboratories.name")}
                name="name"
                defaultValue={state.values?.name ?? ""}
                error={state.fieldErrors?.name}
              />
              <Input
                label={t("admin.laboratories.ownerName")}
                name="ownerName"
                defaultValue={state.values?.ownerName ?? ""}
                error={state.fieldErrors?.ownerName}
              />
              <Input
                label={t("admin.laboratories.ownerEmail")}
                name="ownerEmail"
                type="email"
                inputMode="email"
                autoCapitalize="none"
                defaultValue={state.values?.ownerEmail ?? ""}
                error={state.fieldErrors?.ownerEmail}
              />
              <Input
                label={t("admin.laboratories.ownerPhone")}
                name="ownerPhone"
                type="tel"
                inputMode="tel"
                optional
                defaultValue={state.values?.ownerPhone ?? ""}
                error={state.fieldErrors?.ownerPhone}
              />
            </>
          )}
        </FormDialog>
      ) : null}
      {typeof step === "object" ? (
        <InvitationLinkDialog link={step} onClose={() => setStep("closed")} />
      ) : null}
    </>
  );
}

/** Changes a laboratory's name. Its work, its numbers and its people stay as they are. */
export function RenameLaboratoryButton({ id, name }: { id: string; name: string }) {
  const [open, setOpen] = useState(false);
  const toast = useToast();

  return (
    <>
      <Button
        variant="secondary"
        icon={<Pencil aria-hidden="true" className="size-5" />}
        onClick={() => setOpen(true)}
      >
        {t("admin.laboratories.rename")}
        <span className="sr-only"> {name}</span>
      </Button>
      {open ? (
        <FormDialog
          title={t("admin.laboratories.renameTitle")}
          submitLabel={t("admin.laboratories.renameSubmit")}
          action={renameLaboratoryAction.bind(null, id)}
          onClose={() => setOpen(false)}
          onSuccess={(state) => {
            setOpen(false);
            if (state.message) toast.success(state.message);
          }}
        >
          {(state) => (
            <Input
              label={t("admin.laboratories.name")}
              name="name"
              defaultValue={state.values?.name ?? name}
              error={state.fieldErrors?.name}
            />
          )}
        </FormDialog>
      ) : null}
    </>
  );
}
