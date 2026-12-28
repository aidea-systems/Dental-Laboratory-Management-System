"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form-message";
import { Input } from "@/components/ui/input";
import { t } from "@/lib/i18n";
import { idleState, type FormState } from "@/lib/validation/form-state";
import { verifyCodeAction } from "../actions";

/** The field for the six digits, the same wherever a code is asked for. */
export function CodeInput({ error }: { error?: string }) {
  return (
    <Input
      label={t("secondStep.code")}
      hint={t("secondStep.codeHint")}
      name="code"
      type="text"
      inputMode="numeric"
      autoComplete="one-time-code"
      autoCapitalize="none"
      autoCorrect="off"
      spellCheck={false}
      maxLength={12}
      className="text-center font-mono text-xl tracking-[0.3em]"
      error={error}
    />
  );
}

/** The second step of the owner's sign-in. `next` is where the owner was going. */
export function CodeForm({ next }: { next?: string }) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    verifyCodeAction,
    idleState,
  );

  return (
    <form action={formAction} noValidate className="flex flex-col gap-4">
      <FormMessage state={state} />
      {next ? <input type="hidden" name="next" value={next} /> : null}
      <CodeInput error={state.fieldErrors?.code} />
      <Button type="submit" fullWidth loading={pending}>
        {t("secondStep.enter.confirm")}
      </Button>
    </form>
  );
}
