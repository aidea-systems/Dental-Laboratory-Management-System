"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { FormMessage } from "@/components/ui/form-message";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { t } from "@/lib/i18n";
import { idleState, type FormState } from "@/lib/validation/form-state";
import { openPriceListAction, savePriceListAction } from "../actions";
import type { PriceListData } from "../schemas";
import { FiguresError, FiguresToggle, moneyInput } from "./parts";
import { useFigures } from "./use-figures";

function PriceForm({
  clinicId,
  list,
  onSaved,
}: {
  clinicId: string;
  list: PriceListData;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    async (previous, formData) => {
      const result = await savePriceListAction(clinicId, previous, formData);
      if (result.status === "success") {
        if (result.message) toast.success(result.message);
        onSaved();
      }
      return result;
    },
    idleState,
  );

  if (list.rows.length === 0) {
    return <p className="mt-4 text-slate-700">{t("finance.prices.empty")}</p>;
  }

  return (
    <form action={formAction} noValidate className="mt-4 flex flex-col gap-4">
      <p className="text-slate-700">{t("finance.prices.note")}</p>
      <FormMessage reveal state={state.status === "error" ? state : { status: "idle" }} />
      <div className="grid gap-4 sm:grid-cols-2">
        {list.rows.map((row) => {
          const name = `price:${row.workTypeId}`;
          return (
            <Input
              key={row.workTypeId}
              label={t(row.isActive ? "finance.prices.field" : "finance.prices.inactive", {
                workType: row.name,
              })}
              name={name}
              optional
              inputMode="decimal"
              autoComplete="off"
              maxLength={20}
              defaultValue={state.values?.[name] ?? moneyInput(row.price)}
              error={state.fieldErrors?.[name]}
            />
          );
        })}
      </div>
      <div>
        <Button type="submit" loading={pending}>
          {t("finance.prices.submit")}
        </Button>
      </div>
    </form>
  );
}

/**
 * The price list of a clinic (SRS 18.2): one price per work type. A new job takes its
 * price from here; a job that exists keeps the price it has. Prices are figures like any
 * other, so the list is closed until the owner opens it (BUILD_PHASES 3.4).
 */
export function PriceList({ clinicId }: { clinicId: string }) {
  const figures = useFigures(() => openPriceListAction(clinicId), t("finance.prices.loadFailed"));

  return (
    <Card role="region" aria-label={t("finance.prices.pageTitle")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CardTitle>{t("finance.prices.pageTitle")}</CardTitle>
        <FiguresToggle
          isOpen={figures.data !== null}
          pending={figures.pending}
          onOpen={figures.open}
          onClose={figures.close}
          showLabel={t("finance.prices.show")}
        />
      </div>
      <CardDescription className="mt-1">{t("finance.prices.closedHint")}</CardDescription>
      <FiguresError message={figures.error} />
      {figures.data ? (
        <PriceForm clinicId={clinicId} list={figures.data} onSaved={figures.reload} />
      ) : null}
    </Card>
  );
}
