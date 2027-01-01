"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/form-dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { InvitationLinkDialog } from "@/features/accounts/components/invitation-link-dialog";
import type { InvitationLink } from "@/features/accounts/types";
import { t, tk } from "@/lib/i18n";
import { openClinicAction } from "../actions";
import { CLINIC_KINDS, toClinicKind, type ClinicKind } from "../kind";

/**
 * The system administrator's "Nova ordinacija": a clinic, or a partner laboratory,
 * together with the first person who signs in to it, as a laboratory is opened together
 * with its owner. The invitation goes to that person (by e-mail where this server sends
 * e-mail), and its link is shown once.
 */
export function OpenClinicButton() {
  const [step, setStep] = useState<"closed" | "form" | InvitationLink>("closed");
  // Kept in state: React resets a form after its action, and the choice must stay.
  const [kind, setKind] = useState<ClinicKind>("clinic");

  return (
    <>
      <Button
        icon={<Plus aria-hidden="true" className="size-5" />}
        onClick={() => {
          setKind("clinic");
          setStep("form");
        }}
      >
        {t("clinics.new")}
      </Button>
      {step === "form" ? (
        <FormDialog<InvitationLink>
          title={t("admin.openClinic.title")}
          description={t("admin.openClinic.description")}
          submitLabel={tk(kind, "admin.openClinic.submit")}
          action={openClinicAction}
          onClose={() => setStep("closed")}
          onSuccess={(state) => setStep(state.data ?? "closed")}
        >
          {(state) => (
            <>
              <Select
                label={t("clinics.kind.label")}
                name="kind"
                value={kind}
                onChange={(event) => setKind(toClinicKind(event.target.value))}
                hint={t("admin.openClinic.kindHint")}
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
                defaultValue={state.values?.name ?? ""}
                error={state.fieldErrors?.name}
              />
              <Input
                label={t("clinics.address")}
                name="address"
                optional
                autoComplete="off"
                defaultValue={state.values?.address ?? ""}
                error={state.fieldErrors?.address}
              />
              <Input
                label={t("clinics.oib")}
                name="oib"
                optional
                inputMode="numeric"
                defaultValue={state.values?.oib ?? ""}
                error={state.fieldErrors?.oib}
              />
              <Input
                label={tk(kind, "admin.openClinic.email")}
                name="email"
                type="email"
                inputMode="email"
                autoCapitalize="none"
                autoComplete="off"
                optional
                defaultValue={state.values?.email ?? ""}
                error={state.fieldErrors?.email}
              />
              <Input
                label={tk(kind, "admin.openClinic.phone")}
                name="phone"
                type="tel"
                inputMode="tel"
                autoComplete="off"
                optional
                defaultValue={state.values?.phone ?? ""}
                error={state.fieldErrors?.phone}
              />
              <fieldset className="flex flex-col gap-4 rounded-xl border border-slate-200 p-4">
                <legend className="px-1 font-semibold text-slate-900">
                  {tk(kind, "admin.openClinic.person")}
                </legend>
                <p className="text-sm text-slate-700">{t("admin.openClinic.personHint")}</p>
                <Input
                  label={tk(kind, "admin.openClinic.personName")}
                  name="personName"
                  autoComplete="off"
                  defaultValue={state.values?.personName ?? ""}
                  error={state.fieldErrors?.personName}
                />
                <Input
                  label={tk(kind, "admin.openClinic.personEmail")}
                  name="personEmail"
                  type="email"
                  inputMode="email"
                  autoCapitalize="none"
                  autoComplete="off"
                  defaultValue={state.values?.personEmail ?? ""}
                  error={state.fieldErrors?.personEmail}
                />
                <Input
                  label={tk(kind, "admin.openClinic.personPhone")}
                  name="personPhone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="off"
                  optional
                  defaultValue={state.values?.personPhone ?? ""}
                  error={state.fieldErrors?.personPhone}
                />
              </fieldset>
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
