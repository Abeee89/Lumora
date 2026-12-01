/**
 * M14 data export (FR-130..132, EC-027, NFR-005, NFR-032): request orchestration, the
 * worker-side generation job, and the file store. The User profile module owns the
 * orchestration; every module contributes its own rows through the `exportContributors`
 * registry (MODULE-BOUNDARIES section 3). The generation runs in the worker, never in a
 * web request, so a 10,000-session account does not occupy a request (NFR-005).
 *
 * Snapshot semantics (EC-027): `snapshot_at` is the request instant; the contributors
 * are read when the job starts, which for a job enqueued in the same transaction as the
 * request is the immediate practical snapshot (BACKGROUND-JOBS section 2 note). Files
 * live on local disk under the configured export directory, `file_key` is the relative
 * filename, and PROF-08 streams them back after ownership and expiry checks.
 */
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { deflateRawSync, crc32 } from "node:zlib";

import { config } from "../../kernel/config";
import type { Queryable } from "../../kernel/db";
import { readEnv } from "../../kernel/env";
import { AppError } from "../../kernel/errors";
import { uuidv7 } from "../../kernel/crypto";
import { appendOutboxEvent } from "../../kernel/outbox";
import { exportContributors } from "../../kernel/registries";
import type { SqlExecutor } from "../../kernel/outbox";

/** The outbox writes through pg-shaped executors; a Queryable is adapted here. */
function asSqlExecutor(database: Queryable): SqlExecutor {
  return {
    async query<Row extends Record<string, unknown>>(text: string, values?: readonly unknown[]) {
      const rows = await database.query<Row>(text, values);
      return { rows };
    },
  };
}


/** PROF-05 body. */
export interface CreateDataExportInput {
  format: "csv" | "json";
}

/** Wire shape of API-SCHEMAS section 4 `DataExport` (PROF-05, PROF-06, PROF-07). */
export interface DataExport {
  id: string;
  format: "csv" | "json";
  status: "running" | "completed" | "failed";
  progressPercent: number;
  snapshotAt: string;
  fileBytes?: number | undefined;
  expiresAt?: string | undefined;
  errorCode?: string | undefined;
  completedAt?: string | undefined;
  createdAt: string;
  updatedAt: string;
}

interface ExportRow {
  id: string;
  user_id: string;
  format: "csv" | "json";
  status: "running" | "completed" | "failed";
  progress_percent: number;
  snapshot_at: Date;
  file_key: string | null;
  expires_at: Date | null;
  error_code: string | null;
  completed_at: Date | null;
  /** pg returns `bigint` as text; the wire shape is a number (API-SCHEMAS section 4). */
  file_bytes: string | null;
  created_at: Date;
  updated_at: Date;
}

function present(row: ExportRow): DataExport {
  return {
    id: row.id,
    format: row.format,
    status: row.status,
    progressPercent: row.progress_percent,
    snapshotAt: row.snapshot_at.toISOString(),
    fileBytes: row.file_bytes === null ? undefined : Number(row.file_bytes),
    expiresAt: row.expires_at?.toISOString(),
    errorCode: row.error_code ?? undefined,
    completedAt: row.completed_at?.toISOString(),
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

async function rowById(database: Queryable, exportId: string): Promise<ExportRow | undefined> {
  const rows = await database.query<ExportRow>(
    `SELECT id, user_id, format, status, progress_percent, snapshot_at, file_key, file_bytes,
            expires_at, error_code, completed_at, created_at, updated_at
       FROM data_exports WHERE id = $1`,
    [exportId],
  );
  return rows[0];
}

/** PROF-07: one export, owner-scoped; a foreign export is indistinguishable from a miss. */
export async function getExport(database: Queryable, userId: string, exportId: string): Promise<DataExport> {
  const row = await rowById(database, exportId);
  if (row === undefined || row.user_id !== userId) {
    // NFR-016: owner scoping means a foreign id answers like a missing one.
    throw new AppError("not_found");
  }
  return present(row);
}

/** PROF-06: the caller's last 5 exports, newest first. */
export async function listExports(database: Queryable, userId: string): Promise<DataExport[]> {
  const rows = await database.query<ExportRow>(
    `SELECT id, user_id, format, status, progress_percent, snapshot_at, file_key, file_bytes,
            expires_at, error_code, completed_at, created_at, updated_at
       FROM data_exports
      WHERE user_id = $1
      ORDER BY created_at DESC, id DESC
      LIMIT 5`,
    [userId],
  );
  return rows.map(present);
}
export async function requestExport(
  database: Queryable,
  userId: string,
  input: CreateDataExportInput,
  now: Date,
): Promise<DataExport> {
  const quota = await exportQuota(database, userId, now);
  if (quota.running >= 1 || quota.used >= quota.limit) {
    throw new AppError("export_limit_reached", {
      details: { running: quota.running, limit: quota.limit, used: quota.used },
    });
  }

  const id = uuidv7();
  let row: ExportRow | undefined;
  try {
    const rows = await database.query<ExportRow>(
      `INSERT INTO data_exports (id, user_id, format, status, snapshot_at)
       VALUES ($1, $2, $3, 'running', $4)
       RETURNING id, format, status, progress_percent, snapshot_at, file_key, file_bytes,
                 expires_at, error_code, completed_at, created_at, updated_at`,
      [id, userId, input.format, now.toISOString()],
    );
    row = rows[0];
  } catch (error) {
    // The partial unique index is the race-safe guard: a concurrent request that passed
    // the quota check landed first, so this one answers the same 429.
    if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") {
      throw new AppError("export_limit_reached", {
        details: { running: 1, limit: quota.limit, used: quota.used },
      });
    }
    throw error;
  }
  if (row === undefined) throw new Error("export insert returned no row");

  await appendOutboxEvent(asSqlExecutor(database), {
    jobName: config.jobs.exportGenerationQueue,
    idempotencyKey: `export.generation.${id}`,
    payload: { exportId: id, userId },
  });
  return present(row);
}

interface ExportQuota {
  running: number;
  limit: number;
  used: number;
}

/** The 1-running + 5-per-rolling-24 h business quota (PROF-05, AC-FR-132-2). */
export async function exportQuota(database: Queryable, userId: string, now: Date): Promise<ExportQuota> {
  const limit = 5;
  const start = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const rows = await database.query<{ running: string; used: string }>(
    `SELECT count(*) FILTER (WHERE status = 'running')::text AS running,
            count(*) FILTER (WHERE created_at >= $2)::text AS used
       FROM data_exports
      WHERE user_id = $1`,
    [userId, start.toISOString()],
  );
  const row = rows[0];
  return {
    running: Number(row?.running ?? "0"),
    limit,
    used: Number(row?.used ?? "0"),
  };
}


/** The file store: local disk under the configured directory (Key Decisions). */
export interface ExportFileStore {
  write(key: string, bytes: Uint8Array): Promise<void>;
  read(key: string): Promise<Uint8Array>;
  remove(key: string): Promise<void>;
}

export function createLocalExportFileStore(directory: string): ExportFileStore {
  const root = join(directory, "exports");
  return {
    async write(key, bytes) {
      await mkdir(root, { recursive: true });
      await writeFile(join(root, key), bytes);
    },
    async read(key) {
      return readFile(join(root, key));
    },
    async remove(key) {
      await rm(join(root, key), { force: true });
    },
  };
}

/** `export_directory` configuration: EXPORT_DIR env or a local default. */
export function exportDirectory(envDirectory: string | undefined): string {
  return envDirectory ?? ".artifacts/exports";
}

/** The configured store: EXPORT_DIR (default `.artifacts/exports`). */
export function configuredExportFileStore(): ExportFileStore {
  return createLocalExportFileStore(exportDirectory(readEnv().EXPORT_DIR));
}

/** CSV cell: RFC 4180 quoting, plus the formula-character prefix (API-SECURITY 5). */
export function escapeCsvCell(value: unknown): string {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** One CSV file: header row plus the section's rows, all cells escaped. */
export function buildCsv(section: string, rows: readonly unknown[]): string {
  const headers = new Set<string>();
  for (const row of rows) {
    if (typeof row === "object" && row !== null) {
      for (const key of Object.keys(row as Record<string, unknown>)) headers.add(key);
    }
  }
  const headerList = [...headers];
  const lines = [headerList.join(",")];
  for (const row of rows) {
    if (typeof row !== "object" || row === null) continue;
    const record = row as Record<string, unknown>;
    lines.push(headerList.map((header) => escapeCsvCell(record[header])).join(","));
  }
  return `${lines.join("\n")}\n`;
}

/** JSON export: one object with the 7 sections under their manifest keys. */
export function buildJson(sections: readonly { section: string; rows: readonly unknown[] }[]): string {
  const object: Record<string, unknown> = {};
  for (const entry of sections) object[entry.section] = entry.rows;
  return JSON.stringify(object, null, 2);
}

const ZIP_HEADER = Buffer.from([0x50, 0x4b, 0x03, 0x04]);

/** A minimal ZIP writer for the 7 CSV files (PROF-08, AC-FR-130-1). No external dep. */
export function buildZip(files: readonly { name: string; content: string }[]): Uint8Array {
  const entries: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  // Fixed 1980-01-01 00:00: DOS time 0, date (1 << 5) | 1: reproducible bytes, and a
  // year the ZIP format accepts (its epoch is 1980).
  const dosTime = 0;
  const dosDate = (1 << 5) | 1;

  for (const file of files) {
    const name = Buffer.from(file.name, "utf8");
    const data = Buffer.from(file.content, "utf8");
    const compressed = deflateRawSync(data);
    const crc = crc32(data) >>> 0;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(ZIP_HEADER.readUInt32LE(0), 0);
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(0, 6); // flags
    local.writeUInt16LE(8, 8); // method: deflate
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28); // extra length
    entries.push(local, name, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(data.length, 24);
    centralHeader.writeUInt16LE(name.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra
    centralHeader.writeUInt16LE(0, 32); // comment
    centralHeader.writeUInt16LE(0, 34); // disk
    centralHeader.writeUInt16LE(0, 36); // internal attrs
    centralHeader.writeUInt32LE(0, 38); // external attrs
    centralHeader.writeUInt32LE(offset, 42);
    central.push(centralHeader, name);
    offset += local.length + name.length + compressed.length;
  }

  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  const centralSize = central.reduce((sum, part) => sum + part.length, 0);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);

  return Buffer.concat([...entries, ...central, end]);
}

/**
 * Worker generation job (BACKGROUND-JOBS "Export generation", event on request). Reads
 * every registered contributor, builds the format's file, writes it, and marks the row
 * completed. A failure marks the row failed with `error_code` and leaves no file, so a
 * client is never offered a partial download (AC-FR-132-3).
 */
export async function generateExport(
  database: Queryable,
  exportId: string,
  userId: string,
  store: ExportFileStore,
  now: Date,
): Promise<{ format: string; bytes: number }> {
  const row = await rowById(database, exportId);
  if (row === undefined || row.user_id !== userId) throw new AppError("not_found");
  if (row.status !== "running") return { format: row.format, bytes: Number(row.file_bytes ?? 0) };

  // The process must have registered the contributors before it serves exports. An
  // unregistered worker would otherwise write an empty archive and mark it completed.
  const contributors = exportContributors.entries();
  if (contributors.length === 0) throw new AppError("internal_error");
  const sections: { section: string; rows: readonly unknown[] }[] = [];
  const total = contributors.length;
  for (const [index, [, contributor]] of contributors.entries()) {
    const section = await contributor(userId);
    sections.push(section);
    const progress = Math.min(100, Math.round(((index + 1) / total) * 90));
    await database.query(
      `UPDATE data_exports SET progress_percent = $2, updated_at = $3 WHERE id = $1`,
      [exportId, progress, now.toISOString()],
    );
  }

  let key = `${exportId}.json`;
  let bytes: Uint8Array;
  if (row.format === "csv") {
    const csvFiles = sections
      .filter((entry) => entry.section !== "profile")
      .map((entry) => ({ name: `${entry.section}.csv`, content: buildCsv(entry.section, entry.rows) }));
    bytes = buildZip(csvFiles);
    key = `${exportId}.zip`;
  } else {
    bytes = new TextEncoder().encode(buildJson(sections));
  }

  await store.write(key, bytes);

  const expiresAt = new Date(now.getTime() + config.export.lifetimeHours * 60 * 60 * 1000);
  await database.query(
    `UPDATE data_exports
        SET status = 'completed', progress_percent = 100, file_key = $2, file_bytes = $3,
            expires_at = $4, completed_at = $5, updated_at = $5
      WHERE id = $1`,
    [exportId, key, bytes.length, expiresAt.toISOString(), now.toISOString()],
  );
  return { format: row.format, bytes: bytes.length };
}

/** Worker failure path: mark the row failed, leave no file (AC-FR-132-3). */
export async function failExport(
  database: Queryable,
  exportId: string,
  errorCode: string,
  now: Date,
): Promise<void> {
  await database.query(
    `UPDATE data_exports
        SET status = 'failed', error_code = $2, updated_at = $3, completed_at = $3
      WHERE id = $1 AND status = 'running'`,
    [exportId, errorCode, now.toISOString()],
  );
}

/**
 * Generation entry point for the worker: a contributor or store failure marks the row
 * failed before the error leaves, so a failed job can never leave a `running` row that
 * blocks the quota (AC-FR-132-3, and the queue does not retry).
 */
export async function runExportGeneration(
  database: Queryable,
  exportId: string,
  userId: string,
  store: ExportFileStore,
  now: Date,
): Promise<{ format: string; bytes: number }> {
  try {
    return await generateExport(database, exportId, userId, store, now);
  } catch (error) {
    await failExport(
      database,
      exportId,
      error instanceof AppError ? error.code : "internal_error",
      now,
    );
    throw error;
  }
}

/** PROF-08: stream the finished file; ownership and expiry checked per request. */
export async function readExportFile(
  database: Queryable,
  store: ExportFileStore,
  userId: string,
  exportId: string,
  now: Date,
): Promise<{ bytes: Uint8Array; format: "csv" | "json" }> {
  const row = await rowById(database, exportId);
  if (row === undefined || row.user_id !== userId) throw new AppError("not_found");
  if (row.status === "running") {
    throw new AppError("export_not_ready", { details: { status: "running" } });
  }
  if (row.status !== "completed" || row.file_key === null) throw new AppError("not_found");
  if (row.expires_at !== null && row.expires_at.getTime() <= now.getTime()) throw new AppError("not_found");

  try {
    const bytes = await store.read(row.file_key);
    return { bytes, format: row.format };
  } catch {
    throw new AppError("storage_unavailable");
  }
}

/** Export file expiry (BACKGROUND-JOBS "Export file expiry", cron hourly, >24 h). */
export async function expireExports(database: Queryable, store: ExportFileStore, now: Date): Promise<number> {
  const cutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const rows = await database.query<{ id: string; file_key: string | null }>(
    `SELECT id, file_key FROM data_exports
      WHERE status = 'completed' AND expires_at < $1`,
    [cutoff.toISOString()],
  );
  for (const row of rows) {
    if (row.file_key !== null) await store.remove(row.file_key);
  }
  if (rows.length === 0) return 0;
  await database.query(
    `DELETE FROM data_exports WHERE id = ANY($1::uuid[])`,
    [rows.map((row) => row.id)],
  );
  return rows.length;
}

/**
 * Account purge for exports (FR-007, NFR-031): the rows cascade from `users`, but the
 * files live on disk and must be removed explicitly.
 */
export async function purgeExports(
  database: Queryable,
  store: ExportFileStore,
  userId: string,
): Promise<number> {
  const rows = await database.query<{ file_key: string | null }>(
    `SELECT file_key FROM data_exports WHERE user_id = $1`,
    [userId],
  );
  for (const row of rows) {
    if (row.file_key !== null) await store.remove(row.file_key);
  }
  const deleted = await database.query<{ id: string }>(
    `DELETE FROM data_exports WHERE user_id = $1 RETURNING id`,
    [userId],
  );
  return deleted.length;
}

/** Scheduled job: hourly export file expiry (BACKGROUND-JOBS section 2). */
export const exportExpiryJob = {
  name: config.jobs.exportExpiryQueue,
  cron: config.jobs.exportExpiryCron,
  run: (database: Queryable, now: Date) =>
    expireExports(database, configuredExportFileStore(), now),
};
