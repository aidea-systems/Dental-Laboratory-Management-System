"use client";

import { Download, FilePlus2, PackagePlus, Pencil, Plus, Undo2 } from "lucide-react";
import { useId, useRef, useState, useTransition } from "react";
import { ActionButton } from "@/components/ui/action-button";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DateInput } from "@/components/ui/date-input";
import { FormDialog } from "@/components/ui/form-dialog";
import { Input, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { formatQuantity, todayInZagreb } from "@/lib/format";
import { t } from "@/lib/i18n";
import {
  adjustStockAction,
  createMaterialAction,
  getPurchaseDocumentUrlAction,
  receiveMaterialAction,
  reverseTransactionAction,
  setLotCostAction,
  updateLotAction,
  updateMaterialAction,
} from "../actions";
import type { LotRecord, MaterialRecord, PurchaseDocument } from "../queries";
import {
  LOT_NUMBER_MAX,
  MATERIAL_CATEGORY_MAX,
  MATERIAL_DESCRIPTION_MAX,
  MATERIAL_MANUFACTURER_MAX,
  MATERIAL_NAME_MAX,
  PURCHASE_DOCUMENT_ACCEPT,
  purchaseDocumentProblem,
  STOCK_REASON_MAX,
  SUPPLIER_MAX,
} from "../rules";
import type { AddedMaterial, DocumentLink, ReceivedMaterial } from "../schemas";
import { uploadPurchaseDocument } from "../upload-document";
import { UnitSelect } from "./missing-dialogs";

// The owner's dialogs of the stock screens (SRS 12; BUILD_PHASES Phase 6). Each sends one
// form to one database function; an error is shown inside the dialog.

/** Suggestions for a text field: what was typed before, offered while typing. */
function Suggestions({ id, values }: { id: string; values: string[] }) {
  return (
    <datalist id={id}>
      {values.map((value) => (
        <option key={value} value={value} />
      ))}
    </datalist>
  );
}

export interface MaterialSuggestions {
  categories: string[];
  manufacturers: string[];
  suppliers: string[];
}

function MaterialDialog({
  material,
  suggestions,
  onClose,
}: {
  material?: MaterialRecord;
  suggestions: MaterialSuggestions;
  onClose: () => void;
}) {
  const toast = useToast();
  const listId = useId();
  const [unit, setUnit] = useState(material?.unit ?? "");
  const fields = (state: {
    values?: Record<string, string>;
    fieldErrors?: Record<string, string>;
  }) => (
    <>
      <Input
        label={t("materials.form.name")}
        name="name"
        maxLength={MATERIAL_NAME_MAX}
        defaultValue={state.values?.name ?? material?.name ?? ""}
        error={state.fieldErrors?.name}
      />
      {/* A disabled field is not sent: the unit that cannot change goes along hidden. */}
      {material?.unitInUse ? <input type="hidden" name="unit" value={unit} /> : null}
      <UnitSelect
        value={unit}
        onChange={setUnit}
        disabled={material?.unitInUse}
        hint={material?.unitInUse ? t("materials.form.unitLocked") : t("materials.form.unitHint")}
        error={state.fieldErrors?.unit}
      />
      <Input
        label={t("materials.form.category")}
        name="category"
        optional
        list={`${listId}-categories`}
        maxLength={MATERIAL_CATEGORY_MAX}
        defaultValue={state.values?.category ?? material?.category ?? ""}
        error={state.fieldErrors?.category}
      />
      <Suggestions id={`${listId}-categories`} values={suggestions.categories} />
      <Input
        label={t("materials.form.manufacturer")}
        name="manufacturer"
        optional
        list={`${listId}-manufacturers`}
        maxLength={MATERIAL_MANUFACTURER_MAX}
        defaultValue={state.values?.manufacturer ?? material?.manufacturer ?? ""}
        error={state.fieldErrors?.manufacturer}
      />
      <Suggestions id={`${listId}-manufacturers`} values={suggestions.manufacturers} />
      <Input
        label={unit ? t("materials.form.minStockIn", { unit }) : t("materials.form.minStock")}
        name="minStock"
        optional
        hint={t("materials.form.minStockHint")}
        inputMode="decimal"
        autoComplete="off"
        maxLength={20}
        defaultValue={
          state.values?.minStock ??
          (material?.minStock === null || material?.minStock === undefined
            ? ""
            : formatQuantity(material.minStock))
        }
        error={state.fieldErrors?.minStock}
      />
      <Textarea
        label={t("materials.form.description")}
        name="description"
        optional
        rows={3}
        maxLength={MATERIAL_DESCRIPTION_MAX}
        defaultValue={state.values?.description ?? material?.description ?? ""}
        error={state.fieldErrors?.description}
      />
    </>
  );

  return material ? (
    <FormDialog
      title={t("materials.form.editTitle")}
      submitLabel={t("common.save")}
      action={updateMaterialAction.bind(null, material.id)}
      onClose={onClose}
      onSuccess={(state) => {
        onClose();
        if (state.message) toast.success(state.message);
      }}
    >
      {fields}
    </FormDialog>
  ) : (
    <FormDialog<AddedMaterial>
      title={t("materials.form.newTitle")}
      submitLabel={t("materials.form.create")}
      action={createMaterialAction}
      onClose={onClose}
      onSuccess={(state) => {
        onClose();
        if (state.message) toast.success(state.message);
      }}
    >
      {fields}
    </FormDialog>
  );
}

export function NewMaterialButton({ suggestions }: { suggestions: MaterialSuggestions }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button icon={<Plus aria-hidden="true" className="size-5" />} onClick={() => setOpen(true)}>
        {t("materials.form.new")}
      </Button>
      {open ? <MaterialDialog suggestions={suggestions} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

export function EditMaterialButton({
  material,
  suggestions,
}: {
  material: MaterialRecord;
  suggestions: MaterialSuggestions;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="secondary"
        icon={<Pencil aria-hidden="true" className="size-5" />}
        onClick={() => setOpen(true)}
      >
        {t("materials.form.edit")}
      </Button>
      {open ? (
        <MaterialDialog
          material={material}
          suggestions={suggestions}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}

/**
 * "Zaprimi materijal" (SRS 12.5): supplier, LOT, quantity, price per unit, date, and
 * optionally the invoice or delivery note. The document is sent after the purchase is
 * saved; if sending fails the purchase stays, and the document can be added beside it.
 */
export function ReceiveMaterialButton({
  material,
  lotNumbers,
  suppliers,
}: {
  material: Pick<MaterialRecord, "id" | "name" | "unit">;
  lotNumbers: string[];
  suppliers: string[];
}) {
  const toast = useToast();
  const listId = useId();
  const fileId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | undefined>();

  function close() {
    setOpen(false);
    setChosen(null);
    setFileError(undefined);
  }

  return (
    <>
      <Button
        icon={<PackagePlus aria-hidden="true" className="size-5" />}
        onClick={() => setOpen(true)}
      >
        {t("materials.receive.button")}
      </Button>
      {open ? (
        <FormDialog<ReceivedMaterial>
          title={t("materials.receive.title", { material: material.name })}
          description={t("materials.receive.hint")}
          submitLabel={t("materials.receive.submit")}
          action={receiveMaterialAction.bind(null, material.id)}
          onClose={close}
          onSuccess={(state) => {
            const file = chosen;
            const purchaseId = state.data?.purchaseId;
            close();
            if (state.message) toast.success(state.message);
            if (file && purchaseId) {
              void uploadPurchaseDocument(purchaseId, file).then((result) => {
                if (result.ok) toast.success(t("materials.documents.added"));
                else toast.error(t("materials.documents.notSent", { reason: result.message }));
              });
            }
          }}
        >
          {(state) => (
            <>
              <Input
                label={t("materials.receive.supplier")}
                name="supplier"
                list={`${listId}-suppliers`}
                maxLength={SUPPLIER_MAX}
                defaultValue={state.values?.supplier ?? ""}
                error={state.fieldErrors?.supplier}
              />
              <Suggestions id={`${listId}-suppliers`} values={suppliers} />
              <Input
                label={t("materials.lot.number")}
                name="lotNumber"
                hint={t("materials.receive.lotHint")}
                list={`${listId}-lots`}
                autoComplete="off"
                maxLength={LOT_NUMBER_MAX}
                defaultValue={state.values?.lotNumber ?? ""}
                error={state.fieldErrors?.lotNumber}
              />
              <Suggestions id={`${listId}-lots`} values={lotNumbers} />
              <Input
                label={t("materials.receive.quantity", { unit: material.unit })}
                name="quantity"
                inputMode="decimal"
                autoComplete="off"
                maxLength={20}
                defaultValue={state.values?.quantity ?? ""}
                error={state.fieldErrors?.quantity}
              />
              <Input
                label={t("materials.receive.unitPrice", { unit: material.unit })}
                name="unitPrice"
                hint={t("materials.receive.unitPriceHint")}
                inputMode="decimal"
                autoComplete="off"
                maxLength={20}
                defaultValue={state.values?.unitPrice ?? ""}
                error={state.fieldErrors?.unitPrice}
              />
              <DateInput
                label={t("materials.receive.purchaseDate")}
                name="purchaseDate"
                defaultValue={state.values?.purchaseDate ?? todayInZagreb()}
                error={state.fieldErrors?.purchaseDate}
              />
              <DateInput
                label={t("materials.lot.expiry")}
                name="expiryDate"
                optional
                defaultValue={state.values?.expiryDate ?? ""}
                error={state.fieldErrors?.expiryDate}
              />
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-medium text-slate-800" id={`${fileId}-label`}>
                  {`${t("materials.documents.field")} ${t("common.optional")}`}
                </span>
                <span className="text-sm text-slate-600">{t("materials.documents.fieldHint")}</span>
                {/* The browser's own file button is hidden: it speaks the browser's language. */}
                <input
                  ref={input}
                  id={fileId}
                  type="file"
                  accept={PURCHASE_DOCUMENT_ACCEPT}
                  aria-labelledby={`${fileId}-label`}
                  className="sr-only"
                  tabIndex={-1}
                  onChange={(event) => {
                    const file = event.target.files?.[0] ?? null;
                    const problem = file ? purchaseDocumentProblem(file) : null;
                    setFileError(
                      problem ? t(`materials.documents.problems.${problem}`) : undefined,
                    );
                    setChosen(problem ? null : file);
                  }}
                />
                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    variant="secondary"
                    icon={<FilePlus2 aria-hidden="true" className="size-5" />}
                    onClick={() => input.current?.click()}
                  >
                    {chosen ? t("materials.documents.change") : t("materials.documents.choose")}
                  </Button>
                  {chosen ? <span className="break-all text-slate-800">{chosen.name}</span> : null}
                </div>
                {fileError ? (
                  <p role="alert" className="font-medium text-red-800">
                    {fileError}
                  </p>
                ) : null}
              </div>
            </>
          )}
        </FormDialog>
      ) : null}
    </>
  );
}

/** "Dodaj dokument" beside a purchase: an invoice or a delivery note, after the fact. */
export function AddDocumentButton({
  purchaseId,
  subject,
}: {
  purchaseId: string;
  subject: string;
}) {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [pending, startTransition] = useTransition();

  return (
    <>
      <input
        ref={input}
        type="file"
        accept={PURCHASE_DOCUMENT_ACCEPT}
        aria-label={`${t("materials.documents.add")} ${subject}`}
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          startTransition(async () => {
            const result = await uploadPurchaseDocument(purchaseId, file);
            if (result.ok) toast.success(t("materials.documents.added"));
            else toast.error(result.message);
          });
        }}
      />
      <Button
        variant="secondary"
        size="sm"
        loading={pending}
        icon={<FilePlus2 aria-hidden="true" className="size-4" />}
        onClick={() => input.current?.click()}
      >
        {t("materials.documents.add")}
        <span className="sr-only">{` ${subject}`}</span>
      </Button>
    </>
  );
}

function startDownload(url: string) {
  const link = document.createElement("a");
  link.href = url;
  link.rel = "noopener";
  document.body.append(link);
  link.click();
  link.remove();
}

export function DownloadDocumentButton({ document: file }: { document: PurchaseDocument }) {
  return (
    <ActionButton<DocumentLink>
      action={getPurchaseDocumentUrlAction.bind(null, file.id)}
      onSuccess={(state) => {
        if (state.data) startDownload(state.data.url);
      }}
      size="sm"
      icon={<Download aria-hidden="true" className="size-4" />}
    >
      {t("files.download")}
      <span className="sr-only">{` ${file.name}`}</span>
    </ActionButton>
  );
}

/** "Ispravi stanje" (SRS 12.4): what is really on the shelf, and why. */
export function AdjustStockButton({ lot, unit }: { lot: LotRecord; unit: string }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        {t("materials.adjust.button")}
        <span className="sr-only">{` ${t("materials.lot.named", { lot: lot.lotNumber })}`}</span>
      </Button>
      {open ? (
        <FormDialog
          title={t("materials.adjust.title", { lot: lot.lotNumber })}
          description={t("materials.adjust.hint", {
            remaining: formatQuantity(lot.remaining, unit),
          })}
          submitLabel={t("materials.adjust.submit")}
          action={adjustStockAction.bind(null, lot.id)}
          onClose={() => setOpen(false)}
          onSuccess={(state) => {
            setOpen(false);
            if (state.message) toast.success(state.message);
          }}
        >
          {(state) => (
            <>
              <Input
                label={t("materials.adjust.newQuantity", { unit })}
                name="newQuantity"
                inputMode="decimal"
                autoComplete="off"
                maxLength={20}
                defaultValue={state.values?.newQuantity ?? ""}
                error={state.fieldErrors?.newQuantity}
              />
              <Textarea
                label={t("materials.adjust.reason")}
                name="reason"
                rows={2}
                maxLength={STOCK_REASON_MAX}
                defaultValue={state.values?.reason ?? ""}
                error={state.fieldErrors?.reason}
              />
              <Checkbox
                label={t("materials.adjust.allowNegative")}
                hint={t("materials.adjust.allowNegativeHint")}
                name="allowNegative"
                defaultChecked={state.values?.allowNegative === "on"}
              />
            </>
          )}
        </FormDialog>
      ) : null}
    </>
  );
}

/**
 * "Storniraj" (BUILD_PHASES Phase 6): a wrong entry is taken back with a new, opposite
 * one, and stays in the history. Taking back what came in can leave less than nothing on
 * the shelf; only then is the owner asked whether that is meant.
 */
export function ReverseEntryButton({
  transactionId,
  subject,
  mayGoNegative,
}: {
  transactionId: string;
  /** What is taken back, for the dialog and for a screen reader. */
  subject: string;
  mayGoNegative: boolean;
}) {
  const toast = useToast();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        icon={<Undo2 aria-hidden="true" className="size-4" />}
        onClick={() => setOpen(true)}
      >
        {t("materials.reverse.button")}
        <span className="sr-only">{` ${subject}`}</span>
      </Button>
      {open ? (
        <FormDialog
          title={t("materials.reverse.title")}
          description={t("materials.reverse.hint", { subject })}
          submitLabel={t("materials.reverse.submit")}
          action={reverseTransactionAction.bind(null, transactionId)}
          onClose={() => setOpen(false)}
          onSuccess={(state) => {
            setOpen(false);
            if (state.message) toast.success(state.message);
          }}
        >
          {(state) => (
            <>
              <Textarea
                label={t("materials.reverse.reason")}
                name="reason"
                rows={2}
                maxLength={STOCK_REASON_MAX}
                defaultValue={state.values?.reason ?? ""}
                error={state.fieldErrors?.reason}
              />
              {mayGoNegative ? (
                <Checkbox
                  label={t("materials.adjust.allowNegative")}
                  hint={t("materials.reverse.allowNegativeHint")}
                  name="allowNegative"
                  defaultChecked={state.values?.allowNegative === "on"}
                />
              ) : null}
            </>
          )}
        </FormDialog>
      ) : null}
    </>
  );
}

/** The expiry date of a LOT, and the owner's exception for an expired one (D25). */
export function EditLotButton({ lot }: { lot: LotRecord }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        {t("materials.lot.edit")}
        <span className="sr-only">{` ${t("materials.lot.named", { lot: lot.lotNumber })}`}</span>
      </Button>
      {open ? (
        <FormDialog
          title={t("materials.lot.editTitle", { lot: lot.lotNumber })}
          submitLabel={t("common.save")}
          action={updateLotAction.bind(null, lot.id)}
          onClose={() => setOpen(false)}
          onSuccess={(state) => {
            setOpen(false);
            if (state.message) toast.success(state.message);
          }}
        >
          {(state) => (
            <>
              <DateInput
                label={t("materials.lot.expiry")}
                name="expiryDate"
                optional
                defaultValue={state.values?.expiryDate ?? lot.expiryDate ?? ""}
                error={state.fieldErrors?.expiryDate}
              />
              <Checkbox
                label={t("materials.lot.allowExpired")}
                hint={t("materials.lot.allowExpiredHint")}
                name="expiredUseAllowed"
                defaultChecked={
                  state.values ? state.values.expiredUseAllowed === "on" : lot.expiredUseAllowed
                }
              />
            </>
          )}
        </FormDialog>
      ) : null}
    </>
  );
}

/** What a LOT cost, when nobody registered its purchase (an employee entered it, D23). */
export function LotCostButton({ lot, unit }: { lot: LotRecord; unit: string }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        {t("materials.cost.button")}
        <span className="sr-only">{` ${t("materials.lot.named", { lot: lot.lotNumber })}`}</span>
      </Button>
      {open ? (
        <FormDialog
          title={t("materials.cost.title", { lot: lot.lotNumber })}
          description={t("materials.cost.hint")}
          submitLabel={t("common.save")}
          action={setLotCostAction.bind(null, lot.id)}
          onClose={() => setOpen(false)}
          onSuccess={(state) => {
            setOpen(false);
            if (state.message) toast.success(state.message);
          }}
        >
          {(state) => (
            <>
              <Input
                label={t("materials.receive.unitPrice", { unit })}
                name="unitCost"
                inputMode="decimal"
                autoComplete="off"
                maxLength={20}
                defaultValue={state.values?.unitCost ?? ""}
                error={state.fieldErrors?.unitCost}
              />
              <Input
                label={t("materials.receive.supplier")}
                name="supplier"
                optional
                maxLength={SUPPLIER_MAX}
                defaultValue={state.values?.supplier ?? lot.supplier ?? ""}
                error={state.fieldErrors?.supplier}
              />
            </>
          )}
        </FormDialog>
      ) : null}
    </>
  );
}
