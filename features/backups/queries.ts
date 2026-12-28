import "server-only";
import { createClient } from "@/lib/supabase/server";

export type BackupState = "ok" | "failed" | "missing" | "never";

export interface BackupStatus {
  state: BackupState;
  lastOkAt: string | null;
  lastRunAt: string | null;
  lastError: string | null;
  maxAgeHours: number;
}

export interface BackupRun {
  id: string;
  finishedAt: string;
  ok: boolean;
  tables: number | null;
  rows: number | null;
  files: number | null;
  bytes: number | null;
  destination: string | null;
  error: string | null;
}

const STATES: readonly BackupState[] = ["ok", "failed", "missing", "never"];

/**
 * Where the backups stand, as the database works it out from the log (BUILD_PHASES
 * Phase 10: "an alert when a backup fails or is missing"). The owner only: the function
 * refuses everybody else.
 */
export async function getBackupStatus(): Promise<BackupStatus> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("backup_status");
  const row = data?.[0];
  if (error || !row) throw new Error("Could not read the state of the backups");
  return {
    state: STATES.find((state) => state === row.state) ?? "failed",
    lastOkAt: row.last_ok_at,
    lastRunAt: row.last_run_at,
    lastError: row.last_error,
    maxAgeHours: row.max_age_hours,
  };
}

export const BACKUP_LOG_LENGTH = 60;

/** The newest entries of the log of backups. */
export async function listBackupRuns(): Promise<BackupRun[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("backup_runs")
    .select(
      "id, finished_at, status, table_count, row_count, file_count, byte_count, destination, error",
    )
    .order("finished_at", { ascending: false })
    .limit(BACKUP_LOG_LENGTH);
  if (error) throw new Error("Could not read the log of backups");
  return data.map((row) => ({
    id: row.id,
    finishedAt: row.finished_at,
    ok: row.status === "ok",
    tables: row.table_count,
    rows: row.row_count,
    files: row.file_count,
    bytes: row.byte_count,
    destination: row.destination,
    error: row.error,
  }));
}
