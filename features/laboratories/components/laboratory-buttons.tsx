"use client";

import { LockOpen, Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { ActionButton } from "@/components/ui/action-button";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/form-dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { InvitationLinkDialog } from "@/features/accounts/components/invitation-link-dialog";
import type { InvitationLink } from "@/features/accounts/types";
import { t } from "@/lib/i18n";
import type { FormState } from "@/lib/validation/form-state";
import { createLaboratoryAction, renameLaboratoryAction, unlockLaboratoryAction } from "../actions";

/** The tier, kept in state: a select loses its choice when the form comes back with an error. */
function TierSelect({ state }: { state: FormState<InvitationLink> }) {
  const [tier, setTier] = useState(state.values?.tier ?? "full");
  return (
    <Select
      label={t("admin.laboratories.tier")}
      name="tier"
      hint={t("admin.laboratories.tierHint")}
      value={tier}
      onChange={(event) => setTier(event.target.value)}
      error={state.fieldErrors?.tier}
    >
      <option value="full">{t("admin.laboratories.tierFull")}</option>
      <option value="free">{t("admin.laboratories.tierFree")}</option>
    </Select>
  );
}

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
              <TierSelect state={state} />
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

/**
 * Makes a free laboratory a full one. Asked first: there is no way back (a full
 * laboratory holds employees, invoices and payments that a free one cannot).
 */
export function UnlockLaboratoryButton({ id, name }: { id: string; name: string }) {
  return (
    <ActionButton
      icon={<LockOpen aria-hidden="true" className="size-5" />}
      action={unlockLaboratoryAction.bind(null, id)}
      successMessage={t("admin.laboratories.unlocked")}
      confirm={{
        title: t("admin.laboratories.unlockTitle"),
        description: t("admin.laboratories.unlockDescription", { name }),
        confirmLabel: t("admin.laboratories.unlockConfirm"),
      }}
    >
      {t("admin.laboratories.unlock")}
      <span className="sr-only"> {name}</span>
    </ActionButton>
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
