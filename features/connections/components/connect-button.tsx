"use client";

import { Link2 } from "lucide-react";
import { useState } from "react";
import { Button, type ButtonVariant } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/form-dialog";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { t } from "@/lib/i18n";
import { connectByCodeAction } from "../actions";
import type { ConnectionSide } from "../code";

/**
 * "Poveži kodom": the other side's code, typed once, connects the two at once. A code
 * that does not exist is said inside the dialog, where the person can correct it.
 */
export function ConnectButton({
  side,
  variant = "primary",
}: {
  side: ConnectionSide;
  variant?: ButtonVariant;
}) {
  const [open, setOpen] = useState(false);
  const toast = useToast();
  const owner = side === "owner";

  return (
    <>
      <Button
        variant={variant}
        icon={<Link2 aria-hidden="true" className="size-5" />}
        onClick={() => setOpen(true)}
      >
        {t(owner ? "connections.connect.openOwner" : "connections.connect.openClinic")}
      </Button>
      {open ? (
        <FormDialog
          title={t(owner ? "connections.connect.titleOwner" : "connections.connect.titleClinic")}
          submitLabel={t("connections.connect.submit")}
          action={connectByCodeAction}
          onClose={() => setOpen(false)}
          onSuccess={(state) => {
            setOpen(false);
            if (state.message) toast.success(state.message);
          }}
        >
          {(state) => (
            <Input
              label={t(
                owner ? "connections.connect.fieldOwner" : "connections.connect.fieldClinic",
              )}
              name="code"
              hint={t(owner ? "connections.connect.hintOwner" : "connections.connect.hintClinic")}
              autoComplete="off"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              defaultValue={state.values?.code ?? ""}
              error={state.fieldErrors?.code}
            />
          )}
        </FormDialog>
      ) : null}
    </>
  );
}
