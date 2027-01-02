"use client";

import { ScrollText } from "lucide-react";
import { useLayoutEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-input";
import { FormDialog } from "@/components/ui/form-dialog";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { t } from "@/lib/i18n";
import { openDeclarationAction, saveDeclarationAction } from "../actions";
import { saveDeclarationPdf } from "../declaration-pdf";
import { DECLARATION_PLACE_MAX, type DeclarationDocument } from "../schemas";

/**
 * "Preuzmi izjavu" beside an invoice made from jobs (the owner, 2027-01-02): the
 * declaration of the products on it, on the laboratory's form. The press opens the
 * number (one more than the number used last, or the one this declaration has), the
 * place (the city of the laboratory's address) and the day (today), or what was saved
 * for this declaration before; the owner may change each, every time. The sheet is then
 * drawn in the browser and saved.
 */
export function DeclarationButton({ invoice }: { invoice: { id: string; number: string } }) {
  const toast = useToast();
  const [declaration, setDeclaration] = useState<DeclarationDocument | null>(null);
  const [pending, startTransition] = useTransition();

  // The page is hidden, not removed, when the owner goes elsewhere: no open form, and no
  // patient's data kept, on return.
  useLayoutEffect(() => () => setDeclaration(null), []);

  function open() {
    startTransition(async () => {
      const result = await openDeclarationAction(invoice.id);
      if (result.status === "success" && result.data) setDeclaration(result.data);
      else toast.error(result.message ?? t("invoices.errors.notFound"));
    });
  }

  return (
    <>
      <Button
        variant="secondary"
        loading={pending}
        icon={<ScrollText aria-hidden="true" className="size-5" />}
        onClick={open}
      >
        {t("declarations.button")}
        <span className="sr-only">{` ${t("declarations.ofInvoice", { number: invoice.number })}`}</span>
      </Button>
      {declaration ? (
        <FormDialog<DeclarationDocument>
          title={t("declarations.title", { number: invoice.number })}
          description={`${t(
            declaration.number === null ? "declarations.hintNew" : "declarations.hintExisting",
          )} ${t("declarations.placeHint")} ${t("declarations.byHand")}`}
          submitLabel={t("declarations.submit")}
          action={saveDeclarationAction.bind(null, invoice.id)}
          onClose={() => setDeclaration(null)}
          onSuccess={(state) => {
            setDeclaration(null);
            if (!state.data) return;
            void saveDeclarationPdf(state.data).then((saved) => {
              if (!saved) toast.error(t("declarations.failed"));
            });
          }}
        >
          {(state) => (
            <>
              <Input
                label={t("declarations.number")}
                name="number"
                inputMode="numeric"
                autoComplete="off"
                maxLength={6}
                defaultValue={
                  state.values?.number ?? String(declaration.number ?? declaration.proposedNumber)
                }
                error={state.fieldErrors?.number}
              />
              <Input
                label={t("declarations.place")}
                name="place"
                autoComplete="off"
                maxLength={DECLARATION_PLACE_MAX}
                defaultValue={state.values?.place ?? declaration.place ?? ""}
                error={state.fieldErrors?.place}
              />
              <DateInput
                label={t("declarations.date")}
                name="issuedOn"
                defaultValue={state.values?.issuedOn ?? declaration.issuedOn}
                error={state.fieldErrors?.issuedOn}
              />
            </>
          )}
        </FormDialog>
      ) : null}
    </>
  );
}
