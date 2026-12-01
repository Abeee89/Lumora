"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { apiRequest, type ApiFailure } from "../api-client";
import { Button } from "../control";
import { messageFor } from "../messages";

/** The wire shape of `DataExport` (API-SCHEMAS section 4). */
export interface ExportView {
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

/** A-15 fixes this copy for the export quota failure. */
const QUOTA_COPY = "An export is already in progress. Wait for it to finish.";
const POLL_MS = 1_500;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDay(instant: string): string {
  return new Date(instant).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** A-15 Data section: request an export, follow its progress, download the finished file. */
export function DataExport({ initial }: { initial: ExportView[] }) {
  const [rows, setRows] = useState<ExportView[]>(initial);
  const [failure, setFailure] = useState<ApiFailure | null>(null);
  const [pendingFormat, setPendingFormat] = useState<"csv" | "json" | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const keys = useRef(new Map<string, string>());
  const announced = useRef(new Set<string>(initial.filter((row) => row.status === "completed").map((row) => row.id)));

  const running = rows.some((row) => row.status === "running");

  const noteCompletions = useCallback((next: ExportView[]) => {
    for (const row of next) {
      if (row.status !== "completed" || announced.current.has(row.id)) continue;
      announced.current.add(row.id);
      setAnnouncement(`Your ${row.format.toUpperCase()} export is ready to download.`);
    }
    for (const row of next) {
      if (row.status !== "failed" || announced.current.has(row.id)) continue;
      announced.current.add(row.id);
      setAnnouncement(`Your ${row.format.toUpperCase()} export failed. Try again.`);
    }
  }, []);

  const refresh = useCallback(async () => {
    const result = await apiRequest<{ data: ExportView[] }>("/api/app/exports", { method: "GET" });
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    setFailure(null);
    setRows(result.data.data);
    noteCompletions(result.data.data);
  }, [noteCompletions]);

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => {
      void refresh();
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [running, refresh]);

  const request = async (format: "csv" | "json") => {
    setFailure(null);
    setPendingFormat(format);
    const key = keys.current.get(format) ?? crypto.randomUUID();
    keys.current.set(format, key);
    const result = await apiRequest<ExportView>("/api/app/exports", {
      method: "POST",
      headers: { "idempotency-key": key },
      body: { format },
    });
    setPendingFormat(null);
    if (!result.ok) {
      if (result.failure.code !== "request_in_progress") keys.current.delete(format);
      setFailure(result.failure);
      return;
    }
    keys.current.delete(format);
    setAnnouncement(`Your ${format.toUpperCase()} export started.`);
    await refresh();
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-2">
        Download a copy of your subjects, sessions, plan entries, to-dos, notes and exams.
        The file is a point in time snapshot and is removed after two days.
      </p>

      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>

      {failure !== null && (
        <p className="text-sm font-semibold text-error">
          {failure.code === "export_limit_reached"
            ? QUOTA_COPY
            : messageFor(failure.code, failure.message)}
        </p>
      )}

      <div className="flex flex-wrap gap-3">
        <Button
          onClick={() => void request("csv")}
          pending={pendingFormat === "csv"}
          disabled={pendingFormat !== null}
        >
          Export as CSV
        </Button>
        <Button
          variant="secondary"
          onClick={() => void request("json")}
          pending={pendingFormat === "json"}
          disabled={pendingFormat !== null}
        >
          Export as JSON
        </Button>
      </div>

      {rows.length === 0 ? (
        <p className="text-sm text-muted">No exports yet.</p>
      ) : (
        <ul className="space-y-2">
          {rows.map((row) => (
            <li
              key={row.id}
              className="space-y-2 rounded-card border border-line bg-surface p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-ink">
                    {row.format.toUpperCase()} export
                    <span className="ml-2 font-normal text-muted">{formatDay(row.createdAt)}</span>
                  </p>
                  {row.status === "completed" && row.expiresAt !== undefined && (
                    <p className="text-xs text-muted">Available until {formatDay(row.expiresAt)}</p>
                  )}
                </div>

                {row.status === "running" && (
                  <div className="space-y-1">
                    <div
                      role="progressbar"
                      aria-label={`${row.format.toUpperCase()} export progress`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={row.progressPercent}
                      aria-valuetext={`${row.progressPercent}%`}
                      className="h-2 w-full overflow-hidden rounded-full bg-sunken"
                    >
                      <div
                        className="h-full rounded-full bg-primary"
                        style={{ width: `${row.progressPercent}%` }}
                      />
                    </div>
                    <p className="text-xs text-muted">Preparing your export, {row.progressPercent}%.</p>
                  </div>
                )}

                {row.status === "completed" && (
                  <div className="space-y-1 text-sm text-ink-2">
                    <p>Ready{row.fileBytes === undefined ? "" : `, ${formatBytes(row.fileBytes)}`}.</p>
                    <a
                      className="inline-flex min-h-11 items-center text-primary underline underline-offset-2 hover:text-primary-hover"
                      href={`/api/app/exports/${row.id}/download`}
                      download
                    >
                      Download
                    </a>
                  </div>
                )}

                {row.status === "failed" && (
                  <p className="text-sm text-error">
                    This export failed. Start a new one.
                  </p>
                )}
              </li>
          ))}
        </ul>
      )}
    </div>
  );
}