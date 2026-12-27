"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form-message";
import { Input } from "@/components/ui/input";
import { changePasswordAction, updateProfileAction } from "@/features/auth/actions";
import { t } from "@/lib/i18n";
import { PASSWORD_MIN_LENGTH } from "@/lib/validation/fields";
import { idleState, type FormState } from "@/lib/validation/form-state";

export function ProfileForm({ fullName, phone }: { fullName: string; phone: string }) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    updateProfileAction,
    idleState,
  );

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
      <div>
        <Button type="submit" loading={pending}>
          {t("common.save")}
        </Button>
      </div>
    </form>
  );
}

export function PasswordForm() {
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    changePasswordAction,
    idleState,
  );

  return (
    <form action={formAction} noValidate className="flex flex-col gap-4">
      <FormMessage state={state} />
      <Input
        label={t("profile.currentPassword")}
        name="currentPassword"
        type="password"
        autoComplete="current-password"
        error={state.fieldErrors?.currentPassword}
      />
      <Input
        label={t("profile.newPassword")}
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
      <div>
        <Button type="submit" variant="secondary" loading={pending}>
          {t("auth.newPassword.submit")}
        </Button>
      </div>
    </form>
  );
}
