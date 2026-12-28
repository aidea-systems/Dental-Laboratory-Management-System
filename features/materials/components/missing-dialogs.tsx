"use client";

import { useState } from "react";
import { DateInput } from "@/components/ui/date-input";
import { FormDialog } from "@/components/ui/form-dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { t } from "@/lib/i18n";
import { addMissingLotAction, addMissingMaterialAction } from "../actions";
import type { MaterialOption } from "../queries";
import {
  LOT_NUMBER_MAX,
  MATERIAL_MANUFACTURER_MAX,
  MATERIAL_NAME_MAX,
  MATERIAL_UNITS,
  unitName,
} from "../rules";
import type { AddedLot, AddedMaterial } from "../schemas";
import { materialLabel } from "./material-fields";

// What an employee adds while completing a stage when the material or the LOT in their
// hand is not on the list (SRS 12.3, D23). The entry can be used at once and goes to the
// owner's review list. No price and no supplier is asked for, here or anywhere an employee
// can reach.

export function UnitSelect({
  value,
  onChange,
  error,
  disabled,
  hint,
}: {
  value: string;
  onChange: (value: string) => void;
  error?: string;
  disabled?: boolean;
  hint?: string;
}) {
  return (
    <Select
      label={t("materials.form.unit")}
      name="unit"
      hint={hint}
      placeholder={t("materials.form.selectUnit")}
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
      error={error}
    >
      {MATERIAL_UNITS.map((unit) => (
        <option key={unit} value={unit}>
          {unitName(unit)}
        </option>
      ))}
    </Select>
  );
}

export function MissingMaterialDialog({
  onClose,
  onAdded,
}: {
  onClose: () => void;
  onAdded: (materialId: string) => void;
}) {
  const toast = useToast();
  const [unit, setUnit] = useState("");

  return (
    <FormDialog<AddedMaterial>
      title={t("materials.missing.materialTitle")}
      description={t("materials.missing.materialHint")}
      submitLabel={t("materials.missing.materialSubmit")}
      action={addMissingMaterialAction}
      onClose={onClose}
      onSuccess={(state) => {
        if (state.data) onAdded(state.data.materialId);
        onClose();
        if (state.message) toast.success(state.message);
      }}
    >
      {(state) => (
        <>
          <Input
            label={t("materials.form.name")}
            name="name"
            maxLength={MATERIAL_NAME_MAX}
            defaultValue={state.values?.name ?? ""}
            error={state.fieldErrors?.name}
          />
          <UnitSelect
            value={unit}
            onChange={setUnit}
            hint={t("materials.form.unitHint")}
            error={state.fieldErrors?.unit}
          />
          <Input
            label={t("materials.form.manufacturer")}
            name="manufacturer"
            optional
            maxLength={MATERIAL_MANUFACTURER_MAX}
            defaultValue={state.values?.manufacturer ?? ""}
            error={state.fieldErrors?.manufacturer}
          />
        </>
      )}
    </FormDialog>
  );
}

export function MissingLotDialog({
  material,
  onClose,
  onAdded,
}: {
  material: Pick<MaterialOption, "id" | "name" | "manufacturer" | "unit">;
  onClose: () => void;
  onAdded: (lotId: string) => void;
}) {
  const toast = useToast();

  return (
    <FormDialog<AddedLot>
      title={t("materials.missing.lotTitle")}
      description={t("materials.missing.lotHint", { material: materialLabel(material) })}
      submitLabel={t("materials.missing.lotSubmit")}
      action={addMissingLotAction}
      onClose={onClose}
      onSuccess={(state) => {
        if (state.data) onAdded(state.data.lotId);
        onClose();
        if (state.message) toast.success(state.message);
      }}
    >
      {(state) => (
        <>
          <input type="hidden" name="materialId" value={material.id} />
          <Input
            label={t("materials.lot.number")}
            name="lotNumber"
            autoComplete="off"
            maxLength={LOT_NUMBER_MAX}
            defaultValue={state.values?.lotNumber ?? ""}
            error={state.fieldErrors?.lotNumber}
          />
          <Input
            label={t("materials.missing.received", { unit: material.unit })}
            name="quantity"
            hint={t("materials.missing.receivedHint")}
            inputMode="decimal"
            autoComplete="off"
            maxLength={20}
            defaultValue={state.values?.quantity ?? ""}
            error={state.fieldErrors?.quantity}
          />
          <DateInput
            label={t("materials.lot.expiry")}
            name="expiryDate"
            optional
            defaultValue={state.values?.expiryDate ?? ""}
            error={state.fieldErrors?.expiryDate}
          />
        </>
      )}
    </FormDialog>
  );
}
