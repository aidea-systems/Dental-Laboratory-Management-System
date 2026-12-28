"use client";

import { useActionState, useId, type ReactNode } from "react";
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
  /**
   * Called once when the action reports success. Close the dialog and say so in a toast.
   * It is called even when the success takes the dialog's own parent off the page (an
   * inquiry that is accepted has no "accept" button any more).
   */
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
    async (previous, formData) => {
      const result = await action(previous, formData);
      // Reported from here, not from an effect: an action that refreshes the page can
      // remove this dialog together with whatever opened it, and an effect of a component
      // that is gone never runs. The success would then pass without a word.
      if (result.status === "success") onSuccess(result);
      return result;
    },
    idleState as FormState<Data>,
  );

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
