"use client";

import { useState, useTransition, type ReactNode } from "react";
import type { FormState } from "@/lib/validation/form-state";
import { Button, type ButtonSize, type ButtonVariant } from "./button";
import { ConfirmDialog } from "./dialog";
import { useToast } from "./toast";

export interface ActionButtonProps<Data> {
  /** A Server Action with its arguments already attached. */
  action: () => Promise<FormState<Data>>;
  children: ReactNode;
  /** Said in a toast when the action succeeds. */
  successMessage?: string;
  /** Use for results that need more than a toast (for example showing a new link). */
  onSuccess?: (state: FormState<Data>) => void;
  /** Set it only for actions that are hard to undo; the button then asks first. */
  confirm?: {
    title: string;
    description?: string;
    confirmLabel: string;
    tone?: "primary" | "danger";
  };
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: ReactNode;
  disabled?: boolean;
}

/**
 * A button that runs one Server Action and reports the outcome. With `confirm` it asks
 * first; the question closes before the result is announced, so the toast is never hidden
 * behind it.
 */
export function ActionButton<Data = undefined>({
  action,
  children,
  successMessage,
  onSuccess,
  confirm,
  variant = "secondary",
  size,
  icon,
  disabled,
}: ActionButtonProps<Data>) {
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [asking, setAsking] = useState(false);

  function run() {
    startTransition(async () => {
      let result: FormState<Data>;
      try {
        result = await action();
      } finally {
        setAsking(false);
      }
      if (result.status === "error") {
        toast.error(result.message ?? "");
        return;
      }
      if (successMessage) toast.success(successMessage);
      onSuccess?.(result);
    });
  }

  return (
    <>
      <Button
        variant={variant}
        size={size}
        icon={icon}
        disabled={disabled}
        loading={pending && !confirm}
        onClick={confirm ? () => setAsking(true) : run}
      >
        {children}
      </Button>
      {confirm ? (
        <ConfirmDialog
          open={asking}
          onClose={() => setAsking(false)}
          onConfirm={run}
          title={confirm.title}
          description={confirm.description}
          confirmLabel={confirm.confirmLabel}
          tone={confirm.tone}
          loading={pending}
        />
      ) : null}
    </>
  );
}
