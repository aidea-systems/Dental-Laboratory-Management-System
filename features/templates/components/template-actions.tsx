"use client";

import { Copy } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ActionButton } from "@/components/ui/action-button";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/form-dialog";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { t } from "@/lib/i18n";
import { duplicateTemplateAction, setTemplateActiveAction } from "../actions";
import type { SavedTemplate } from "../schemas";

/**
 * What can be done with a saved template besides editing it: copy it under a new name, and
 * stop or start offering it for new jobs. Neither changes any existing job.
 */
export function TemplateActions({
  template,
}: {
  template: { id: string; name: string; isActive: boolean };
}) {
  const router = useRouter();
  const toast = useToast();
  const [copying, setCopying] = useState(false);

  return (
    <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
      <Button
        variant="secondary"
        icon={<Copy aria-hidden="true" className="size-5" />}
        onClick={() => setCopying(true)}
      >
        {t("templates.duplicate")}
      </Button>
      {template.isActive ? (
        <ActionButton
          action={setTemplateActiveAction.bind(null, template.id, false)}
          successMessage={t("templates.deactivated")}
        >
          {t("templates.deactivate")}
        </ActionButton>
      ) : (
        <ActionButton
          action={setTemplateActiveAction.bind(null, template.id, true)}
          successMessage={t("templates.activated")}
        >
          {t("templates.activate")}
        </ActionButton>
      )}

      {copying ? (
        <FormDialog<SavedTemplate>
          title={t("templates.duplicateTitle")}
          description={t("templates.duplicateDescription")}
          submitLabel={t("templates.duplicateSubmit")}
          action={duplicateTemplateAction.bind(null, template.id)}
          onClose={() => setCopying(false)}
          onSuccess={(state) => {
            setCopying(false);
            if (state.message) toast.success(state.message);
            if (state.data) router.push(`/vlasnik/predlosci/${state.data.id}`);
          }}
        >
          {(state) => (
            <Input
              label={t("templates.duplicateName")}
              name="name"
              maxLength={120}
              defaultValue={
                state.values?.name ?? t("templates.duplicateSuggestion", { name: template.name })
              }
              error={state.fieldErrors?.name}
            />
          )}
        </FormDialog>
      ) : null}
    </div>
  );
}
