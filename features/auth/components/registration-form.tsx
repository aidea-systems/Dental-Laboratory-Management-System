"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form-message";
import { Input } from "@/components/ui/input";
import { t } from "@/lib/i18n";
import { PASSWORD_MIN_LENGTH } from "@/lib/validation/fields";
import { idleState, type FormState } from "@/lib/validation/form-state";
import { registerAction } from "../actions";

export function RegistrationForm() {
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    registerAction,
    idleState,
  );

  if (state.status === "success") return <FormMessage state={state} />;

  return (
    <form action={formAction} noValidate className="flex flex-col gap-4">
      <FormMessage state={state} />
      <Input
        label={t("common.fullName")}
        name="fullName"
        autoComplete="name"
        defaultValue={state.values?.fullName}
        error={state.fieldErrors?.fullName}
      />
      <Input
        label={t("auth.register.clinicName")}
        name="clinicName"
        autoComplete="organization"
        hint={t("auth.register.clinicHint")}
        defaultValue={state.values?.clinicName}
        error={state.fieldErrors?.clinicName}
      />
      <Input
        label={t("common.email")}
        name="email"
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        defaultValue={state.values?.email}
        error={state.fieldErrors?.email}
      />
      <Input
        label={t("common.phone")}
        name="phone"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        optional
        defaultValue={state.values?.phone}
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
        {t("auth.register.submit")}
      </Button>
    </form>
  );
}
