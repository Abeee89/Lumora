/**
 * Notes (FR-100..FR-104): markdown attached to a subject and an optional topic of it.
 * The body is stored exactly as typed; sanitization is a render-time concern owned by
 * `render.ts` (ADR-007). Edits are optimistic: every save carries the known version and a
 * stale save answers `stale_version` with the full current note, never a merge (EC-020).
 *
 * A note follows its subject's archive: it is hidden while the subject is archived and
 * returns unchanged on restore (FR-104, EC-007).
 */
import { config } from "../../kernel/config";
import { uuidv7 } from "../../kernel/crypto";
import type { Queryable } from "../../kernel/db";
import { AppError } from "../../kernel/errors";
import * as subjects from "../subjects/public";
import * as topics from "../topics/public";
import { renderNoteMarkdown, type RenderResult } from "./render";

export interface Note {
  id: string;
  subjectId: string;
  topicId: string | null;
  title: string;
  body: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}

/** NOTE-01: the detail shape without `body`, plus the first characters of it. */
export interface NoteListItem {
  id: string;
  subjectId: string;
  topicId: string | null;
  title: string;
  bodyPreview: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateNoteInput {
  subjectId: string;
  topicId?: string | null | undefined;
  title: string;
  body?: string | undefined;
}

export interface UpdateNoteInput {
  subjectId?: string | undefined;
  topicId?: string | null | undefined;
  title?: string | undefined;
  body?: string | undefined;
}

export interface NoteListQuery {
  subjectId?: string | undefined;
  topicId?: string | undefined;
  limit?: number | undefined;
  cursor?: string | undefined;
}

export interface NotePage {
  data: NoteListItem[];
  nextCursor: string | null;
  hasMore: boolean;
}

interface NoteRow {
  id: string;
  subject_id: string;
  topic_id: string | null;
  title: string;
  body: string;
  version: number;
  created_at: Date;
  updated_at: Date;
  cursor_key: string;
  subject_archived_at: Date | null;
}

interface NoteDetailRow {
  id: string;
  subject_id: string;
  topic_id: string | null;
  title: string;
  body: string;
  version: number;
  created_at: Date;
  updated_at: Date;
  subject_archived_at: Date | null;
}

const SELECT_NOTE = `
  SELECT t.id, t.subject_id, t.topic_id, t.title, t.body, t.version,
         t.created_at, t.updated_at, s.archived_at AS subject_archived_at
  FROM notes t
  JOIN subjects s ON s.id = t.subject_id AND s.user_id = t.user_id`;

/** NOTE-01 order: `updatedAt` descending, then `id` descending. */
const SELECT_LIST = `
  SELECT t.id, t.subject_id, t.topic_id, t.title, left(t.body, $2) AS body,
         t.version, t.created_at, t.updated_at, s.archived_at AS subject_archived_at,
         to_char(t.updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_key
  FROM notes t
  JOIN subjects s ON s.id = t.subject_id AND s.user_id = t.user_id`;

function present(row: NoteDetailRow): Note {
  return {
    id: row.id,
    subjectId: row.subject_id,
    topicId: row.topic_id,
    title: row.title,
    body: row.body,
    version: row.version,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

function presentListItem(row: NoteRow): NoteListItem {
  return {
    id: row.id,
    subjectId: row.subject_id,
    topicId: row.topic_id,
    title: row.title,
    bodyPreview: row.body.slice(0, config.notes.previewLength),
    version: row.version,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

function fieldsError(path: string, rule: string, extra: Record<string, unknown> = {}): AppError {
  return new AppError("validation_failed", { details: { fields: [{ path, rule, ...extra }] } });
}

/** Counts characters the way Postgres `char_length` does, not UTF-16 code units. */
function characterCount(text: string): number {
  let count = 0;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff && index + 1 < text.length) {
      const next = text.charCodeAt(index + 1);
      if (next >= 0xdc00 && next <= 0xdfff) index += 1;
    }
    count += 1;
  }
  return count;
}

function validateTitle(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length < 1 || trimmed.length > config.notes.titleMaxLength) {
    throw fieldsError("title", "length", { min: 1, max: config.notes.titleMaxLength });
  }
  return trimmed;
}

/** AC-FR-100-4: over the cap is `input_too_large` naming the limit and the actual count. */
function validateBody(value: string): string {
  const actual = characterCount(value);
  if (actual > config.notes.bodyMaxLength) {
    throw new AppError("input_too_large", {
      details: { limit: config.notes.bodyMaxLength, actual, unit: "characters" },
    });
  }
  return value;
}

/**
 * NOTE-02/04: the topic must be the caller's and belong to the resulting subject. An
 * unknown or foreign topic stays `not_found` (the API contract), a wrong-parent one names
 * the field, and an archived topic is a closed list (BR-029, mirrors Tasks).
 */
async function resolveTopic(
  database: Queryable,
  userId: string,
  subjectId: string,
  topicId: string | null | undefined,
): Promise<string | null> {
  if (topicId === null || topicId === undefined) return null;
  const topic = await topics.getTopic(database, userId, topicId);
  if (topic.subjectId !== subjectId) throw fieldsError("topicId", "member_of_subject");
  if (topic.archivedAt !== null) throw fieldsError("topicId", "topic_archived");
  return topic.id;
}

async function requireActiveSubject(
  database: Queryable,
  userId: string,
  subjectId: string,
): Promise<subjects.Subject> {
  const subject = await subjects.getSubject(database, userId, subjectId);
  if (subject.archivedAt !== null) {
    throw new AppError("subject_archived", { details: { subjectId: subject.id } });
  }
  return subject;
}

/** Loads a note with its subject's archive state; `undefined` means missing or foreign. */
async function loadNote(
  database: Queryable,
  userId: string,
  noteId: string,
): Promise<NoteDetailRow | undefined> {
  const rows = await database.query<NoteDetailRow>(
    `${SELECT_NOTE} WHERE t.id = $1 AND t.user_id = $2`,
    [noteId, userId],
  );
  return rows[0];
}

/** NOTE-03 (FR-100, FR-103): the raw markdown; a note of an archived subject is hidden. */
export async function getNote(database: Queryable, userId: string, noteId: string): Promise<Note> {
  const row = await loadNote(database, userId, noteId);
  if (row === undefined || row.subject_archived_at !== null) throw new AppError("not_found");
  return present(row);
}

/** NOTE-02 (FR-100): a new note; the subject is required and must be active. */
export async function createNote(
  database: Queryable,
  userId: string,
  input: CreateNoteInput,
): Promise<Note> {
  const subject = await requireActiveSubject(database, userId, input.subjectId);
  const topicId = await resolveTopic(database, userId, subject.id, input.topicId ?? null);
  const title = validateTitle(input.title);
  const body = validateBody(input.body ?? "");

  const id = uuidv7();
  await database.query(
    `INSERT INTO notes (id, user_id, subject_id, topic_id, title, body)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [id, userId, subject.id, topicId, title, body],
  );
  return getNote(database, userId, id);
}

/**
 * NOTE-01 (FR-100): filtered, cursor-paginated by (updatedAt, id). Notes of an archived
 * subject never appear, even when that subject is named in the filter (FR-104).
 */
export async function listNotes(
  database: Queryable,
  userId: string,
  query: NoteListQuery,
): Promise<NotePage> {
  const limit = query.limit ?? config.notes.pageSize;
  if (!Number.isInteger(limit) || limit < 1 || limit > config.notes.maxPageSize) {
    throw new AppError("invalid_page_size", { details: { limit: config.notes.pageSize } });
  }

  const conditions = ["t.user_id = $1", "s.archived_at IS NULL"];
  // $1 is the owner and $2 the preview length; filters start at $3.
  const values: unknown[] = [userId, config.notes.previewLength];

  if (query.subjectId !== undefined) {
    await subjects.getSubject(database, userId, query.subjectId);
    conditions.push(`t.subject_id = $${values.length + 1}`);
    values.push(query.subjectId);
  }
  if (query.topicId !== undefined) {
    const topic = await topics.getTopic(database, userId, query.topicId);
    if (query.subjectId !== undefined && topic.subjectId !== query.subjectId) {
      throw fieldsError("topicId", "member_of_subject");
    }
    conditions.push(`t.topic_id = $${values.length + 1}`);
    values.push(query.topicId);
  }
  if (query.cursor !== undefined) {
    const decoded = decodeCursor(query.cursor);
    const time = `$${values.length + 1}`;
    const id = `$${values.length + 2}`;
    conditions.push(`(t.updated_at, t.id) < (${time}::timestamptz, ${id}::uuid)`);
    values.push(decoded.updatedAt, decoded.id);
  }

  const rows = await database.query<NoteRow>(
    `${SELECT_LIST} WHERE ${conditions.join(" AND ")}
     ORDER BY t.updated_at DESC, t.id DESC
     LIMIT $${values.length + 1}`,
    [...values, limit + 1],
  );
  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;
  const last = pageRows[pageRows.length - 1];
  return {
    data: pageRows.map(presentListItem),
    nextCursor: hasMore && last !== undefined ? encodeCursor(last.cursor_key, last.id) : null,
    hasMore,
  };
}

/**
 * NOTE-04 (FR-100, FR-102, FR-103): the version check answers with the current note so
 * the client can show both versions (EC-020). `topicId: null` clears the topic.
 */
export async function editNote(
  database: Queryable,
  userId: string,
  noteId: string,
  expectedVersion: number | null,
  input: UpdateNoteInput,
): Promise<Note> {
  if (expectedVersion === null) throw new AppError("version_required");
  if (
    input.subjectId === undefined &&
    input.topicId === undefined &&
    input.title === undefined &&
    input.body === undefined
  ) {
    throw fieldsError("body", "at_least_one_field");
  }

  const current = await loadNote(database, userId, noteId);
  if (current === undefined) throw new AppError("not_found");
  if (current.subject_archived_at !== null) {
    throw new AppError("subject_archived", { details: { subjectId: current.subject_id } });
  }
  if (current.version !== expectedVersion) {
    throw new AppError("stale_version", { details: { current: present(current) } });
  }

  const subject =
    input.subjectId === undefined || input.subjectId === current.subject_id
      ? null
      : await requireActiveSubject(database, userId, input.subjectId);
  const subjectId = subject?.id ?? current.subject_id;
  const topicId =
    input.topicId !== undefined || subject !== null
      ? await resolveTopic(database, userId, subjectId, input.topicId === undefined ? current.topic_id : input.topicId)
      : current.topic_id;
  const title = input.title === undefined ? current.title : validateTitle(input.title);
  const body = input.body === undefined ? current.body : validateBody(input.body);

  const updated = await database.query<{ id: string }>(
    `UPDATE notes
     SET subject_id = $3, topic_id = $4, title = $5, body = $6,
         version = version + 1, updated_at = now()
     WHERE user_id = $1 AND id = $2 AND version = $7
     RETURNING id`,
    [userId, noteId, subjectId, topicId, title, body, expectedVersion],
  );
  if (updated.length === 0) {
    const latest = await loadNote(database, userId, noteId);
    if (latest === undefined) throw new AppError("not_found");
    throw new AppError("stale_version", { details: { current: present(latest) } });
  }
  return getNote(database, userId, noteId);
}

/** NOTE-05 (FR-101, ADR-007): sanitized HTML for display; the source is not touched. */
export async function renderNote(
  database: Queryable,
  userId: string,
  noteId: string,
  allowImages: boolean,
): Promise<RenderResult> {
  const note = await getNote(database, userId, noteId);
  return renderNoteMarkdown(note.body, allowImages);
}

/** NOTE-06 (FR-104): a note on an archived subject cannot be deleted (EC-007). */
export async function deleteNote(
  database: Queryable,
  userId: string,
  noteId: string,
  expectedVersion: number | null,
): Promise<void> {
  if (expectedVersion === null) throw new AppError("version_required");
  const current = await loadNote(database, userId, noteId);
  if (current === undefined) throw new AppError("not_found");
  if (current.subject_archived_at !== null) {
    throw new AppError("subject_archived", { details: { subjectId: current.subject_id } });
  }
  if (current.version !== expectedVersion) {
    throw new AppError("stale_version", { details: { current: present(current) } });
  }
  const deleted = await database.query<{ id: string }>(
    "DELETE FROM notes WHERE user_id = $1 AND id = $2 AND version = $3 RETURNING id",
    [userId, noteId, expectedVersion],
  );
  if (deleted.length === 0) {
    const latest = await loadNote(database, userId, noteId);
    if (latest === undefined) throw new AppError("not_found");
    throw new AppError("stale_version", { details: { current: present(latest) } });
  }
}

/** Registered purge handler (NFR-031); runs before subjects and topics (NO ACTION keys). */
export async function purgeNotes(userId: string, database: Queryable): Promise<number> {
  const rows = await database.query<{ id: string }>(
    "DELETE FROM notes WHERE user_id = $1 RETURNING id",
    [userId],
  );
  return rows.length;
}

/** Registered export contributor (FR-130, FR-131). */
export async function exportNotes(userId: string, database: Queryable): Promise<unknown[]> {
  return database.query<Record<string, unknown>>(
    `SELECT t.id, t.subject_id, t.topic_id, t.title, t.body, t.version, t.created_at, t.updated_at
     FROM notes t WHERE t.user_id = $1 ORDER BY t.created_at, t.id`,
    [userId],
  );
}

const CURSOR_MARKER = Buffer.from("note").toString("base64url");
const CURSOR_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;

/**
 * `note|updatedAt|id`, base64url (API-CONVENTIONS 4). `updatedAt` is the microsecond
 * UTC text the server produced: a JS `Date` would truncate the microseconds and the
 * keyset would revisit or skip rows that share a millisecond.
 */
export function encodeCursor(updatedAt: string, id: string): string {
  return Buffer.from(`${CURSOR_MARKER}|${updatedAt}|${id}`).toString("base64url");
}

export function decodeCursor(cursor: string): { updatedAt: string; id: string } {
  let text: string;
  try {
    text = Buffer.from(cursor, "base64url").toString("utf8");
  } catch {
    throw new AppError("invalid_cursor");
  }
  const [marker, updatedAt, id] = text.split("|");
  if (
    marker !== CURSOR_MARKER ||
    updatedAt === undefined ||
    !CURSOR_TIME.test(updatedAt) ||
    id === undefined ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ||
    encodeCursor(updatedAt, id) !== cursor
  ) {
    throw new AppError("invalid_cursor");
  }
  return { updatedAt, id };
}