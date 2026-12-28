"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form-message";
import { Input } from "@/components/ui/input";
import { t } from "@/lib/i18n";
import { idleState, type FormState } from "@/lib/validation/form-state";
import { setWarningDaysAction } from "../actions";

/** How many days before a deadline the owner is warned (SRS 15.4). */
export function WarningDaysForm({ days }: { days: number }) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    setWarningDaysAction,
    idleState,
  );

  return (
    <form action={formAction} noValidate className="flex flex-col gap-4">
      <FormMessage state={state} />
      <Input
        label={t("overview.settings.warningLabel")}
        name="days"
        inputMode="numeric"
        maxLength={2}
        hint={t("overview.settings.warningHint")}
        defaultValue={state.values?.days ?? String(days)}
        error={state.fieldErrors?.days}
        wrapperClassName="max-w-xs"
      />
      <div>
        <Button type="submit" loading={pending}>
          {t("common.save")}
        </Button>
      </div>
    </form>
  );
}
