import "server-only";

import { isUuid } from "@/features/clinics/queries";
import { embeddedPatientName } from "@/features/jobs/labels";
import { listStaff } from "@/features/production/queries";
import { todayInZagreb } from "@/lib/format";
import type { Enums } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";
import { isExpired } from "./rules";
import type { JobMaterialCosts } from "./schemas";

// What the material screens read. Every query runs as the signed-in person, so Row Level
// Security decides what comes back. An employee can read materials, LOTs and quantities;
// cost, supplier and purchases are in tables only the owner can read (D2), so a query that
// asks for them as an employee gets nothing.
//
// Quantities arrive as numbers and are only shown. A quantity that is written goes to the
// database as the exact text the person typed, never as one of these numbers.

export type TransactionType = Enums<"inventory_transaction_type">;

function byText(a: string, b: string): number {
  return a.localeCompare(b, "hr", { sensitivity: "base" });
}

/** Sums and comparisons of quantities are made on thousandths, which are whole numbers. */
function thousandths(value: number): number {
  return Math.round(value * 1000);
}

// ---------------------------------------------------------------------------------------
// The material step of "Završi fazu"
// ---------------------------------------------------------------------------------------

export interface LotOption {
  id: string;
  lotNumber: string;
  remaining: number;
  expiryDate: string | null;
}

export interface MaterialOption {
  id: string;
  name: string;
  manufacturer: string | null;
  unit: string;
  /** LOTs that can be used: something is left and the LOT has not expired (D25). */
  lots: LotOption[];
}

/**
 * The materials a stage can use (BUILD_PHASES Phase 6): the ones this person used most
 * recently first, the rest by name; within a material the LOT that expires first comes
 * first. A material with nothing usable is still listed, so that its missing LOT can be
 * added.
 */
export async function listMaterialOptions(userId: string): Promise<MaterialOption[]> {
  const supabase = await createClient();
  const [materials, lots, recent] = await Promise.all([
    supabase.from("materials").select("id, name, manufacturer, unit").eq("is_active", true),
    supabase
      .from("material_lots")
      .select("id, material_id, lot_number, remaining_qty, expiry_date, expired_use_allowed")
      .gt("remaining_qty", 0),
    supabase
      .from("inventory_transactions")
      .select("material_id")
      .eq("employee_id", userId)
      .eq("type", "consumption")
      .order("created_at", { ascending: false })
      .limit(100),
  ]);
  if (materials.error) throw new Error(`Could not load materials: ${materials.error.message}`);
  if (lots.error) throw new Error(`Could not load LOTs: ${lots.error.message}`);
  if (recent.error) throw new Error(`Could not load recent materials: ${recent.error.message}`);

  const today = todayInZagreb();
  const lotsOf = new Map<string, LotOption[]>();
  for (const lot of lots.data) {
    if (isExpired(lot.expiry_date, today) && !lot.expired_use_allowed) continue;
    const list = lotsOf.get(lot.material_id) ?? [];
    list.push({
      id: lot.id,
      lotNumber: lot.lot_number,
      remaining: lot.remaining_qty,
      expiryDate: lot.expiry_date,
    });
    lotsOf.set(lot.material_id, list);
  }
  for (const list of lotsOf.values()) {
    // The nearest expiry first; a LOT without a date last.
    list.sort(
      (a, b) =>
        (a.expiryDate ?? "9999-12-31").localeCompare(b.expiryDate ?? "9999-12-31") ||
        byText(a.lotNumber, b.lotNumber),
    );
  }

  const recency = new Map<string, number>();
  for (const row of recent.data) {
    if (!recency.has(row.material_id)) recency.set(row.material_id, recency.size);
  }

  return materials.data
    .map((material) => ({
      id: material.id,
      name: material.name,
      manufacturer: material.manufacturer,
      unit: material.unit,
      lots: lotsOf.get(material.id) ?? [],
    }))
    .sort((a, b) => {
      const first = recency.get(a.id) ?? Number.MAX_SAFE_INTEGER;
      const second = recency.get(b.id) ?? Number.MAX_SAFE_INTEGER;
      return first - second || byText(a.name, b.name);
    });
}

// ---------------------------------------------------------------------------------------
// What a job used
// ---------------------------------------------------------------------------------------

export interface StageMaterialItem {
  id: string;
  stageId: string;
  lotId: string;
  materialName: string;
  unit: string;
  lotNumber: string;
  quantity: number;
  /** Who recorded it. */
  employeeName: string | null;
  createdAt: string;
  /** The owner took this entry back; it no longer counts. */
  reversed: boolean;
}

/**
 * The materials recorded on the stages of a job (SRS 12.4: consumption per job and per
 * stage). An entry that was reversed is kept and marked, never hidden.
 */
export async function listJobMaterials(jobId: string): Promise<StageMaterialItem[]> {
  if (!isUuid(jobId)) return [];
  const supabase = await createClient();
  const [rows, staff] = await Promise.all([
    supabase
      .from("inventory_transactions")
      .select(
        `id, type, stage_id, lot_id, quantity_change, employee_id, created_at, reverses_id,
         material:materials!inventory_transactions_material_id_fkey(name, unit),
         lot:material_lots!inventory_transactions_lot_id_fkey(lot_number)`,
      )
      .eq("job_id", jobId)
      .in("type", ["consumption", "reversal"])
      .order("created_at")
      .order("id"),
    listStaff(),
  ]);
  if (rows.error) throw new Error(`Could not load the job's materials: ${rows.error.message}`);

  const names = new Map(staff.map((person) => [person.id, person.name]));
  const reversed = new Set(rows.data.map((row) => row.reverses_id).filter(Boolean));

  return rows.data
    .filter((row) => row.type === "consumption" && row.stage_id !== null)
    .map((row) => ({
      id: row.id,
      stageId: row.stage_id as string,
      lotId: row.lot_id,
      materialName: row.material.name,
      unit: row.material.unit,
      lotNumber: row.lot.lot_number,
      quantity: -row.quantity_change,
      employeeName: row.employee_id ? (names.get(row.employee_id) ?? null) : null,
      createdAt: row.created_at,
      reversed: reversed.has(row.id),
    }));
}

/**
 * What the materials of a job cost (SRS 20.2, D24). Owner only: for anybody else the
 * database returns nothing. Asked for only when the owner opens the section.
 */
export async function getJobMaterialCosts(jobId: string): Promise<JobMaterialCosts> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("job_material_costs", { p_job_id: jobId });
  if (error) throw new Error(`Could not load the material cost: ${error.message}`);

  return {
    lines: data.map((row) => ({
      materialName: row.material_name,
      unit: row.unit,
      lotNumber: row.lot_number,
      quantity: row.quantity,
      unitCost: row.unit_cost,
      cost: row.cost,
    })),
    total: data[0]?.total_cost ?? 0,
    complete: data.every((row) => row.is_complete),
  };
}

// ---------------------------------------------------------------------------------------
// The owner's stock view
// ---------------------------------------------------------------------------------------

export interface MaterialListItem {
  id: string;
  name: string;
  category: string | null;
  manufacturer: string | null;
  unit: string;
  minStock: number | null;
  isActive: boolean;
  /** What is on the shelf, over all LOTs. */
  stock: number;
  lotCount: number;
  belowMinimum: boolean;
  /** The material, or one of its LOTs, was entered by an employee and not looked at yet. */
  needsReview: boolean;
  /** A LOT with something left has passed its date. */
  hasExpiredStock: boolean;
}

export async function listMaterials(): Promise<MaterialListItem[]> {
  const supabase = await createClient();
  const [materials, lots] = await Promise.all([
    supabase
      .from("materials")
      .select("id, name, category, manufacturer, unit, min_stock, is_active, needs_review"),
    supabase.from("material_lots").select("material_id, remaining_qty, expiry_date, needs_review"),
  ]);
  if (materials.error) throw new Error(`Could not load materials: ${materials.error.message}`);
  if (lots.error) throw new Error(`Could not load LOTs: ${lots.error.message}`);

  const today = todayInZagreb();
  const totals = new Map<
    string,
    { stock: number; count: number; review: boolean; expired: boolean }
  >();
  for (const lot of lots.data) {
    const total = totals.get(lot.material_id) ?? {
      stock: 0,
      count: 0,
      review: false,
      expired: false,
    };
    total.stock += thousandths(lot.remaining_qty);
    total.count += 1;
    total.review ||= lot.needs_review;
    total.expired ||= lot.remaining_qty > 0 && isExpired(lot.expiry_date, today);
    totals.set(lot.material_id, total);
  }

  return materials.data
    .map((material) => {
      const total = totals.get(material.id);
      const stock = total?.stock ?? 0;
      return {
        id: material.id,
        name: material.name,
        category: material.category,
        manufacturer: material.manufacturer,
        unit: material.unit,
        minStock: material.min_stock,
        isActive: material.is_active,
        stock: stock / 1000,
        lotCount: total?.count ?? 0,
        belowMinimum: material.min_stock !== null && stock < thousandths(material.min_stock),
        needsReview: material.needs_review || (total?.review ?? false),
        hasExpiredStock: total?.expired ?? false,
      };
    })
    .sort((a, b) => Number(b.isActive) - Number(a.isActive) || byText(a.name, b.name));
}

/** Categories and suppliers already in use, offered while typing. */
export async function listMaterialSuggestions(): Promise<{
  categories: string[];
  manufacturers: string[];
  suppliers: string[];
}> {
  const supabase = await createClient();
  const [materials, purchases] = await Promise.all([
    supabase.from("materials").select("category, manufacturer"),
    supabase.from("material_purchases").select("supplier").limit(500),
  ]);
  if (materials.error) throw new Error(`Could not load materials: ${materials.error.message}`);
  if (purchases.error) throw new Error(`Could not load suppliers: ${purchases.error.message}`);

  const unique = (values: (string | null)[]) =>
    [...new Set(values.filter((value): value is string => Boolean(value)))].sort(byText);
  return {
    categories: unique(materials.data.map((row) => row.category)),
    manufacturers: unique(materials.data.map((row) => row.manufacturer)),
    suppliers: unique(purchases.data.map((row) => row.supplier)),
  };
}

export interface MaterialRecord {
  id: string;
  name: string;
  category: string | null;
  manufacturer: string | null;
  unit: string;
  description: string | null;
  minStock: number | null;
  isActive: boolean;
  needsReview: boolean;
  /** A quantity was recorded in this unit, so the unit can no longer change. */
  unitInUse: boolean;
}

export interface LotRecord {
  id: string;
  lotNumber: string;
  received: number;
  remaining: number;
  expiryDate: string | null;
  expired: boolean;
  expiredUseAllowed: boolean;
  needsReview: boolean;
  supplier: string | null;
  /** Null: no price is known for this LOT (D24). */
  unitCost: number | null;
  /** The cost is the average of registered purchases, and is not typed over. */
  costFromPurchases: boolean;
}

export interface PurchaseDocument {
  id: string;
  name: string;
  sizeBytes: number;
}

export interface PurchaseRecord {
  id: string;
  lotNumber: string;
  supplier: string;
  quantity: number;
  unitPrice: number;
  purchaseDate: string;
  /** Its receipt was taken back. */
  reversed: boolean;
  documents: PurchaseDocument[];
}

export interface TransactionRecord {
  id: string;
  type: TransactionType;
  lotNumber: string;
  quantityChange: number;
  jobId: string | null;
  jobNumber: string | null;
  /** The patient of that job: what the job is called. Null where there is no name. */
  jobPatientName: string | null;
  stageName: string | null;
  /** Who made the entry. */
  byName: string | null;
  reason: string | null;
  createdAt: string;
  reversed: boolean;
}

export interface MaterialDetail {
  material: MaterialRecord;
  stock: number;
  belowMinimum: boolean;
  lots: LotRecord[];
  purchases: PurchaseRecord[];
  transactions: TransactionRecord[];
  /** More entries exist than are shown. */
  transactionsCut: boolean;
}

export const TRANSACTION_LIST_LIMIT = 300;

/** One material with its LOTs, its purchases and its history. Owner only. */
export async function getMaterial(id: string): Promise<MaterialDetail | null> {
  if (!isUuid(id)) return null;
  const supabase = await createClient();

  const [material, lots, purchases, transactions, staff] = await Promise.all([
    supabase
      .from("materials")
      .select(
        "id, name, category, manufacturer, unit, description, min_stock, is_active, needs_review",
      )
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("material_lots")
      .select(
        `id, lot_number, received_qty, remaining_qty, expiry_date, expired_use_allowed,
         needs_review, created_at,
         cost:lot_costs(supplier, unit_cost, from_purchases)`,
      )
      .eq("material_id", id),
    supabase
      .from("material_purchases")
      .select(
        `id, supplier, quantity, unit_price, purchase_date, transaction_id, created_at,
         lot:material_lots!inner(material_id, lot_number),
         documents:purchase_documents(id, original_name, size_bytes, status, created_at)`,
      )
      .eq("lot.material_id", id)
      .order("purchase_date", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase
      .from("inventory_transactions")
      .select(
        `id, type, quantity_change, job_id, stage_id, created_by, reason, created_at,
         reverses_id,
         lot:material_lots!inventory_transactions_lot_id_fkey(lot_number),
         job:jobs!inventory_transactions_job_id_fkey(
           number, patient:job_patient_data!job_patient_data_job_id_fkey(patient_name)
         ),
         stage:job_stages!inventory_transactions_stage_id_fkey(name)`,
        { count: "exact" },
      )
      .eq("material_id", id)
      .order("created_at", { ascending: false })
      .order("id")
      .limit(TRANSACTION_LIST_LIMIT),
    listStaff(),
  ]);
  if (material.error) throw new Error(`Could not load the material: ${material.error.message}`);
  if (lots.error) throw new Error(`Could not load LOTs: ${lots.error.message}`);
  if (purchases.error) throw new Error(`Could not load purchases: ${purchases.error.message}`);
  if (transactions.error) {
    throw new Error(`Could not load the stock history: ${transactions.error.message}`);
  }
  if (!material.data) return null;

  const today = todayInZagreb();
  const names = new Map(staff.map((person) => [person.id, person.name]));
  // A reversal is newer than what it reverses, so it is always in the same window.
  const reversed = new Set(transactions.data.map((row) => row.reverses_id).filter(Boolean));
  const stock = lots.data.reduce((sum, lot) => sum + thousandths(lot.remaining_qty), 0);
  const minStock = material.data.min_stock;

  return {
    material: {
      id: material.data.id,
      name: material.data.name,
      category: material.data.category,
      manufacturer: material.data.manufacturer,
      unit: material.data.unit,
      description: material.data.description,
      minStock,
      isActive: material.data.is_active,
      needsReview: material.data.needs_review,
      unitInUse: (transactions.count ?? transactions.data.length) > 0,
    },
    stock: stock / 1000,
    belowMinimum: minStock !== null && stock < thousandths(minStock),
    // LOTs with something left first, the one that expires first on top.
    lots: [...lots.data]
      .sort(
        (a, b) =>
          Number(b.remaining_qty !== 0) - Number(a.remaining_qty !== 0) ||
          (a.expiry_date ?? "9999-12-31").localeCompare(b.expiry_date ?? "9999-12-31") ||
          b.created_at.localeCompare(a.created_at),
      )
      .map((lot) => ({
        id: lot.id,
        lotNumber: lot.lot_number,
        received: lot.received_qty,
        remaining: lot.remaining_qty,
        expiryDate: lot.expiry_date,
        expired: isExpired(lot.expiry_date, today),
        expiredUseAllowed: lot.expired_use_allowed,
        needsReview: lot.needs_review,
        supplier: lot.cost?.supplier ?? null,
        unitCost: lot.cost?.unit_cost ?? null,
        costFromPurchases: lot.cost?.from_purchases ?? false,
      })),
    purchases: purchases.data.map((purchase) => ({
      id: purchase.id,
      lotNumber: purchase.lot.lot_number,
      supplier: purchase.supplier,
      quantity: purchase.quantity,
      unitPrice: purchase.unit_price,
      purchaseDate: purchase.purchase_date,
      reversed: reversed.has(purchase.transaction_id),
      documents: purchase.documents
        .filter((document) => document.status === "ready")
        .sort((a, b) => a.created_at.localeCompare(b.created_at))
        .map((document) => ({
          id: document.id,
          name: document.original_name,
          sizeBytes: document.size_bytes,
        })),
    })),
    transactions: transactions.data.map((row) => ({
      id: row.id,
      type: row.type,
      lotNumber: row.lot.lot_number,
      quantityChange: row.quantity_change,
      jobId: row.job_id,
      jobNumber: row.job?.number ?? null,
      jobPatientName: row.job ? embeddedPatientName(row.job.patient) : null,
      stageName: row.stage?.name ?? null,
      byName: row.created_by ? (names.get(row.created_by) ?? null) : null,
      reason: row.reason,
      createdAt: row.created_at,
      reversed: reversed.has(row.id),
    })),
    transactionsCut: (transactions.count ?? 0) > transactions.data.length,
  };
}

export interface ReviewItem {
  kind: "material" | "lot";
  id: string;
  materialId: string;
  materialName: string;
  unit: string;
  /** Of a LOT: its number and what was received. */
  lotNumber: string | null;
  received: number | null;
  expiryDate: string | null;
  enteredBy: string | null;
  enteredAt: string;
}

/** What employees entered and the owner has not looked at yet (D23, SRS 12.3). */
export async function listReviewItems(): Promise<ReviewItem[]> {
  const supabase = await createClient();
  const [materials, lots, staff] = await Promise.all([
    supabase
      .from("materials")
      .select("id, name, unit, created_by, created_at")
      .eq("needs_review", true),
    supabase
      .from("material_lots")
      .select(
        `id, lot_number, received_qty, expiry_date, created_by, updated_at,
         material:materials!material_lots_material_id_fkey(id, name, unit)`,
      )
      .eq("needs_review", true),
    listStaff(),
  ]);
  if (materials.error) throw new Error(`Could not load materials: ${materials.error.message}`);
  if (lots.error) throw new Error(`Could not load LOTs: ${lots.error.message}`);

  const names = new Map(staff.map((person) => [person.id, person.name]));
  const nameOf = (personId: string | null) => (personId ? (names.get(personId) ?? null) : null);

  const items: ReviewItem[] = [
    ...materials.data.map((material) => ({
      kind: "material" as const,
      id: material.id,
      materialId: material.id,
      materialName: material.name,
      unit: material.unit,
      lotNumber: null,
      received: null,
      expiryDate: null,
      enteredBy: nameOf(material.created_by),
      enteredAt: material.created_at,
    })),
    ...lots.data.map((lot) => ({
      kind: "lot" as const,
      id: lot.id,
      materialId: lot.material.id,
      materialName: lot.material.name,
      unit: lot.material.unit,
      lotNumber: lot.lot_number,
      received: lot.received_qty,
      expiryDate: lot.expiry_date,
      enteredBy: nameOf(lot.created_by),
      enteredAt: lot.updated_at,
    })),
  ];
  return items.sort((a, b) => b.enteredAt.localeCompare(a.enteredAt));
}

/** How many entries wait for the owner's review. */
export async function countReviewItems(): Promise<number> {
  const supabase = await createClient();
  const [materials, lots] = await Promise.all([
    supabase
      .from("materials")
      .select("id", { count: "exact", head: true })
      .eq("needs_review", true),
    supabase
      .from("material_lots")
      .select("id", { count: "exact", head: true })
      .eq("needs_review", true),
  ]);
  if (materials.error) throw new Error(`Could not count materials: ${materials.error.message}`);
  if (lots.error) throw new Error(`Could not count LOTs: ${lots.error.message}`);
  return (materials.count ?? 0) + (lots.count ?? 0);
}
