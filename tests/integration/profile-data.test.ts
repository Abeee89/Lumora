import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inflateRawSync } from "node:zlib";

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

import { purgeHandlers } from "@/kernel/registries";
import {
  createLocalExportFileStore,
  purgeAccount,
  runBackupRepurge,
  runExportGeneration,
  sweepExpiredDeletions,
} from "@/modules/profile/public";
import {
  call,
  callDownload,
  database,
  errorEnvelopeSchema,
  parseBody,
  sessionSchema,
  signUpUser,
  subjectSchema,
  type TestUser,
} from "./support/api";
import { startApiEnvironment, type ApiEnvironment } from "./support/environment";

/**
 * MILESTONES M14 acceptance for PROF-04..PROF-08: the export lifecycle (running, replay,
 * quota, generation, download, ownership, expiry, failure), the reconciliation of
 * AC-E2E-09, the purge of export files, and account deletion with its proof rules and
 * jobs (NFR-031, NFR-104).
 */
const dataExportSchema = z
  .object({
    id: z.string(),
    format: z.enum(["csv", "json"]),
    status: z.enum(["running", "completed", "failed"]),
    progressPercent: z.number().int().min(0).max(100),
    snapshotAt: z.string(),
    fileBytes: z.number().int().positive().optional(),
    expiresAt: z.string().optional(),
    errorCode: z.string().optional(),
    completedAt: z.string().optional(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();

const exportListSchema = z.object({ data: z.array(dataExportSchema) }).strict();

describe("data export and account deletion", () => {
  let environment: ApiEnvironment;
  let exportRoot: string;

  beforeAll(async () => {
    environment = await startApiEnvironment();
    exportRoot = await mkdtemp(join(tmpdir(), "lumora-exports-"));
    process.env.EXPORT_DIR = exportRoot;
  }, 240_000);

  afterAll(async () => {
    delete process.env.EXPORT_DIR;
    await database().end();
    await environment?.stop();
    await rm(exportRoot, { recursive: true, force: true });
  });

  const store = () => createLocalExportFileStore(exportRoot);

  const errorOf = (response: { body: unknown; status: number }) =>
    parseBody(errorEnvelopeSchema, response, "error");

  async function createSubject(user: TestUser, name = "Physics"): Promise<string> {
    const response = await call("/api/app/subjects", {
      method: "POST",
      cookie: user.cookie,
      headers: { "idempotency-key": crypto.randomUUID() },
      body: { name, color: "teal" },
    });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return parseBody(subjectSchema, response, "POST /api/app/subjects").id;
  }

  /** An instant `hours` ago at the top of the hour, always in the past. */
  const ago = (hours: number): string => {
    const date = new Date();
    date.setUTCHours(date.getUTCHours() - hours, 0, 0, 0);
    return date.toISOString();
  };

  async function createSession(
    user: TestUser,
    subjectId: string,
    hoursAgo: number,
    minutes: number,
  ): Promise<string> {
    const startedAt = ago(hoursAgo);
    const endedAt = new Date(Date.parse(startedAt) + minutes * 60 * 1000).toISOString();
    const response = await call("/api/app/sessions", {
      method: "POST",
      cookie: user.cookie,
      headers: { "idempotency-key": crypto.randomUUID() },
      body: { subjectId, startedAt, endedAt },
    });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return parseBody(sessionSchema, response, "POST /api/app/sessions").id;
  }

  const postExport = (user: TestUser, format: "csv" | "json", key = crypto.randomUUID()) =>
    call("/api/app/exports", {
      method: "POST",
      cookie: user.cookie,
      headers: { "idempotency-key": key },
      body: { format },
    });

  const getExport = (user: TestUser, id: string) =>
    call(`/api/app/exports/${id}`, { cookie: user.cookie });

  const downloadExport = (user: TestUser, id: string) =>
    callDownload(`/api/app/exports/${id}/download`, { cookie: user.cookie });

  /** Requests an export, generates it in-process, and returns its id. */
  async function completedExport(user: TestUser, format: "csv" | "json"): Promise<string> {
    const response = await postExport(user, format);
    expect(response.status, JSON.stringify(response.body)).toBe(202);
    const created = parseBody(dataExportSchema, response, "POST /api/app/exports");
    await runExportGeneration(database(), created.id, user.userId, store(), new Date());
    return created.id;
  }

  /** A user with a subject, two sessions, a topic, a task and a note. */
  async function seededUser(): Promise<TestUser> {
    const user = await signUpUser();
    const subjectId = await createSubject(user);
    await createSession(user, subjectId, 4, 45);
    await createSession(user, subjectId, 2, 30);

    const topic = await call(`/api/app/subjects/${subjectId}/topics`, {
      method: "POST",
      cookie: user.cookie,
      headers: { "idempotency-key": crypto.randomUUID() },
      body: { name: "Kinematics" },
    });
    expect(topic.status, JSON.stringify(topic.body)).toBe(201);

    const task = await call("/api/app/todos", {
      method: "POST",
      cookie: user.cookie,
      headers: { "idempotency-key": crypto.randomUUID() },
      body: { title: "Read chapter 2", subjectId },
    });
    expect(task.status, JSON.stringify(task.body)).toBe(201);

    const note = await call("/api/app/notes", {
      method: "POST",
      cookie: user.cookie,
      headers: { "idempotency-key": crypto.randomUUID() },
      body: { title: "Formulas", body: "# v = d / t", subjectId },
    });
    expect(note.status, JSON.stringify(note.body)).toBe(201);
    const timerSettings = await call("/api/app/timer/settings", {
      method: "PATCH",
      cookie: user.cookie,
      body: { focusMin: 30 },
    });
    expect(timerSettings.status, JSON.stringify(timerSettings.body)).toBe(200);

    return user;
  }

  describe("PROF-05..08 export lifecycle", () => {
    it("enqueues one export, replays it, refuses a second, then downloads it", async () => {
      const user = await seededUser();

      const key = crypto.randomUUID();
      const requested = await postExport(user, "csv", key);
      expect(requested.status).toBe(202);
      const created = parseBody(dataExportSchema, requested, "POST /api/app/exports");
      expect(created).toMatchObject({ format: "csv", status: "running", progressPercent: 0 });
      expect(requested.headers.get("location")).toBe(`/api/app/exports/${created.id}`);

      // AC-FR-048-1 discipline, applied to the export create: one key, one row.
      const replay = await postExport(user, "csv", key);
      expect(replay.status).toBe(202);
      expect(replay.headers.get("idempotent-replay")).toBe("true");
      expect(parseBody(dataExportSchema, replay, "replay").id).toBe(created.id);

      const second = await postExport(user, "json");
      expect(second.status).toBe(429);
      expect(errorOf(second)).toMatchObject({
        code: "export_limit_reached",
        details: { running: 1, limit: 5, used: 1 },
      });

      const running = await getExport(user, created.id);
      expect(running.status).toBe(200);
      expect(parseBody(dataExportSchema, running, "GET export")).toMatchObject({ status: "running" });

      const notReady = await downloadExport(user, created.id);
      expect(notReady.status).toBe(409);
      expect(notReady.error).toMatchObject({ code: "export_not_ready" });

      const list = await call("/api/app/exports", { cookie: user.cookie });
      expect(list.status).toBe(200);
      expect(parseBody(exportListSchema, list, "GET exports").data.map((row) => row.id)).toEqual([
        created.id,
      ]);

      const generatedAt = new Date();
      const generated = await runExportGeneration(database(), created.id, user.userId, store(), generatedAt);
      expect(generated.format).toBe("csv");

      const completed = parseBody(dataExportSchema, await getExport(user, created.id), "GET export");
      expect(completed).toMatchObject({ status: "completed", progressPercent: 100 });
      expect(completed.fileBytes).toBe(generated.bytes);
      expect(completed.expiresAt).toBe(
        new Date(generatedAt.getTime() + 48 * 60 * 60 * 1000).toISOString(),
      );

      const download = await downloadExport(user, created.id);
      expect(download.status).toBe(200);
      expect(download.headers.get("content-type")).toBe("application/zip");
      expect(download.headers.get("content-disposition")).toBe(
        `attachment; filename="lumora-export-${created.id}.zip"`,
      );
      expect(download.headers.get("content-length")).toBe(String(download.bytes.byteLength));
      expect(download.headers.get("x-content-type-options")).toBe("nosniff");
      expect(download.headers.get("cache-control")).toBe("no-store");

      const entries = zipEntries(download.bytes);
      expect([...entries.keys()].sort()).toEqual([
        "exams.csv",
        "goals.csv",
        "notes.csv",
        "plans.csv",
        "sessions.csv",
        "subjects.csv",
        "tasks.csv",
        "timer.csv",
        "topics.csv",
      ]);

      // AC-E2E-09: the export reconciles with the statistics source, with zero difference.
      const sessionsCsv = parseCsv(entries.get("sessions.csv") ?? "");
      const header = sessionsCsv[0] ?? [];
      const durationIndex = header.indexOf("duration_seconds");
      expect(durationIndex).toBeGreaterThan(-1);
      const exportedSeconds = sessionsCsv
        .slice(1)
        .filter((row) => row.length > 1)
        .reduce((sum, row) => sum + Number(row[durationIndex] ?? "0"), 0);
      expect(sessionsCsv.length).toBe(3);

      const statistics = await database().one<{ seconds: string }>(
        "SELECT sum(seconds)::text AS seconds FROM study_session_days WHERE user_id = $1",
        [user.userId],
      );
      expect(exportedSeconds).toBe(Number(statistics?.seconds ?? "0"));
      expect(exportedSeconds).toBe((45 + 30) * 60);
    });

    it("generates a 10,000-session export inside the 60 s budget (NFR-005)", async () => {
      const user = await signUpUser();
      const subjectId = await createSubject(user);
      await database().query(
        `INSERT INTO study_sessions
           (id, user_id, subject_id, source, started_at, ended_at, duration_seconds,
            auto_closed, timezone, local_date, day_rollover_hour)
         SELECT gen_random_uuid(), $1, $2, 'manual',
                timestamptz '2025-01-01' + series * interval '2 minutes',
                timestamptz '2025-01-01' + series * interval '2 minutes' + interval '1 minute',
                60, true, 'UTC', (timestamptz '2025-01-01' + series * interval '2 minutes')::date, 0
           FROM generate_series(1, 10000) AS series`,
        [user.userId, subjectId],
      );

      const requested = await postExport(user, "csv");
      expect(requested.status, JSON.stringify(requested.body)).toBe(202);
      const created = parseBody(dataExportSchema, requested, "POST /api/app/exports");

      const started = performance.now();
      await runExportGeneration(database(), created.id, user.userId, store(), new Date());
      const elapsed = performance.now() - started;
      console.info(`NFR-005: export of 10,000 sessions took ${Math.round(elapsed)} ms`);
      expect(elapsed).toBeLessThan(60_000);

      const download = await downloadExport(user, created.id);
      expect(download.status).toBe(200);
      const entries = zipEntries(download.bytes);
      expect(entries.get("sessions.csv")?.split("\n").length).toBe(10_002);
    }, 120_000);

    it("writes the JSON export with the profile included (FR-131)", async () => {
      const user = await seededUser();
      const id = await completedExport(user, "json");

      const download = await downloadExport(user, id);
      expect(download.status).toBe(200);
      expect(download.headers.get("content-type")).toBe("application/json");
      expect(download.headers.get("content-disposition")).toBe(
        `attachment; filename="lumora-export-${id}.json"`,
      );

      const body = JSON.parse(new TextDecoder().decode(download.bytes)) as Record<string, unknown[]>;
      expect(Object.keys(body).sort()).toEqual([
        "exams",
        "goals",
        "notes",
        "plans",
        "profile",
        "sessions",
        "subjects",
        "tasks",
        "timer",
        "topics",
      ]);
      expect(body.profile).toHaveLength(1);
      expect(body.profile?.[0]).toMatchObject({ email: user.email, timezone: "UTC" });
      const sessions = (body.sessions ?? []) as { duration_seconds: number }[];
      expect(sessions).toHaveLength(2);
      const exportedSeconds = sessions.reduce((sum, row) => sum + row.duration_seconds, 0);
      const statistics = await database().one<{ seconds: string }>(
        "SELECT sum(seconds)::text AS seconds FROM study_session_days WHERE user_id = $1",
        [user.userId],
      );
      expect(exportedSeconds).toBe(Number(statistics?.seconds ?? "0"));
    });

    it("exports the timer settings row when the account never started a run (NFR-032)", async () => {
      const user = await seededUser();
      const id = await completedExport(user, "json");

      const download = await downloadExport(user, id);
      expect(download.status).toBe(200);
      const body = JSON.parse(new TextDecoder().decode(download.bytes)) as Record<string, unknown[]>;
      expect(body.timer).toEqual([expect.objectContaining({ kind: "settings", focus_min: 30 })]);
    });

    it("hides another user's export and answers a malformed id like a miss (NFR-016)", async () => {
      const owner = await seededUser();
      const id = await completedExport(owner, "csv");
      const other = await signUpUser();

      const detail = await getExport(other, id);
      expect(detail.status).toBe(404);
      expect(errorOf(detail)).toMatchObject({ code: "not_found" });

      const download = await downloadExport(other, id);
      expect(download.status).toBe(404);
      expect(download.error).toMatchObject({ code: "not_found" });

      const malformed = await getExport(owner, "not-a-uuid");
      expect(malformed.status).toBe(404);
      expect(errorOf(malformed)).toMatchObject({ code: "not_found" });
    });

    it("enforces the five-a-day quota and reports it in details (AC-FR-132-2)", async () => {
      const user = await signUpUser();
      for (let index = 0; index < 5; index += 1) {
        await database().query(
          `INSERT INTO data_exports (id, user_id, format, status, snapshot_at, progress_percent,
                                    file_key, file_bytes, expires_at, completed_at)
           VALUES ($1, $2, 'csv', 'completed', now() - interval '1 hour', 100, $3, 10,
                   now() + interval '1 hour', now() - interval '1 hour')`,
          [crypto.randomUUID(), user.userId, `${crypto.randomUUID()}.zip`],
        );
      }

      const refused = await postExport(user, "json");
      expect(refused.status).toBe(429);
      expect(errorOf(refused)).toMatchObject({
        code: "export_limit_reached",
        details: { running: 0, limit: 5, used: 5 },
      });
    });

    it("treats an expired file as missing and a failed export as an error resource", async () => {
      const user = await seededUser();
      const expired = await completedExport(user, "csv");
      await database().query(
        "UPDATE data_exports SET expires_at = now() - interval '1 minute' WHERE id = $1",
        [expired],
      );
      const download = await downloadExport(user, expired);
      expect(download.status).toBe(404);
      expect(download.error).toMatchObject({ code: "not_found" });

      const failed = await completedExport(user, "json");
      await database().query(
        `UPDATE data_exports SET status = 'failed', error_code = 'storage_unavailable',
                file_key = NULL, file_bytes = NULL, expires_at = NULL WHERE id = $1`,
        [failed],
      );
      const detail = parseBody(dataExportSchema, await getExport(user, failed), "GET export");
      expect(detail).toMatchObject({ status: "failed", errorCode: "storage_unavailable" });
      const failedDownload = await downloadExport(user, failed);
      expect(failedDownload.status).toBe(404);
    });

    it("deletes the export rows and files on account purge (NFR-031)", async () => {
      const user = await seededUser();
      const id = await completedExport(user, "csv");
      const fileKey = `${id}.zip`;
      await expect(store().read(fileKey)).resolves.toBeInstanceOf(Uint8Array);

      const handler = purgeHandlers.entries().find(([key]) => key === "exports")?.[1];
      expect(handler).toBeDefined();
      const removed = await handler?.(user.userId);
      expect(removed).toBe(1);

      await expect(store().read(fileKey)).rejects.toThrow();
      const rows = await database().query("SELECT id FROM data_exports WHERE user_id = $1", [user.userId]);
      expect(rows).toEqual([]);
    });
  });

  describe("PROF-04 account deletion", () => {
    const deletion = (user: TestUser, body: Record<string, unknown>) =>
      call("/api/app/account/deletion", { method: "POST", cookie: user.cookie, body });

    it("refuses a wrong confirmation or proof and leaves the account usable", async () => {
      const user = await signUpUser();

      const wrongWord = await deletion(user, { confirmation: "delete", password: user.password });
      expect(wrongWord.status).toBe(400);
      expect(errorOf(wrongWord)).toMatchObject({ code: "validation_failed" });

      const wrongPassword = await deletion(user, { confirmation: "DELETE", password: "not it" });
      expect(wrongPassword.status).toBe(401);
      expect(errorOf(wrongPassword)).toMatchObject({ code: "invalid_credentials" });

      const missingProof = await deletion(user, { confirmation: "DELETE" });
      expect(missingProof.status).toBe(400);
      expect(errorOf(missingProof)).toMatchObject({ code: "validation_failed" });

      const raw = await database().one<{ deletion_requested_at: Date | null }>(
        "SELECT deletion_requested_at FROM users WHERE id = $1",
        [user.userId],
      );
      expect(raw?.deletion_requested_at).toBeNull();

      const stillSignedIn = await call("/api/app/profile", { cookie: user.cookie });
      expect(stillSignedIn.status).toBe(200);
    });

    it("blocks the account, revokes every session and discards the timer", async () => {
      const user = await signUpUser();
      const subjectId = await createSubject(user);
      const started = await call("/api/app/timer/start", {
        method: "POST",
        cookie: user.cookie,
        headers: { "idempotency-key": crypto.randomUUID() },
        body: { mode: "stopwatch", subjectId },
      });
      expect(started.status, JSON.stringify(started.body)).toBe(201);

      const requested = await deletion(user, { confirmation: "DELETE", password: user.password });
      expect(requested.status, JSON.stringify(requested.body)).toBe(202);
      const body = requested.body as { requestedAt: string };
      expect(Date.parse(body.requestedAt)).not.toBeNaN();
      // The response is the last authenticated call: the cookie is cleared in it.
      expect(requested.headers.getSetCookie().join("\n")).toMatch(/lumora_session=;/);

      const after = await call("/api/app/profile", { cookie: user.cookie });
      expect(after.status).toBe(401);
      expect(errorOf(after)).toMatchObject({ code: "session_revoked" });

      const timer = await database().query("SELECT id FROM timer_runs WHERE user_id = $1", [user.userId]);
      expect(timer).toEqual([]);

      const log = await database().one<{ purged_at: Date | null; requested_at: Date }>(
        "SELECT purged_at, requested_at FROM account_deletion_log WHERE user_id = $1",
        [user.userId],
      );
      expect(log?.purged_at).toBeNull();
      expect(log?.requested_at.toISOString()).toBe(body.requestedAt);
    }, 30_000);

    it("purges every owned row once and keeps the audit row", async () => {
      const user = await signUpUser();
      const id = await completedExport(user, "csv");
      expect(await deletion(user, { confirmation: "DELETE", password: user.password })).toMatchObject({
        status: 202,
      });

      const now = new Date();
      const first = await purgeAccount(database(), user.userId, now);
      expect(first.purged).toBe(true);

      const userRow = await database().one("SELECT id FROM users WHERE id = $1", [user.userId]);
      expect(userRow).toBeUndefined();
      const profileRow = await database().one("SELECT user_id FROM user_profiles WHERE user_id = $1", [
        user.userId,
      ]);
      expect(profileRow).toBeUndefined();
      await expect(store().read(`${id}.zip`)).rejects.toThrow();

      const log = await database().one<{ purged_at: Date | null }>(
        "SELECT purged_at FROM account_deletion_log WHERE user_id = $1",
        [user.userId],
      );
      expect(log?.purged_at?.toISOString()).toBe(now.toISOString());

      expect(await purgeAccount(database(), user.userId, now)).toEqual({ purged: false });
    }, 30_000);

    it("re-purges after a restore and sweeps a 31-day-old request (NFR-104)", async () => {
      const restored = await signUpUser();
      const expired = await signUpUser();
      const fresh = await signUpUser();
      await database().query(
        `INSERT INTO account_deletion_log (user_id, requested_at)
         VALUES ($1, now() - interval '2 days'), ($2, now() - interval '31 days'),
                ($3, now() - interval '1 day')
         ON CONFLICT (user_id) DO NOTHING`,
        [restored.userId, expired.userId, fresh.userId],
      );

      // The sweep takes the 30-day grace only; the 1-day request keeps its account.
      expect(await sweepExpiredDeletions(database(), new Date())).toBe(1);
      const expiredRow = await database().one("SELECT id FROM users WHERE id = $1", [expired.userId]);
      expect(expiredRow).toBeUndefined();
      const freshRow = await database().one("SELECT id FROM users WHERE id = $1", [fresh.userId]);
      expect(freshRow).toBeDefined();

      // A restore replays every row still lacking `purged_at`, recent requests included.
      const pending = await database().query<{ user_id: string }>(
        "SELECT user_id FROM account_deletion_log WHERE purged_at IS NULL",
      );
      expect(pending.length).toBeGreaterThanOrEqual(2);
      expect(await runBackupRepurge(database(), new Date())).toBe(pending.length);

      const restoredRow = await database().one("SELECT id FROM users WHERE id = $1", [restored.userId]);
      expect(restoredRow).toBeUndefined();
      const freshAfter = await database().one("SELECT id FROM users WHERE id = $1", [fresh.userId]);
      expect(freshAfter).toBeUndefined();
      const stillPending = await database().query(
        "SELECT user_id FROM account_deletion_log WHERE purged_at IS NULL",
      );
      expect(stillPending).toEqual([]);
    }, 30_000);
  });
});

/** The CSV reader for the assertions above: RFC 4180 quoting, `\n` line ends. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"' && cell === "") {
      quoted = true;
    } else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else if (char !== "\r") {
      cell += char;
    }
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/** Local-header walk over the ZIP `buildZip` writes; returns inflated entries by name. */
function zipEntries(bytes: Uint8Array): Map<string, string> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const entries = new Map<string, string>();
  for (let offset = 0; offset + 30 <= bytes.length; ) {
    if (view.getUint32(offset, true) !== 0x04034b50) break;
    const compressedLength = view.getUint32(offset + 18, true);
    const nameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    const start = offset + 30 + nameLength + extraLength;
    const name = new TextDecoder().decode(bytes.subarray(offset + 30, offset + 30 + nameLength));
    entries.set(
      name,
      inflateRawSync(bytes.subarray(start, start + compressedLength)).toString("utf8"),
    );
    offset = start + compressedLength;
  }
  return entries;
}