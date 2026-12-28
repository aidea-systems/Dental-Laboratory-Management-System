"use client";

import { MessageSquareText, Plus } from "lucide-react";
import { useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { ActionButton } from "@/components/ui/action-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { FormDialog } from "@/components/ui/form-dialog";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { t } from "@/lib/i18n";
import { createPhraseAction, setPhraseActiveAction, updatePhraseAction } from "../actions";
import type { NotePhrase } from "../queries";
import { PHRASE_MAX_LENGTH } from "../schemas";

function PhraseDialog({ phrase, onClose }: { phrase?: NotePhrase; onClose: () => void }) {
  const toast = useToast();

  return (
    <FormDialog
      title={phrase ? t("production.phrases.editTitle") : t("production.phrases.new")}
      submitLabel={t("common.save")}
      action={phrase ? updatePhraseAction.bind(null, phrase.id) : createPhraseAction}
      onClose={onClose}
      onSuccess={(state) => {
        onClose();
        if (state.message) toast.success(state.message);
      }}
    >
      {(state) => (
        <Input
          label={t("production.phrases.body")}
          name="body"
          maxLength={PHRASE_MAX_LENGTH}
          defaultValue={state.values?.body ?? phrase?.body ?? ""}
          error={state.fieldErrors?.body}
        />
      )}
    </FormDialog>
  );
}

/**
 * The owner's quick phrases (BUILD_PHASES Phase 5): sentences an employee adds to a
 * production note with one tap instead of typing them. A phrase that is no longer wanted
 * is taken out of use, not deleted.
 */
export function PhrasesManager({ phrases }: { phrases: NotePhrase[] }) {
  const [dialog, setDialog] = useState<"new" | NotePhrase | null>(null);

  return (
    <>
      <PageHeader
        title={t("production.phrases.title")}
        action={
          <Button
            icon={<Plus aria-hidden="true" className="size-5" />}
            onClick={() => setDialog("new")}
          >
            {t("production.phrases.new")}
          </Button>
        }
      />
      <p className="mb-4 text-slate-700">{t("production.phrases.hint")}</p>

      {phrases.length === 0 ? (
        <Card>
          <EmptyState
            icon={<MessageSquareText />}
            title={t("production.phrases.empty")}
            description={t("production.phrases.emptyHint")}
          />
        </Card>
      ) : (
        <ul className="flex flex-col gap-3">
          {phrases.map((phrase) => (
            <li key={phrase.id}>
              <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="flex min-w-0 flex-wrap items-center gap-2 text-lg text-slate-900">
                  <span className="break-words">{phrase.body}</span>
                  {phrase.isActive ? null : (
                    <Badge tone="warning">{t("production.phrases.inactive")}</Badge>
                  )}
                </p>
                <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
                  <Button variant="secondary" onClick={() => setDialog(phrase)}>
                    {t("production.phrases.edit")}
                    <span className="sr-only">{` ${phrase.body}`}</span>
                  </Button>
                  {phrase.isActive ? (
                    <ActionButton
                      action={setPhraseActiveAction.bind(null, phrase.id, false)}
                      successMessage={t("production.phrases.deactivated")}
                    >
                      {t("production.phrases.deactivate")}
                      <span className="sr-only">{` ${phrase.body}`}</span>
                    </ActionButton>
                  ) : (
                    <ActionButton
                      action={setPhraseActiveAction.bind(null, phrase.id, true)}
                      successMessage={t("production.phrases.activated")}
                    >
                      {t("production.phrases.activate")}
                      <span className="sr-only">{` ${phrase.body}`}</span>
                    </ActionButton>
                  )}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      {dialog === "new" ? <PhraseDialog onClose={() => setDialog(null)} /> : null}
      {dialog && dialog !== "new" ? (
        <PhraseDialog phrase={dialog} onClose={() => setDialog(null)} />
      ) : null}
    </>
  );
}
