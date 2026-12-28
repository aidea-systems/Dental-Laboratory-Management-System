"use client";

import { Plus } from "lucide-react";
import { useLayoutEffect, useState, useTransition } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { FormDialog } from "@/components/ui/form-dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { formatDateTime, formatDecimal, formatMoney, formatQuantity } from "@/lib/format";
import { t } from "@/lib/i18n";
import { addStageMaterialAction, getJobMaterialCostsAction } from "../actions";
import type { MaterialOption, StageMaterialItem } from "../queries";
import type { JobMaterialCosts } from "../schemas";
import { lotLabel, materialLabel } from "./material-fields";
import { ReverseEntryButton } from "./stock-dialogs";

export interface StageName {
  id: string;
  name: string;
}

/** A price per unit keeps up to four decimals: the average of two purchases. */
function unitCostText(value: number | null, unit: string): string {
  if (value === null) return t("materials.cost.unknown");
  return t("materials.cost.perUnit", {
    price: formatDecimal(value, { minDecimals: 2, maxDecimals: 4 }),
    unit,
  });
}

function AddMaterialDialog({
  stages,
  options,
  onClose,
}: {
  stages: StageName[];
  options: MaterialOption[];
  onClose: () => void;
}) {
  const toast = useToast();
  const [stageId, setStageId] = useState(stages.length === 1 ? (stages[0]?.id ?? "") : "");
  const [materialId, setMaterialId] = useState("");
  const [lotId, setLotId] = useState("");
  const material = options.find((option) => option.id === materialId) ?? null;

  return (
    <FormDialog
      title={t("materials.job.addTitle")}
      description={t("materials.job.addHint")}
      submitLabel={t("materials.job.addSubmit")}
      // The stage is part of the address of the action, so it is read when the form is sent.
      action={(previous, formData) => addStageMaterialAction(stageId, previous, formData)}
      onClose={onClose}
      onSuccess={(state) => {
        onClose();
        if (state.message) toast.success(state.message);
      }}
    >
      {(state) => (
        <>
          <Select
            label={t("materials.job.stage")}
            placeholder={t("materials.job.selectStage")}
            value={stageId}
            onChange={(event) => setStageId(event.target.value)}
            error={
              stageId === "" && state.status === "error"
                ? t("materials.job.stageRequired")
                : undefined
            }
          >
            {stages.map((stage) => (
              <option key={stage.id} value={stage.id}>
                {stage.name}
              </option>
            ))}
          </Select>
          <Select
            label={t("materials.step.material")}
            placeholder={t("materials.step.selectMaterial")}
            value={materialId}
            onChange={(event) => {
              setMaterialId(event.target.value);
              setLotId("");
            }}
          >
            {options.map((option) => (
              <option key={option.id} value={option.id}>
                {materialLabel(option)}
              </option>
            ))}
          </Select>
          <Select
            label={t("materials.step.lot")}
            name="lotId"
            placeholder={t("materials.step.selectLot")}
            value={lotId}
            disabled={!material}
            onChange={(event) => setLotId(event.target.value)}
            error={state.fieldErrors?.lotId}
          >
            {(material?.lots ?? []).map((lot) => (
              <option key={lot.id} value={lot.id}>
                {lotLabel(lot, material?.unit ?? "")}
              </option>
            ))}
          </Select>
          <Input
            label={
              material
                ? t("materials.step.quantityIn", { unit: material.unit })
                : t("materials.step.quantity")
            }
            name="quantity"
            inputMode="decimal"
            autoComplete="off"
            maxLength={20}
            defaultValue={state.values?.quantity ?? ""}
            error={state.fieldErrors?.quantity}
          />
        </>
      )}
    </FormDialog>
  );
}

/**
 * What a job's materials cost (SRS 20.2). Closed every time the card is shown, and the
 * figures are asked for only when the owner opens it (BUILD_PHASES 3.4). A LOT without a
 * price makes the cost incomplete, never lower (D24).
 */
function MaterialCost({ jobId }: { jobId: string }) {
  const [costs, setCosts] = useState<JobMaterialCosts | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // The page is hidden, not removed, when the owner goes elsewhere: the figures must not
  // still be open on the way back.
  useLayoutEffect(
    () => () => {
      setCosts(null);
      setError(null);
    },
    [],
  );

  function open() {
    startTransition(async () => {
      const result = await getJobMaterialCostsAction(jobId);
      if (result.status === "success" && result.data) {
        setCosts(result.data);
        setError(null);
      } else {
        setError(result.message ?? t("materials.cost.loadFailed"));
      }
    });
  }

  const missing = costs?.lines.filter((line) => line.cost === null) ?? [];

  return (
    <section
      aria-label={t("materials.cost.section")}
      className="mt-5 border-t border-slate-200 pt-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-semibold text-slate-900">{t("materials.cost.section")}</h3>
        {costs ? (
          <Button variant="secondary" size="sm" onClick={() => setCosts(null)}>
            {t("materials.cost.hide")}
          </Button>
        ) : (
          <Button variant="secondary" loading={pending} onClick={open}>
            {t("materials.cost.show")}
          </Button>
        )}
      </div>
      {error ? (
        <p role="alert" className="mt-3 font-medium text-red-800">
          {error}
        </p>
      ) : null}
      {costs ? (
        costs.lines.length === 0 ? (
          <p className="mt-3 text-slate-700">{t("materials.cost.nothingUsed")}</p>
        ) : (
          <>
            <ul className="mt-3 flex flex-col gap-2">
              {costs.lines.map((line) => (
                <li
                  key={`${line.materialName}-${line.lotNumber}`}
                  className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rounded-xl bg-slate-50 px-3 py-2"
                >
                  <span className="min-w-0 break-words text-slate-900">
                    {t("materials.job.entry", {
                      material: line.materialName,
                      lot: line.lotNumber,
                      quantity: formatQuantity(line.quantity, line.unit),
                    })}
                  </span>
                  <span className="text-slate-700">
                    {`${unitCostText(line.unitCost, line.unit)} · ${
                      line.cost === null ? t("materials.cost.noPrice") : formatMoney(line.cost)
                    }`}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-3 flex flex-wrap items-center gap-2 text-lg font-semibold text-slate-900">
              <span>
                {costs.complete
                  ? t("materials.cost.total", { total: formatMoney(costs.total) })
                  : t("materials.cost.totalKnown", { total: formatMoney(costs.total) })}
              </span>
              {costs.complete ? null : (
                <Badge tone="warning">{t("materials.cost.incomplete")}</Badge>
              )}
            </p>
            {costs.complete ? null : (
              <p className="mt-1 text-slate-700">
                {t("materials.cost.incompleteHint", {
                  lots: missing
                    .map((line) =>
                      t("materials.cost.lotOf", {
                        lot: line.lotNumber,
                        material: line.materialName,
                      }),
                    )
                    .join(", "),
                })}
              </p>
            )}
          </>
        )
      ) : null}
    </section>
  );
}

/**
 * The materials of a job on the owner's card (SRS 12.4: consumption per job and per
 * stage): what each stage used, who recorded it and when. A wrong entry is taken back with
 * "Storniraj" and stays listed, marked; the right one is added with "Dodaj utrošak".
 */
export function JobMaterials({
  jobId,
  stages,
  completedStages,
  items,
  options,
}: {
  jobId: string;
  /** Every stage, in order, for the headings. */
  stages: StageName[];
  /** The stages material can be added to. */
  completedStages: StageName[];
  items: StageMaterialItem[];
  options: MaterialOption[];
}) {
  const [adding, setAdding] = useState(false);
  const groups = stages
    .map((stage) => ({ stage, items: items.filter((item) => item.stageId === stage.id) }))
    .filter((group) => group.items.length > 0);

  return (
    <Card role="region" aria-label={t("materials.job.title")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CardTitle>{t("materials.job.title")}</CardTitle>
        {completedStages.length > 0 ? (
          <Button
            variant="secondary"
            icon={<Plus aria-hidden="true" className="size-5" />}
            onClick={() => setAdding(true)}
          >
            {t("materials.job.add")}
          </Button>
        ) : null}
      </div>
      <CardDescription className="mt-1">{t("materials.job.hint")}</CardDescription>

      {groups.length === 0 ? (
        <p className="mt-4 text-slate-700">{t("materials.job.empty")}</p>
      ) : (
        <div className="mt-4 flex flex-col gap-4">
          {groups.map(({ stage, items: stageItems }) => (
            <div key={stage.id}>
              <p className="font-semibold break-words text-slate-900">{stage.name}</p>
              <ul className="mt-2 flex flex-col gap-2">
                {stageItems.map((item) => {
                  const entry = t("materials.job.entry", {
                    material: item.materialName,
                    lot: item.lotNumber,
                    quantity: formatQuantity(item.quantity, item.unit),
                  });
                  return (
                    <li
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3"
                    >
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-2">
                          <span
                            className={
                              item.reversed
                                ? "break-words text-slate-600 line-through"
                                : "break-words text-slate-900"
                            }
                          >
                            {entry}
                          </span>
                          {item.reversed ? (
                            <Badge tone="warning">{t("materials.history.reversed")}</Badge>
                          ) : null}
                        </p>
                        <p className="text-sm text-slate-600">
                          {`${item.employeeName ?? t("production.assignments.unknown")} · ${formatDateTime(item.createdAt)}`}
                        </p>
                      </div>
                      {item.reversed ? null : (
                        <ReverseEntryButton
                          transactionId={item.id}
                          subject={entry}
                          mayGoNegative={false}
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}

      <MaterialCost jobId={jobId} />

      {adding ? (
        <AddMaterialDialog
          stages={completedStages}
          options={options}
          onClose={() => setAdding(false)}
        />
      ) : null}
    </Card>
  );
}
