"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form-message";
import { Input } from "@/components/ui/input";
import { t } from "@/lib/i18n";
import { idleState, type FormState } from "@/lib/validation/form-state";
import { signInAction } from "../actions";

export function LoginForm({ next, notice }: { next?: string; notice?: string }) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(signInAction, idleState);
  const shown: FormState =
    state.status === "idle" && notice ? { status: "error", message: notice } : state;

  return (
    <form action={formAction} noValidate className="flex flex-col gap-4">
      <FormMessage state={shown} />
      {next ? <input type="hidden" name="next" value={next} /> : null}
      <Input
        label={t("common.email")}
        name="email"
        type="email"
        inputMode="email"
        autoComplete="username"
        autoCapitalize="none"
        defaultValue={state.values?.email}
        error={state.fieldErrors?.email}
      />
      <Input
        label={t("common.password")}
        name="password"
        type="password"
        autoComplete="current-password"
        error={state.fieldErrors?.password}
      />
      <Button type="submit" fullWidth loading={pending}>
        {t("auth.login.submit")}
      </Button>
    </form>
  );
}
