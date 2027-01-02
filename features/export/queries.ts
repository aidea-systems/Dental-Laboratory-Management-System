import "server-only";
import { deliveryMethodName, deliveryStatusName } from "@/features/delivery/labels";
import { describeJobEvent } from "@/features/jobs/labels";
import { workLabel } from "@/features/work-types/job-kinds";
import { formatDateTime, formatFileSize, todayInZagreb } from "@/lib/format";
import { t } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/server";
import type { Cell, ExportBook, Sheet, SheetColumn } from "./xlsx";
import { safeName, uniquePath } from "./zip";

// What an export holds is read here, with the session of whoever asked. Row Level
// Security answers every query, so an export can never hold more than its reader may
// see on screen (SRS 23.2). The pages and actions that call this are the owner's.

/** The API gives at most this many rows per request (`max_rows` in the configuration). */
const PAGE = 1000;
/** Where an export stops and says so, instead of growing without end. */
export const EXPORT_ROW_LIMIT = 20_000;
/** How long the links of a job's files live: long enough to download them one by one. */
const BUNDLE_LINK_SECONDS = 900;

type Client = Awaited<ReturnType<typeof createClient>>;

interface PageAnswer<Row> {
  data: Row[] | null;
  error: unknown;
}

/** Reads a query to its end, a page at a time. `cut` says that the limit stopped it. */
async function readAll<Row>(
  page: (from: number, to: number) => PromiseLike<PageAnswer<Row>>,
): Promise<{ rows: Row[]; cut: boolean }> {
  const rows: Row[] = [];
  for (let from = 0; from < EXPORT_ROW_LIMIT; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error || !data) throw new Error("An export query failed");
    rows.push(...data);
    if (data.length < PAGE) return { rows, cut: false };
  }
  return { rows, cut: true };
}

function chunks<Item>(items: Item[], size: number): Item[][] {
  const parts: Item[][] = [];
  for (let start = 0; start < items.length; start += size)
    parts.push(items.slice(start, start + size));
  return parts;
}

const column = (header: string, type?: SheetColumn["type"], width?: number): SheetColumn => ({
  header,
  type,
  width,
});
const c = (key: Parameters<typeof t>[0]) => t(key);
const yesNo = (value: boolean) => (value ? t("exports.columns.yes") : t("exports.columns.no"));
/** The day of a moment, in the laboratory's time zone, as `2026-12-27`. */
const dayOf = (timestamp: string | null) => (timestamp ? todayInZagreb(new Date(timestamp)) : null);
const inRange = (day: string | null, from: string | null, to: string | null) =>
  day !== null && (from === null || day >= from) && (to === null || day <= to);
/** A day earlier or later, for a query that is then narrowed by the laboratory's own day. */
function shiftDay(day: string, by: number): string {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + by);
  return date.toISOString().slice(0, 10);
}

export interface BookResult {
  book: ExportBook;
  /** Rows of data in the book, without headings. */
  count: number;
  cut: boolean;
}

async function names(supabase: Client) {
  const [clinics, dentists, workTypes, profiles] = await Promise.all([
    readAll((from, to) => supabase.from("clinics").select("id, name").order("id").range(from, to)),
    readAll((from, to) =>
      supabase.from("dentists").select("id, full_name").order("id").range(from, to),
    ),
    readAll((from, to) =>
      supabase.from("work_types").select("id, name").order("id").range(from, to),
    ),
    readAll((from, to) =>
      supabase.from("profiles").select("id, full_name").order("id").range(from, to),
    ),
  ]);
  return {
    clinic: new Map(clinics.rows.map((row) => [row.id, row.name])),
    dentist: new Map(dentists.rows.map((row) => [row.id, row.full_name])),
    workType: new Map(workTypes.rows.map((row) => [row.id, row.name])),
    person: new Map(profiles.rows.map((row) => [row.id, row.full_name])),
  };
}

// -----------------------------------------------------------------------------------------
// Jobs
// -----------------------------------------------------------------------------------------

export interface JobsFilter {
  scope: "all" | "active" | "archived";
  from: string | null;
  to: string | null;
  clinicId: string | null;
  /** Patient data are left out unless asked for (data minimisation). */
  patient: boolean;
}

const JOB_COLUMNS =
  "id, number, status, priority, clinic_id, dentist_id, work_type_id, received_date, requested_date, deadline, completed_at, archived_at, closed_at, closed_reason, current_stage_name, description, kinds:job_work_types(work_type_id, position, quantity)";

/** A job's kinds of work as one text, as the screens write them: "Implantat, Krunica × 3". */
function kindsLabel(
  kinds: { work_type_id: string; position: number; quantity: number }[],
  names: Map<string, string>,
): string {
  return workLabel(
    [...kinds]
      .sort((a, b) => a.position - b.position)
      .map((kind) => ({ name: names.get(kind.work_type_id) ?? "", quantity: kind.quantity })),
  );
}

export async function jobsBook(filter: JobsFilter, today: string): Promise<BookResult> {
  const supabase = await createClient();
  const lookup = await names(supabase);

  const jobs = await readAll((from, to) => {
    let query = supabase.from("jobs").select(JOB_COLUMNS);
    if (filter.scope === "active") query = query.is("archived_at", null);
    if (filter.scope === "archived") query = query.not("archived_at", "is", null);
    if (filter.from) query = query.gte("received_date", filter.from);
    if (filter.to) query = query.lte("received_date", filter.to);
    if (filter.clinicId) query = query.eq("clinic_id", filter.clinicId);
    return query.order("received_date").order("number").range(from, to);
  });

  const deliveries = await readAll((from, to) =>
    supabase
      .from("deliveries")
      .select("id, job_id, status, method, delivered_at")
      .eq("is_current", true)
      .order("id")
      .range(from, to),
  );
  const delivery = new Map(deliveries.rows.map((row) => [row.job_id, row]));

  const patients = filter.patient
    ? await readAll((from, to) =>
        supabase
          .from("job_patient_data")
          .select("id, job_id, patient_name, patient_reference, case_description")
          .order("id")
          .range(from, to),
      )
    : { rows: [], cut: false };
  const patient = new Map(patients.rows.map((row) => [row.job_id, row]));

  const columns = [
    column(c("exports.columns.number"), "text", 14),
    column(c("exports.columns.status"), "text", 14),
    column(c("exports.columns.priority"), "text", 10),
    column(c("exports.columns.clinic"), "text", 28),
    column(c("exports.columns.dentist"), "text", 24),
    column(c("exports.columns.workType"), "text", 22),
    column(c("exports.columns.received"), "date", 12),
    column(c("exports.columns.requested"), "date", 14),
    column(c("exports.columns.deadline"), "date", 12),
    column(c("exports.columns.completed"), "date", 12),
    column(c("exports.columns.delivery"), "text", 20),
    column(c("exports.columns.deliveryMethod"), "text", 20),
    column(c("exports.columns.delivered"), "date", 12),
    column(c("exports.columns.archived"), "date", 12),
    column(c("exports.columns.closed"), "text", 12),
    column(c("exports.columns.stage"), "text", 22),
    column(c("exports.columns.description"), "text", 40),
    ...(filter.patient
      ? [
          column(c("exports.columns.patient"), "text", 24),
          column(c("exports.columns.patientReference"), "text", 18),
          column(c("exports.columns.caseDescription"), "text", 40),
        ]
      : []),
  ];

  const rows = jobs.rows.map((job): Cell[] => {
    const sent = delivery.get(job.id);
    const person = patient.get(job.id);
    return [
      job.number,
      t(`jobs.status.${job.status}`),
      t(`jobs.priority.${job.priority}`),
      lookup.clinic.get(job.clinic_id) ?? "",
      lookup.dentist.get(job.dentist_id) ?? "",
      kindsLabel(job.kinds, lookup.workType),
      job.received_date,
      job.requested_date,
      job.deadline,
      dayOf(job.completed_at),
      sent ? deliveryStatusName(sent.status) : "",
      sent?.method ? deliveryMethodName(sent.method) : "",
      dayOf(sent?.delivered_at ?? null),
      dayOf(job.archived_at),
      job.closed_reason ? t(`jobs.closedReason.${job.closed_reason}`) : "",
      job.current_stage_name ?? "",
      job.description ?? "",
      ...(filter.patient
        ? [
            person?.patient_name ?? "",
            person?.patient_reference ?? "",
            person?.case_description ?? "",
          ]
        : []),
    ];
  });

  return {
    book: {
      fileName: `${t("exports.jobs.file")}-${today}`,
      sheets: [{ name: t("exports.sheets.jobs"), columns, rows }],
    },
    count: rows.length,
    cut: jobs.cut,
  };
}

// -----------------------------------------------------------------------------------------
// Materials and LOTs
// -----------------------------------------------------------------------------------------

export interface MaterialsFilter {
  from: string | null;
  to: string | null;
  /** Prices and suppliers are the owner's alone; left out unless asked for. */
  prices: boolean;
}

async function purchasesSheet(
  supabase: Client,
  from: string | null,
  to: string | null,
  material: Map<string, { name: string; unit: string }>,
  lot: Map<string, { lot_number: string; material_id: string }>,
): Promise<{ sheet: Sheet; cut: boolean }> {
  const purchases = await readAll((start, end) => {
    let query = supabase
      .from("material_purchases")
      .select("id, lot_id, purchase_date, quantity, supplier, unit_price");
    if (from) query = query.gte("purchase_date", from);
    if (to) query = query.lte("purchase_date", to);
    return query.order("purchase_date").order("id").range(start, end);
  });
  return {
    cut: purchases.cut,
    sheet: {
      name: t("exports.sheets.purchases"),
      columns: [
        column(c("exports.columns.date"), "date", 12),
        column(c("exports.columns.material"), "text", 28),
        column(c("exports.columns.lot"), "text", 16),
        column(c("exports.columns.supplier"), "text", 26),
        column(c("exports.columns.quantity"), "number", 10),
        column(c("exports.columns.unit"), "text", 8),
        column(c("exports.columns.unitCost"), "money", 20),
        column(c("exports.columns.total"), "money", 14),
      ],
      rows: purchases.rows.map((row): Cell[] => {
        const batch = lot.get(row.lot_id);
        const what = batch ? material.get(batch.material_id) : undefined;
        return [
          row.purchase_date,
          what?.name ?? "",
          batch?.lot_number ?? "",
          row.supplier,
          row.quantity,
          what?.unit ?? "",
          row.unit_price,
          Math.round(row.quantity * row.unit_price * 100) / 100,
        ];
      }),
    },
  };
}

async function stockNames(supabase: Client) {
  const [materials, lots] = await Promise.all([
    readAll((from, to) =>
      supabase
        .from("materials")
        .select("id, name, manufacturer, category, unit, min_stock, is_active")
        .order("name")
        .order("id")
        .range(from, to),
    ),
    readAll((from, to) =>
      supabase
        .from("material_lots")
        .select("id, material_id, lot_number, expiry_date, received_qty, remaining_qty")
        .order("created_at")
        .order("id")
        .range(from, to),
    ),
  ]);
  return {
    materials,
    lots,
    material: new Map(materials.rows.map((row) => [row.id, row])),
    lot: new Map(lots.rows.map((row) => [row.id, row])),
  };
}

export async function materialsBook(filter: MaterialsFilter, today: string): Promise<BookResult> {
  const supabase = await createClient();
  const stock = await stockNames(supabase);
  const people = await readAll((from, to) =>
    supabase.from("profiles").select("id, full_name").order("id").range(from, to),
  );
  const person = new Map(people.rows.map((row) => [row.id, row.full_name]));

  const costs = filter.prices
    ? await readAll((from, to) =>
        supabase
          .from("lot_costs")
          .select("id, lot_id, supplier, unit_cost")
          .order("id")
          .range(from, to),
      )
    : { rows: [], cut: false };
  const cost = new Map(costs.rows.map((row) => [row.lot_id, row]));

  // A day of margin on each side; the laboratory's own day decides below.
  const changes = await readAll((from, to) => {
    let query = supabase
      .from("inventory_transactions")
      .select(
        "id, created_at, type, material_id, lot_id, quantity_change, job_id, employee_id, created_by, reason",
      );
    if (filter.from) query = query.gte("created_at", `${shiftDay(filter.from, -1)}T00:00:00Z`);
    if (filter.to) query = query.lte("created_at", `${shiftDay(filter.to, 1)}T23:59:59Z`);
    return query.order("created_at").order("id").range(from, to);
  });
  const kept = changes.rows.filter((row) => inRange(dayOf(row.created_at), filter.from, filter.to));

  const jobIds = [
    ...new Set(kept.map((row) => row.job_id).filter((id): id is string => id !== null)),
  ];
  const jobNumber = new Map<string, string>();
  for (const part of chunks(jobIds, 100)) {
    const found = await supabase.from("jobs").select("id, number").in("id", part);
    if (found.error) throw new Error("An export query failed");
    for (const row of found.data) jobNumber.set(row.id, row.number);
  }

  const inStock = new Map<string, number>();
  for (const lot of stock.lots.rows) {
    inStock.set(lot.material_id, (inStock.get(lot.material_id) ?? 0) + lot.remaining_qty);
  }

  const sheets: Sheet[] = [
    {
      name: t("exports.sheets.materials"),
      columns: [
        column(c("exports.columns.material"), "text", 28),
        column(c("exports.columns.manufacturer"), "text", 22),
        column(c("exports.columns.category"), "text", 18),
        column(c("exports.columns.unit"), "text", 8),
        column(c("exports.columns.inStock"), "number", 12),
        column(c("exports.columns.minStock"), "number", 16),
        column(c("exports.columns.active"), "text", 12),
      ],
      rows: stock.materials.rows.map((row): Cell[] => [
        row.name,
        row.manufacturer ?? "",
        row.category ?? "",
        row.unit,
        inStock.get(row.id) ?? 0,
        row.min_stock,
        yesNo(row.is_active),
      ]),
    },
    {
      name: t("exports.sheets.lots"),
      columns: [
        column(c("exports.columns.material"), "text", 28),
        column(c("exports.columns.lot"), "text", 16),
        column(c("exports.columns.expiry"), "date", 14),
        column(c("exports.columns.receivedQty"), "number", 12),
        column(c("exports.columns.remainingQty"), "number", 12),
        column(c("exports.columns.unit"), "text", 8),
        ...(filter.prices
          ? [
              column(c("exports.columns.supplier"), "text", 26),
              column(c("exports.columns.unitCost"), "money", 20),
            ]
          : []),
      ],
      rows: stock.lots.rows.map((row): Cell[] => [
        stock.material.get(row.material_id)?.name ?? "",
        row.lot_number,
        row.expiry_date,
        row.received_qty,
        row.remaining_qty,
        stock.material.get(row.material_id)?.unit ?? "",
        ...(filter.prices
          ? [cost.get(row.id)?.supplier ?? "", cost.get(row.id)?.unit_cost ?? null]
          : []),
      ]),
    },
    {
      name: t("exports.sheets.stock"),
      columns: [
        column(c("exports.columns.time"), "text", 18),
        column(c("exports.columns.type"), "text", 16),
        column(c("exports.columns.material"), "text", 28),
        column(c("exports.columns.lot"), "text", 16),
        column(c("exports.columns.change"), "number", 10),
        column(c("exports.columns.unit"), "text", 8),
        column(c("exports.columns.number"), "text", 14),
        column(c("exports.columns.person"), "text", 24),
        column(c("exports.columns.reason"), "text", 36),
      ],
      rows: kept.map((row): Cell[] => [
        formatDateTime(row.created_at),
        t(`materials.history.type.${row.type}`),
        stock.material.get(row.material_id)?.name ?? "",
        stock.lot.get(row.lot_id)?.lot_number ?? "",
        row.quantity_change,
        stock.material.get(row.material_id)?.unit ?? "",
        row.job_id ? (jobNumber.get(row.job_id) ?? "") : "",
        person.get(row.employee_id ?? row.created_by ?? "") ?? "",
        row.reason ?? "",
      ]),
    },
  ];

  let cut = stock.materials.cut || stock.lots.cut || changes.cut || costs.cut;
  if (filter.prices) {
    const purchases = await purchasesSheet(
      supabase,
      filter.from,
      filter.to,
      stock.material,
      stock.lot,
    );
    sheets.push(purchases.sheet);
    cut = cut || purchases.cut;
  }

  return {
    book: { fileName: `${t("exports.materials.file")}-${today}`, sheets },
    count: sheets.reduce((sum, sheet) => sum + sheet.rows.length, 0),
    cut,
  };
}

// -----------------------------------------------------------------------------------------
// Clinics and dentists
// -----------------------------------------------------------------------------------------

export async function clinicsBook(today: string): Promise<BookResult> {
  const supabase = await createClient();
  const [clinics, dentists] = await Promise.all([
    readAll((from, to) =>
      supabase
        .from("clinics")
        .select("id, name, oib, address, phone, email, is_active")
        .order("name")
        .order("id")
        .range(from, to),
    ),
    readAll((from, to) =>
      supabase
        .from("dentists")
        .select("id, clinic_id, full_name, email, phone, is_active, profile_id")
        .order("full_name")
        .order("id")
        .range(from, to),
    ),
  ]);
  const clinic = new Map(clinics.rows.map((row) => [row.id, row.name]));

  const sheets: Sheet[] = [
    {
      name: t("exports.sheets.clinics"),
      columns: [
        column(c("exports.columns.clinic"), "text", 30),
        column(c("exports.columns.oib"), "text", 14),
        column(c("exports.columns.address"), "text", 34),
        column(c("exports.columns.phone"), "text", 18),
        column(c("exports.columns.email"), "text", 28),
        column(c("exports.columns.active"), "text", 12),
      ],
      rows: clinics.rows.map((row): Cell[] => [
        row.name,
        row.oib ?? "",
        row.address ?? "",
        row.phone ?? "",
        row.email ?? "",
        yesNo(row.is_active),
      ]),
    },
    {
      name: t("exports.sheets.dentists"),
      columns: [
        column(c("exports.columns.dentist"), "text", 26),
        column(c("exports.columns.clinic"), "text", 30),
        column(c("exports.columns.email"), "text", 28),
        column(c("exports.columns.phone"), "text", 18),
        column(c("exports.columns.active"), "text", 12),
        column(c("exports.columns.hasLogin"), "text", 22),
      ],
      rows: dentists.rows.map((row): Cell[] => [
        row.full_name,
        clinic.get(row.clinic_id) ?? "",
        row.email ?? "",
        row.phone ?? "",
        yesNo(row.is_active),
        yesNo(row.profile_id !== null),
      ]),
    },
  ];

  return {
    book: { fileName: `${t("exports.clinics.file")}-${today}`, sheets },
    count: clinics.rows.length + dentists.rows.length,
    cut: clinics.cut || dentists.cut,
  };
}

// -----------------------------------------------------------------------------------------
// Money: invoices and purchases
// -----------------------------------------------------------------------------------------

export async function financeBook(
  filter: { from: string | null; to: string | null },
  today: string,
): Promise<BookResult> {
  const supabase = await createClient();
  const invoices = await readAll((from, to) => {
    let query = supabase
      .from("invoices")
      .select("id, number, clinic_name, issue_date, due_date, amount, note")
      .eq("status", "ready");
    if (filter.from) query = query.gte("issue_date", filter.from);
    if (filter.to) query = query.lte("issue_date", filter.to);
    return query.order("issue_date").order("number").range(from, to);
  });
  const stock = await stockNames(supabase);
  const purchases = await purchasesSheet(
    supabase,
    filter.from,
    filter.to,
    stock.material,
    stock.lot,
  );

  const sheets: Sheet[] = [
    {
      name: t("exports.sheets.invoices"),
      columns: [
        column(c("exports.columns.invoiceNumber"), "text", 16),
        column(c("exports.columns.clinic"), "text", 30),
        column(c("exports.columns.issued"), "date", 12),
        column(c("exports.columns.due"), "date", 12),
        column(c("exports.columns.amount"), "money", 14),
        column(c("exports.columns.note"), "text", 40),
      ],
      rows: invoices.rows.map((row): Cell[] => [
        row.number,
        row.clinic_name,
        row.issue_date,
        row.due_date,
        row.amount,
        row.note ?? "",
      ]),
    },
    purchases.sheet,
  ];

  return {
    book: { fileName: `${t("exports.finance.file")}-${today}`, sheets },
    count: invoices.rows.length + purchases.sheet.rows.length,
    cut: invoices.cut || purchases.cut,
  };
}

// -----------------------------------------------------------------------------------------
// The complete documentation of jobs
// -----------------------------------------------------------------------------------------

export interface BundleFile {
  /** Where the file goes in the archive. */
  path: string;
  /** A link that works for a short while; the browser downloads the file with it. */
  url: string;
  size: number;
}

export interface JobBundle {
  /** The folder of the job in the archive: its number. */
  folder: string;
  book: ExportBook;
  files: BundleFile[];
}

export interface BundleResult {
  jobs: JobBundle[];
  /** Numbers that name no job. */
  missing: string[];
}

export async function jobBundles(numbers: string[]): Promise<BundleResult> {
  const supabase = await createClient();
  const found = await supabase
    .from("jobs")
    .select(JOB_COLUMNS)
    .in("number", numbers)
    .order("number");
  if (found.error) throw new Error("An export query failed");
  const missing = numbers.filter((number) => !found.data.some((job) => job.number === number));
  if (found.data.length === 0) return { jobs: [], missing };

  const ids = found.data.map((job) => job.id);
  const lookup = await names(supabase);
  const stock = await stockNames(supabase);
  const ordered = <Row>(answer: PageAnswer<Row>): Row[] => {
    if (answer.error || !answer.data) throw new Error("An export query failed");
    return answer.data;
  };

  const [
    patients,
    instructions,
    deliveries,
    stages,
    events,
    used,
    files,
    internal,
    external,
    notes,
  ] = await Promise.all([
    supabase
      .from("job_patient_data")
      .select("job_id, patient_name, patient_reference, case_description")
      .in("job_id", ids)
      .then(ordered),
    supabase
      .from("job_lab_instructions")
      .select("job_id, instruction")
      .in("job_id", ids)
      .then(ordered),
    supabase
      .from("deliveries")
      .select("job_id, status, method, delivered_at")
      .eq("is_current", true)
      .in("job_id", ids)
      .then(ordered),
    supabase
      .from("job_stages")
      .select(
        "job_id, round, sequence, name, kind, status, assignee_id, completed_at, completed_by, note",
      )
      .in("job_id", ids)
      .order("round")
      .order("sequence")
      .limit(PAGE)
      .then(ordered),
    supabase
      .from("job_events")
      .select("job_id, created_at, type, details, actor_id")
      .in("job_id", ids)
      .order("created_at")
      .limit(PAGE)
      .then(ordered),
    supabase
      .from("inventory_transactions")
      .select("job_id, created_at, type, material_id, lot_id, quantity_change")
      .in("job_id", ids)
      .order("created_at")
      .limit(PAGE)
      .then(ordered),
    supabase
      .from("job_files")
      .select("id, job_id, name, category")
      .in("job_id", ids)
      .limit(PAGE)
      .then(ordered),
    supabase
      .from("internal_files")
      .select("id, job_id, bucket, storage_path, original_name, size_bytes, created_at")
      .eq("status", "ready")
      .in("job_id", ids)
      .order("created_at")
      .limit(PAGE)
      .then(ordered),
    supabase
      .from("external_comments")
      .select("job_id, seq, created_at, author_id, from_laboratory, body")
      .in("job_id", ids)
      .order("seq")
      .limit(PAGE)
      .then(ordered),
    supabase
      .from("internal_comments")
      .select("job_id, seq, created_at, author_id, body")
      .in("job_id", ids)
      .order("seq")
      .limit(PAGE)
      .then(ordered),
  ]);

  const fileIds = files.map((file) => file.id);
  const versions =
    fileIds.length === 0
      ? []
      : ordered(
          await supabase
            .from("job_file_versions")
            .select(
              "id, file_id, bucket, storage_path, original_name, size_bytes, version, created_at",
            )
            .eq("status", "ready")
            .in("file_id", fileIds)
            .order("version")
            .limit(PAGE),
        );

  // One link per stored file. Storage asks the database whether the reader may have it.
  const links = new Map<string, string>();
  const byBucket = new Map<string, string[]>();
  for (const item of [...versions, ...internal]) {
    byBucket.set(item.bucket, [...(byBucket.get(item.bucket) ?? []), item.storage_path]);
  }
  for (const [bucket, paths] of byBucket) {
    for (const part of chunks(paths, 100)) {
      const signed = await supabase.storage
        .from(bucket)
        .createSignedUrls(part, BUNDLE_LINK_SECONDS);
      if (signed.error) throw new Error("An export link could not be made");
      for (const link of signed.data) {
        if (link.path && link.signedUrl) links.set(`${bucket}/${link.path}`, link.signedUrl);
      }
    }
  }

  const fieldColumns = [
    column(c("exports.columns.field"), "text", 24),
    column(c("exports.columns.value"), "text", 60),
  ];
  const fileOf = new Map(files.map((file) => [file.id, file]));

  const jobs = found.data.map((job): JobBundle => {
    const mine = <Row extends { job_id: string | null }>(rows: Row[]) =>
      rows.filter((row) => row.job_id === job.id);
    const person = mine(patients)[0];
    const sent = mine(deliveries)[0];
    const folder = safeName(job.number);
    const taken = new Set<string>();
    const bundleFiles: BundleFile[] = [];
    const listed: Cell[][] = [];

    for (const version of versions) {
      const file = fileOf.get(version.file_id);
      if (!file || file.job_id !== job.id) continue;
      const url = links.get(`${version.bucket}/${version.storage_path}`);
      if (!url) continue;
      const kind = t(`files.category.${file.category}`);
      const path = uniquePath(
        `${folder}/${t("exports.bundle.filesFolder")}/${safeName(kind)}/v${version.version ?? 0} ${safeName(version.original_name)}`,
        taken,
      );
      bundleFiles.push({ path, url, size: version.size_bytes });
      listed.push([
        path.slice(folder.length + 1),
        kind,
        version.version,
        formatFileSize(version.size_bytes),
        dayOf(version.created_at),
      ]);
    }
    for (const item of mine(internal)) {
      const url = links.get(`${item.bucket}/${item.storage_path}`);
      if (!url) continue;
      const path = uniquePath(
        `${folder}/${t("exports.bundle.internalFolder")}/${safeName(item.original_name)}`,
        taken,
      );
      bundleFiles.push({ path, url, size: item.size_bytes });
      listed.push([
        path.slice(folder.length + 1),
        t("exports.sheets.internal"),
        null,
        formatFileSize(item.size_bytes),
        dayOf(item.created_at),
      ]);
    }

    const facts: Cell[][] = [
      [c("exports.columns.number"), job.number],
      [c("exports.columns.status"), t(`jobs.status.${job.status}`)],
      [c("exports.columns.priority"), t(`jobs.priority.${job.priority}`)],
      [c("exports.columns.clinic"), lookup.clinic.get(job.clinic_id) ?? ""],
      [c("exports.columns.dentist"), lookup.dentist.get(job.dentist_id) ?? ""],
      [c("exports.columns.workType"), kindsLabel(job.kinds, lookup.workType)],
      [c("exports.columns.received"), job.received_date],
      [c("exports.columns.requested"), job.requested_date ?? ""],
      [c("exports.columns.deadline"), job.deadline ?? ""],
      [c("exports.columns.completed"), dayOf(job.completed_at) ?? ""],
      [c("exports.columns.delivery"), sent ? deliveryStatusName(sent.status) : ""],
      [c("exports.columns.deliveryMethod"), sent?.method ? deliveryMethodName(sent.method) : ""],
      [c("exports.columns.delivered"), dayOf(sent?.delivered_at ?? null) ?? ""],
      [c("exports.columns.archived"), dayOf(job.archived_at) ?? ""],
      [
        c("exports.columns.closed"),
        job.closed_reason ? t(`jobs.closedReason.${job.closed_reason}`) : "",
      ],
      [c("exports.columns.description"), job.description ?? ""],
      [c("exports.columns.patient"), person?.patient_name ?? ""],
      [c("exports.columns.patientReference"), person?.patient_reference ?? ""],
      [c("exports.columns.caseDescription"), person?.case_description ?? ""],
      [c("exports.columns.note"), mine(instructions)[0]?.instruction ?? ""],
    ];

    const sheets: Sheet[] = [
      { name: t("exports.sheets.job"), columns: fieldColumns, rows: facts },
      {
        name: t("exports.sheets.stages"),
        columns: [
          column(c("exports.columns.round"), "number", 8),
          column(c("exports.columns.order"), "number", 12),
          column(c("exports.columns.name"), "text", 26),
          column(c("exports.columns.kind"), "text", 20),
          column(c("exports.columns.status"), "text", 18),
          column(c("exports.columns.person"), "text", 24),
          column(c("exports.columns.completed"), "date", 12),
          column(c("exports.columns.note"), "text", 50),
        ],
        rows: mine(stages).map((stage): Cell[] => [
          stage.round,
          stage.sequence,
          stage.name,
          t(`stages.kind.${stage.kind}`),
          t(`stages.status.${stage.status}`),
          lookup.person.get(stage.completed_by ?? stage.assignee_id ?? "") ?? "",
          dayOf(stage.completed_at),
          stage.note ?? "",
        ]),
      },
      {
        name: t("exports.sheets.history"),
        columns: [
          column(c("exports.columns.time"), "text", 18),
          column(c("exports.columns.event"), "text", 60),
          column(c("exports.columns.person"), "text", 24),
        ],
        rows: mine(events).map((event): Cell[] => [
          formatDateTime(event.created_at),
          describeJobEvent(event.type, event.details),
          lookup.person.get(event.actor_id ?? "") ?? "",
        ]),
      },
      {
        name: t("exports.sheets.usedMaterials"),
        columns: [
          column(c("exports.columns.time"), "text", 18),
          column(c("exports.columns.type"), "text", 16),
          column(c("exports.columns.material"), "text", 28),
          column(c("exports.columns.lot"), "text", 16),
          column(c("exports.columns.change"), "number", 10),
          column(c("exports.columns.unit"), "text", 8),
        ],
        rows: mine(used).map((row): Cell[] => [
          formatDateTime(row.created_at),
          t(`materials.history.type.${row.type}`),
          stock.material.get(row.material_id)?.name ?? "",
          stock.lot.get(row.lot_id)?.lot_number ?? "",
          row.quantity_change,
          stock.material.get(row.material_id)?.unit ?? "",
        ]),
      },
      {
        name: t("exports.sheets.files"),
        columns: [
          column(c("exports.columns.file"), "text", 60),
          column(c("exports.columns.kind"), "text", 18),
          column(c("exports.columns.version"), "number", 8),
          column(c("exports.columns.size"), "text", 12),
          column(c("exports.columns.added"), "date", 12),
        ],
        rows: listed,
      },
      {
        name: t("exports.sheets.external"),
        columns: [
          column(c("exports.columns.time"), "text", 18),
          column(c("exports.columns.author"), "text", 26),
          column(c("exports.columns.message"), "text", 80),
        ],
        rows: mine(external).map((message): Cell[] => [
          formatDateTime(message.created_at),
          lookup.person.get(message.author_id) ??
            (message.from_laboratory ? t("exports.columns.laboratory") : ""),
          message.body,
        ]),
      },
      {
        name: t("exports.sheets.internal"),
        columns: [
          column(c("exports.columns.time"), "text", 18),
          column(c("exports.columns.author"), "text", 26),
          column(c("exports.columns.message"), "text", 80),
        ],
        rows: mine(notes).map((message): Cell[] => [
          formatDateTime(message.created_at),
          lookup.person.get(message.author_id) ?? "",
          message.body,
        ]),
      },
    ];

    return {
      folder,
      book: { fileName: t("exports.bundle.jobFile"), sheets },
      files: bundleFiles,
    };
  });

  return { jobs, missing };
}
