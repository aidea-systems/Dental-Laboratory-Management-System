"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form-message";
import { Input } from "@/components/ui/input";
import { t } from "@/lib/i18n";
import { PASSWORD_MIN_LENGTH } from "@/lib/validation/fields";
import { idleState, type FormState } from "@/lib/validation/form-state";

export function AcceptInvitationForm({
  action,
  fullName,
  phone,
}: {
  /** acceptInvitationAction with the token from the address already attached. */
  action: (previous: FormState, formData: FormData) => Promise<FormState>;
  fullName: string;
  phone: string;
}) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(action, idleState);

  return (
    <form action={formAction} noValidate className="flex flex-col gap-4">
      <FormMessage state={state} />
      <Input
        label={t("common.fullName")}
        name="fullName"
        autoComplete="name"
        defaultValue={state.values?.fullName ?? fullName}
        error={state.fieldErrors?.fullName}
      />
      <Input
        label={t("common.phone")}
        name="phone"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        optional
        defaultValue={state.values?.phone ?? phone}
        error={state.fieldErrors?.phone}
      />
      <Input
        label={t("common.password")}
        name="password"
        type="password"
        autoComplete="new-password"
        hint={t("auth.password.hint", { count: PASSWORD_MIN_LENGTH })}
        error={state.fieldErrors?.password}
      />
      <Input
        label={t("auth.password.confirm")}
        name="passwordConfirm"
        type="password"
        autoComplete="new-password"
        error={state.fieldErrors?.passwordConfirm}
      />
      <Button type="submit" fullWidth loading={pending}>
        {t("auth.invitation.submit")}
      </Button>
    </form>
  );
}
