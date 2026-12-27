"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";
import { Button, buttonClasses } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { FormMessage } from "@/components/ui/form-message";
import { Input, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { t } from "@/lib/i18n";
import { idleState, type FormState } from "@/lib/validation/form-state";
import { saveTemplateAction } from "../actions";
import type { TemplateDetail } from "../queries";
import type { SavedTemplate } from "../schemas";
import { StageListEditor } from "./stage-list-editor";

interface TemplateEditorProps {
  /** The template to edit; leave out for a new one. */
  template?: TemplateDetail;
  suggestions: string[];
}

function TemplateForm({
  template,
  suggestions,
  onCreated,
}: TemplateEditorProps & { onCreated: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const [state, formAction, pending] = useActionState<FormState<SavedTemplate>, FormData>(
    saveTemplateAction.bind(null, template?.id ?? null),
    idleState as FormState<SavedTemplate>,
  );

  // Each result is announced once, whatever else makes this component render again.
  const announced = useRef<FormState<SavedTemplate> | null>(null);
  useEffect(() => {
    if (state.status !== "success" || announced.current === state) return;
    announced.current = state;
    if (state.message) toast.success(state.message);
    if (!template) {
      onCreated();
      router.push("/vlasnik/predlosci");
    }
  }, [state, template, toast, router, onCreated]);

  return (
    <form action={formAction} noValidate className="flex flex-col gap-6">
      <FormMessage reveal state={state.status === "error" ? state : { status: "idle" }} />

      <Card className="flex flex-col gap-4">
        <Input
          label={t("templates.name")}
          name="name"
          maxLength={120}
          defaultValue={state.values?.name ?? template?.name ?? ""}
          error={state.fieldErrors?.name}
        />
        <Textarea
          label={t("templates.description")}
          name="description"
          optional
          rows={2}
          maxLength={500}
          defaultValue={state.values?.description ?? template?.description ?? ""}
          error={state.fieldErrors?.description}
        />
      </Card>

      <Card>
        <CardTitle>{t("templates.stagesTitle")}</CardTitle>
        <CardDescription className="mt-1">{t("templates.independent")}</CardDescription>
        <CardDescription className="mt-1 mb-4">{t("stages.approvalHint")}</CardDescription>
        <StageListEditor
          initial={template?.stages ?? []}
          suggestions={suggestions}
          error={state.fieldErrors?.stages}
          showMissingNames={state.status === "error"}
        />
      </Card>

      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="submit" loading={pending}>
          {t("templates.save")}
        </Button>
        <Link href="/vlasnik/predlosci" className={buttonClasses({ variant: "secondary" })}>
          {t("common.cancel")}
        </Link>
      </div>
    </form>
  );
}

/**
 * The template editor: name, description and the ordered list of stages, saved together.
 *
 * Next.js keeps a page it navigates away from, with everything typed into it. After a new
 * template is saved the form is therefore replaced by a fresh one, so "Novi predložak"
 * opens empty the next time.
 */
export function TemplateEditor({ template, suggestions }: TemplateEditorProps) {
  const [version, setVersion] = useState(0);

  return (
    <TemplateForm
      key={version}
      template={template}
      suggestions={suggestions}
      onCreated={() => setVersion((current) => current + 1)}
    />
  );
}
