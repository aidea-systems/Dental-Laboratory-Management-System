"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form-message";
import { Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { t } from "@/lib/i18n";
import { idleState, type FormState } from "@/lib/validation/form-state";
import { saveInvoiceSettingsAction } from "../actions";
import { NUMBER_FORMATS, numberExample, type InvoiceSettings } from "../schemas";

/**
 * "Podaci za račun": the laboratory as an invoice names it. The shape of the number is
 * chosen from examples, never typed as a pattern.
 */
export function InvoiceSettingsForm({ settings }: { settings: InvoiceSettings }) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    saveInvoiceSettingsAction,
    idleState,
  );
  // A select does not keep its value by itself when the form is shown again.
  const [numberFormat, setNumberFormat] = useState(settings.numberFormat);
  const offered: readonly string[] = NUMBER_FORMATS;

  return (
    <form action={formAction} noValidate className="flex flex-col gap-4">
      <FormMessage reveal state={state} />
      <Input
        label={t("invoices.settings.name")}
        name="name"
        autoComplete="organization"
        maxLength={200}
        defaultValue={state.values?.name ?? settings.name}
        error={state.fieldErrors?.name}
      />
      <Textarea
        label={t("invoices.settings.address")}
        name="address"
        rows={2}
        maxLength={300}
        defaultValue={state.values?.address ?? settings.address}
        error={state.fieldErrors?.address}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label={t("invoices.settings.oib")}
          name="oib"
          inputMode="numeric"
          autoComplete="off"
          maxLength={20}
          defaultValue={state.values?.oib ?? settings.oib}
          error={state.fieldErrors?.oib}
        />
        <Input
          label={t("invoices.settings.iban")}
          name="iban"
          optional
          autoComplete="off"
          maxLength={42}
          defaultValue={state.values?.iban ?? settings.iban}
          error={state.fieldErrors?.iban}
        />
      </div>
      <Input
        label={t("invoices.settings.contact")}
        name="contact"
        optional
        autoComplete="off"
        maxLength={200}
        defaultValue={state.values?.contact ?? settings.contact}
        error={state.fieldErrors?.contact}
      />
      <Textarea
        label={t("invoices.settings.footer")}
        hint={t("invoices.settings.footerHint")}
        name="footer"
        optional
        rows={3}
        maxLength={1000}
        defaultValue={state.values?.footer ?? settings.footer}
        error={state.fieldErrors?.footer}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label={t("invoices.settings.paymentDays")}
          hint={t("invoices.settings.paymentDaysHint")}
          name="paymentDays"
          optional
          inputMode="numeric"
          autoComplete="off"
          maxLength={3}
          defaultValue={
            state.values?.paymentDays ??
            (settings.paymentDays === null ? "" : String(settings.paymentDays))
          }
          error={state.fieldErrors?.paymentDays}
        />
        <Select
          label={t("invoices.settings.numberFormat")}
          hint={t("invoices.settings.numberFormatHint")}
          name="numberFormat"
          value={numberFormat}
          onChange={(event) => setNumberFormat(event.target.value)}
          error={state.fieldErrors?.numberFormat}
        >
          {offered.map((format) => (
            <option key={format} value={format}>
              {numberExample(format)}
            </option>
          ))}
          {offered.includes(settings.numberFormat) ? null : (
            <option value={settings.numberFormat}>
              {t("invoices.settings.ownFormat", { format: numberExample(settings.numberFormat) })}
            </option>
          )}
        </Select>
      </div>
      <div>
        <Button type="submit" loading={pending}>
          {t("invoices.settings.save")}
        </Button>
      </div>
    </form>
  );
}
