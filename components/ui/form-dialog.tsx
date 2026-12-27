"use client";

import { useActionState, useEffect, useId, useRef, type ReactNode } from "react";
import { t } from "@/lib/i18n";
import { idleState, type FormState } from "@/lib/validation/form-state";
import { Button } from "./button";
import { Dialog } from "./dialog";
import { FormMessage } from "./form-message";

export interface FormDialogProps<Data> {
  onClose: () => void;
  title: string;
  description?: string;
  /** A Server Action in the `useActionState` shape. */
  action: (previous: FormState<Data>, formData: FormData) => Promise<FormState<Data>>;
  submitLabel: string;
  /** Called once when the action reports success. Close the dialog and say so in a toast. */
  onSuccess: (state: FormState<Data>) => void;
  /** The fields. Receives the latest state, for `defaultValue` and `error`. */
  children: (state: FormState<Data>) => ReactNode;
}

/**
 * A dialog with a form in it. Render it only while it should be open
 * (`{editing ? <FormDialog … /> : null}`): each opening then starts with a clean form.
 *
 * An error from the action is shown inside the dialog, where the person is looking, and
 * what they typed is kept.
 */
export function FormDialog<Data = undefined>({
  onClose,
  title,
  description,
  action,
  submitLabel,
  onSuccess,
  children,
}: FormDialogProps<Data>) {
  const formId = useId();
  const [state, formAction, pending] = useActionState<FormState<Data>, FormData>(
    action,
    idleState as FormState<Data>,
  );

  const reported = useRef(false);
  const onSuccessRef = useRef(onSuccess);
  useEffect(() => {
    onSuccessRef.current = onSuccess;
  });
  useEffect(() => {
    if (state.status === "success" && !reported.current) {
      reported.current = true;
      onSuccessRef.current(state);
    }
  }, [state]);

  return (
    <Dialog
      open
      onClose={onClose}
      title={title}
      description={description}
      dismissible={!pending}
      footer={
        <>
          <Button type="submit" form={formId} loading={pending}>
            {submitLabel}
          </Button>
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            {t("common.cancel")}
          </Button>
        </>
      }
    >
      <form id={formId} action={formAction} noValidate className="flex flex-col gap-4">
        <FormMessage reveal state={state.status === "error" ? state : { status: "idle" }} />
        {children(state)}
      </form>
    </Dialog>
  );
}
