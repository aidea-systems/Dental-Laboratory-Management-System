"use client";

import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { formatDate, formatQuantity } from "@/lib/format";
import { t } from "@/lib/i18n";
import type { LotOption, MaterialOption } from "../queries";
import { MAX_STAGE_MATERIALS } from "../rules";
import {
  EMPTY_MATERIAL_ROW,
  materialRowKey,
  MATERIALS_FIELD,
  type MaterialRow,
  type StageMaterials,
} from "../stage-materials";

/** "Cirkon disk (Ivoclar)": the manufacturer tells two materials of one name apart. */
export function materialLabel(material: Pick<MaterialOption, "name" | "manufacturer">): string {
  return material.manufacturer ? `${material.name} (${material.manufacturer})` : material.name;
}

/** "LOT A123 · preostalo 12 g · rok 27.12.2026.": the unit always beside the quantity. */
export function lotLabel(lot: LotOption, unit: string): string {
  const left = t("materials.step.lotLeft", {
    lot: lot.lotNumber,
    remaining: formatQuantity(lot.remaining, unit),
  });
  return lot.expiryDate
    ? `${left} · ${t("materials.step.lotExpiry", { date: formatDate(lot.expiryDate) })}`
    : left;
}

/**
 * The material step of "Završi fazu" (SRS 7.3, 12.3; BUILD_PHASES Phase 6): rows of
 * material, LOT and quantity, or the explicit "Nije korišten materijal". One of the two
 * must be chosen; the form is refused with neither.
 *
 * The materials the person used most recently come first, and within a material the LOT
 * that expires first. An expired LOT, and one with nothing left, is not offered.
 *
 * The step is sent as one hidden field. Whoever uses this keeps the value.
 */
export function MaterialFields({
  value,
  onChange,
  options,
  errors,
  onMissingMaterial,
  onMissingLot,
}: {
  value: StageMaterials;
  onChange: (value: StageMaterials) => void;
  options: MaterialOption[];
  errors?: Record<string, string | undefined>;
  /** An employee can add a material that is not on the list (D23); the row to put it in. */
  onMissingMaterial?: (rowIndex: number) => void;
  /** And a LOT that is not on the list. */
  onMissingLot?: (rowIndex: number) => void;
}) {
  const setRow = (index: number, row: MaterialRow) =>
    onChange({
      none: false,
      rows: value.rows.map((current, position) => (position === index ? row : current)),
    });
  const addRow = () => onChange({ none: false, rows: [...value.rows, EMPTY_MATERIAL_ROW] });
  const removeRow = (index: number) =>
    onChange({ ...value, rows: value.rows.filter((_, position) => position !== index) });

  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-2 text-sm font-medium text-slate-800">
        {t("materials.step.title")}
      </legend>
      <input type="hidden" name={MATERIALS_FIELD} value={JSON.stringify(value)} />

      {errors?.[MATERIALS_FIELD] ? (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 font-medium text-red-900">
          {errors[MATERIALS_FIELD]}
        </p>
      ) : null}

      {value.rows.map((row, index) => {
        const material = options.find((option) => option.id === row.materialId) ?? null;
        const rowError = errors?.[materialRowKey(index)];
        const number = index + 1;
        return (
          <div
            key={index}
            role="group"
            aria-label={t("materials.step.row", { number })}
            className="flex flex-col gap-3 rounded-xl border border-slate-300 bg-slate-50 p-3"
          >
            <Select
              label={t("materials.step.material")}
              placeholder={t("materials.step.selectMaterial")}
              value={row.materialId}
              onChange={(event) =>
                setRow(index, { ...row, materialId: event.target.value, lotId: "" })
              }
            >
              {options.map((option) => (
                <option key={option.id} value={option.id}>
                  {materialLabel(option)}
                </option>
              ))}
            </Select>

            {material && material.lots.length === 0 ? (
              <p className="rounded-xl bg-amber-50 px-3.5 py-3 text-amber-900">
                {t("materials.step.noLots")}
              </p>
            ) : (
              <Select
                label={t("materials.step.lot")}
                placeholder={t("materials.step.selectLot")}
                value={row.lotId}
                disabled={!material}
                onChange={(event) => setRow(index, { ...row, lotId: event.target.value })}
              >
                {(material?.lots ?? []).map((lot) => (
                  <option key={lot.id} value={lot.id}>
                    {lotLabel(lot, material?.unit ?? "")}
                  </option>
                ))}
              </Select>
            )}

            <Input
              label={
                material
                  ? t("materials.step.quantityIn", { unit: material.unit })
                  : t("materials.step.quantity")
              }
              inputMode="decimal"
              autoComplete="off"
              maxLength={20}
              value={row.quantity}
              onChange={(event) => setRow(index, { ...row, quantity: event.target.value })}
            />

            {rowError ? (
              <p role="alert" className="font-medium text-red-800">
                {rowError}
              </p>
            ) : null}

            <div className="flex flex-wrap gap-2">
              {onMissingLot && material ? (
                <Button variant="ghost" onClick={() => onMissingLot(index)}>
                  {t("materials.missing.lotButton")}
                  <span className="sr-only">{` ${t("materials.step.row", { number })}`}</span>
                </Button>
              ) : null}
              <Button
                variant="ghost"
                icon={<Trash2 aria-hidden="true" className="size-5" />}
                onClick={() => removeRow(index)}
              >
                {t("materials.step.remove")}
                <span className="sr-only">{` ${t("materials.step.row", { number })}`}</span>
              </Button>
            </div>
          </div>
        );
      })}

      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {value.rows.length < MAX_STAGE_MATERIALS ? (
          <Button
            variant="secondary"
            icon={<Plus aria-hidden="true" className="size-5" />}
            onClick={addRow}
          >
            {value.rows.length === 0 ? t("materials.step.add") : t("materials.step.addAnother")}
          </Button>
        ) : null}
        {onMissingMaterial ? (
          <Button
            variant="ghost"
            onClick={() => {
              // The new material goes into an empty last row, or into a new one.
              const last = value.rows.length - 1;
              const free = last >= 0 && value.rows[last]?.materialId === "";
              if (!free) addRow();
              onMissingMaterial(free ? last : value.rows.length);
            }}
          >
            {t("materials.missing.materialButton")}
          </Button>
        ) : null}
      </div>

      <Checkbox
        label={t("materials.step.none")}
        checked={value.none}
        onChange={(event) =>
          onChange(event.target.checked ? { none: true, rows: [] } : { ...value, none: false })
        }
      />
    </fieldset>
  );
}
