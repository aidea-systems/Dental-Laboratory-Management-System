"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form-message";
import { Input } from "@/components/ui/input";
import { t } from "@/lib/i18n";
import { PASSWORD_MIN_LENGTH } from "@/lib/validation/fields";
import { idleState, type FormState } from "@/lib/validation/form-state";
import { setNewPasswordAction } from "../actions";

export function NewPasswordForm() {
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    setNewPasswordAction,
    idleState,
  );

  return (
    <form action={formAction} noValidate className="flex flex-col gap-4">
      <FormMessage state={state} />
      <Input
        label={t("auth.newPassword.label")}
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
        {t("auth.newPassword.submit")}
      </Button>
    </form>
  );
}
