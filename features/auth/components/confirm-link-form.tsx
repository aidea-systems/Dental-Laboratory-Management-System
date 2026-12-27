"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form-message";
import { t } from "@/lib/i18n";
import { idleState, type FormState } from "@/lib/validation/form-state";
import { confirmEmailLinkAction } from "../actions";

export function ConfirmLinkForm({ tokenHash, type }: { tokenHash: string; type: string }) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    confirmEmailLinkAction,
    idleState,
  );

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <input type="hidden" name="tokenHash" value={tokenHash} />
      <input type="hidden" name="type" value={type} />
      <Button type="submit" fullWidth loading={pending}>
        {t("auth.confirm.submit")}
      </Button>
    </form>
  );
}
