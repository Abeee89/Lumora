/**
 * Request glue between a route handler and the modules: cookie parsing, the caller's
 * identity, the per-user rate limits and the audit context. Route handlers stay adapters
 * (MODULE-BOUNDARIES section 5); no module sees a `Request`.
 */
import { z } from "zod";

import { config } from "../kernel/config";
import type { Database } from "../kernel/db";
import { AppError } from "../kernel/errors";
import { clientIp, cookieHeader } from "../kernel/http";
import { isRealLocalDate } from "../kernel/time";
import {
  resolveRange,
  type StatsContext,
  type StatsRange,
} from "../modules/analytics/public";
import * as auth from "../modules/auth/public";
import { getUserClockContext } from "../modules/profile/public";
import { container, sessionCookieName, type Container } from "./container";

export const signUpSchema = z
  .object({
    email: z.string().trim().min(3).max(config.auth.emailMaxLength).email(),
    password: z.string().min(1),
    ageConfirmed: z.boolean(),
    timezone: z.string().min(1),
  })
  .strict();

export const signInSchema = z
  .object({
    email: z.string().trim().min(1).max(config.auth.emailMaxLength),
    password: z.string().min(1),
  })
  .strict();

export const passwordResetRequestSchema = z
  .object({ email: z.string().trim().min(1).max(config.auth.emailMaxLength) })
  .strict();

export const passwordResetCompleteSchema = z
  .object({ token: z.string().min(1), newPassword: z.string().min(1) })
  .strict();

export const updateProfileSchema = z
  .object({
    displayName: z.string().optional(),
    timezone: z.string().optional(),
    rolloverHour: z.number().int().optional(),
    theme: z.enum(["light", "dark", "system"]).optional(),
    primaryGoal: z.enum(["exam_prep", "coursework", "self_learning"]).nullable().optional(),
  })
  .strict();

export const updateOnboardingSchema = z
  .object({
    action: z.enum(["complete_step", "complete", "dismiss", "reopen"]),
    step: z.enum(["primary_goal", "first_subject", "daily_goal_timezone", "first_session"]).optional(),
  })
  .strict();

/**
 * M03 request bodies. Only types are asserted here: lengths, ranges and enum membership
 * belong to the module that owns the column, so every rejection carries the same
 * `details.fields` shape whether it happens here or there.
 */
export const createSubjectSchema = z.object({ name: z.string(), color: z.string() }).strict();

export const updateSubjectSchema = z
  .object({ name: z.string().optional(), color: z.string().optional() })
  .strict();

export const subjectOrderSchema = z.object({ subjectIds: z.array(z.string()).max(1000) }).strict();

const topicStatusSchema = z.enum(["not_started", "in_progress", "done"]);

export const createTopicSchema = z
  .object({ name: z.string(), weight: z.number().optional(), status: topicStatusSchema.optional() })
  .strict();

export const updateTopicSchema = z
  .object({
    name: z.string().optional(),
    weight: z.number().optional(),
    status: topicStatusSchema.optional(),
  })
  .strict();

export const topicOrderSchema = z.object({ topicIds: z.array(z.string()).max(2000) }).strict();

export const bulkTopicsSchema = z
  .object({ lines: z.array(z.string()).max(5000), dryRun: z.boolean().optional() })
  .strict();

/**
 * M04 request bodies. EXAM-01..EXAM-06: the module owns bounds and enum membership,
 * the adapter only asserts the shape.
 */
export const createExamSchema = z
  .object({ subjectId: z.string(), title: z.string(), examDate: z.string() })
  .strict();

export const updateExamSchema = z
  .object({
    subjectId: z.string().optional(),
    title: z.string().optional(),
    examDate: z.string().optional(),
  })
  .strict();

export const examListQuery = z
  .object({
    state: z.enum(["upcoming", "archived"]).default("upcoming"),
    limit: z.coerce.number().int().optional(),
    cursor: z.string().optional(),
  })
  .strict()
  .superRefine((query, ctx) => {
    // EXAM-01: the archived list is the only paginated surface, so a page size or
    // cursor on the upcoming list is a programming error, not a silent ignore.
    if (query.state === "upcoming" && (query.limit !== undefined || query.cursor !== undefined)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "limit and cursor apply to archived exams only" });
    }
  });

export const setExamTopicsSchema = z.object({ topicIds: z.array(z.string()) }).strict();

/** EXAM-06: `completed` is required; a missing boolean is a 400, not a toggle. */
export const setExamTopicSchema = z.object({ completed: z.boolean() }).strict();

/**
 * M05 request bodies. PLAN-01..PLAN-06: the module owns the duration bounds, the date
 * range and the future/past rules; the adapter asserts the shape and the warning codes
 * (API-SCHEMAS section 8: an unknown code is a 400, never a silent ignore).
 */
const confirmedWarnings = z.array(z.enum(["overlap", "exam_date"])).optional();

export const createPlanEntrySchema = z
  .object({
    subjectId: z.string(),
    topicId: z.string().nullable().optional(),
    startsAt: z.string(),
    durationMin: z.number().int(),
    confirmedWarnings,
  })
  .strict();

export const updatePlanEntrySchema = z
  .object({
    subjectId: z.string().optional(),
    topicId: z.string().nullable().optional(),
    startsAt: z.string().optional(),
    durationMin: z.number().int().optional(),
    confirmedWarnings,
  })
  .strict();

export const planEntryListQuery = z
  .object({
    from: z.string(),
    to: z.string(),
    subjectId: z.string().optional(),
    status: z.enum(["upcoming", "done", "missed"]).optional(),
  })
  .strict();

/**
 * M06 request bodies. SESS-01..SESS-05: the module owns the duration bounds, the day
 * range and the future/past rules; the adapter asserts the shape (API-SCHEMAS section 9).
 */
export const createSessionSchema = z
  .object({
    subjectId: z.string(),
    topicId: z.string().nullable().optional(),
    planEntryId: z.string().nullable().optional(),
    startedAt: z.string(),
    endedAt: z.string(),
  })
  .strict();

export const updateSessionSchema = z
  .object({
    subjectId: z.string().optional(),
    topicId: z.string().nullable().optional(),
    planEntryId: z.string().nullable().optional(),
    startedAt: z.string().optional(),
    endedAt: z.string().optional(),
  })
  .strict();

export const sessionListQuery = z
  .object({
    from: z.string().optional(),
    to: z.string().optional(),
    subjectId: z.string().optional(),
    topicId: z.string().optional(),
    source: z.enum(["timer", "manual"]).optional(),
    limit: z.coerce.number().int().optional(),
    cursor: z.string().optional(),
  })
  .strict();

/**
 * M07 request bodies. TIM-02 and TIM-08: the module owns the duration ranges and the
 * single-timer rule; the adapter asserts the shape (API-SCHEMAS section 10).
 */
export const startTimerSchema = z
  .object({
    mode: z.enum(["stopwatch", "pomodoro"]),
    subjectId: z.string(),
    topicId: z.string().nullable().optional(),
    planEntryId: z.string().nullable().optional(),
    replaceRunning: z.boolean().optional(),
  })
  .strict();

export const updateTimerSettingsSchema = z
  .object({
    focusMin: z.number().int().optional(),
    breakMin: z.number().int().optional(),
    longBreakMin: z.number().int().optional(),
    cyclesBeforeLongBreak: z.number().int().optional(),
    audioLoop: z.enum(["none", "rain", "white_noise", "cafe"]).optional(),
    audioVolume: z.number().int().optional(),
  })
  .strict();

/**
 * M08 request bodies and query. GOAL-02..GOAL-04: the module owns the 5..1440 minute range
 * (BR-013, EC-023) while the adapter asserts the shape (API-SCHEMAS section 14); a string
 * target is a 400 rather than a coercion, because a form sends a number.
 */
export const setDailyGoalSchema = z.object({ targetMinutes: z.number() }).strict();

export const setSubjectGoalSchema = z.object({ targetMinutes: z.number() }).strict();

/**
 * GOAL-05: `date` is a calendar date in the profile zone; a missing one means today. The
 * check is the real-calendar one, so `2026-13-01` is a 400 and never reaches Postgres.
 */
export const goalProgressQuery = z
  .object({ date: z.string().refine(isRealLocalDate, { message: "not a local date" }).optional() })
  .strict();

/**
 * CAL-01: `month` is required `YYYY-MM` in the profile zone; a malformed value is a 400.
 */
export const monthQuerySchema = z
  .object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "YYYY-MM") })
  .strict();

/**
 * M10 request bodies and query. TODO-02..TODO-06: the module owns the title bounds, the
 * enum membership and the topic-belongs-to-subject rule; the adapter asserts the shape
 * (API-SCHEMAS section 11). `dueDate` and `subjectId` are nullable on update so a null
 * clears them (AC-FR-091-2); `done` is not accepted on PATCH (use TODO-05).
 */
export const createTodoSchema = z
  .object({
    title: z.string(),
    subjectId: z.string().optional(),
    topicId: z.string().nullable().optional(),
    dueDate: z.string().nullable().optional(),
    priority: z.enum(["high", "medium", "low"]).optional(),
  })
  .strict();

export const updateTodoSchema = z
  .object({
    title: z.string().optional(),
    subjectId: z.string().nullable().optional(),
    topicId: z.string().nullable().optional(),
    dueDate: z.string().nullable().optional(),
    priority: z.enum(["high", "medium", "low"]).optional(),
  })
  .strict();

export const setTodoCompletionSchema = z.object({ done: z.boolean() }).strict();

/** TODO-01 query: PageQuery plus the FR-094 filters, all optional (API-SCHEMAS 11). */
export const todoListQuery = z
  .object({
    status: z.enum(["open", "done", "all"]).optional(),
    subjectId: z.string().optional(),
    priority: z.enum(["high", "medium", "low"]).optional(),
    due: z.enum(["overdue", "today", "within7", "none"]).optional(),
    limit: z.coerce.number().int().optional(),
    cursor: z.string().optional(),
  })
  .strict();

/**
 * M11 request bodies and query (NOTE-01..NOTE-06). The module owns the title and body
 * bounds and the topic-belongs-to-subject rule; the adapter asserts the shape
 * (API-SCHEMAS section 12). `subjectId` is required on create and `topicId` clears with
 * an explicit null on update.
 */
export const createNoteSchema = z
  .object({
    subjectId: z.string(),
    topicId: z.string().nullable().optional(),
    title: z.string(),
    body: z.string().optional(),
  })
  .strict();

export const updateNoteSchema = z
  .object({
    subjectId: z.string().optional(),
    topicId: z.string().nullable().optional(),
    title: z.string().optional(),
    body: z.string().optional(),
  })
  .strict();

/** NOTE-01 query: PageQuery plus the subject and topic filters (API-SCHEMAS 12). */
export const noteListQuery = z
  .object({
    subjectId: z.string().optional(),
    topicId: z.string().optional(),
    limit: z.coerce.number().int().optional(),
    cursor: z.string().optional(),
  })
  .strict();

/** NOTE-05 query: external images stay unrendered unless the caller asks (FR-101). */
export const renderNoteQuery = z
  .object({ allowImages: z.enum(["true", "false"]).optional() })
  .strict();

/**
 * STAT-01..06 query (`StatsRangeQuery`, API-SCHEMAS section 16): two optional local
 * dates. The module owns the defaults, the order and the 24-month span (FR-086); the
 * adapter asserts that each value names a real calendar day.
 */
export const statsRangeQuery = z
  .object({
    from: z.string().refine(isRealLocalDate, { message: "not a local date" }).optional(),
    to: z.string().refine(isRealLocalDate, { message: "not a local date" }).optional(),
  })
  .strict();

/** PROF-05 body: `CreateDataExportInput` (API-SCHEMAS section 3). */
export const createDataExportSchema = z
  .object({ format: z.enum(["csv", "json"]) })
  .strict();

/**
 * PROF-04 body: `DeleteAccountInput` (API-SCHEMAS section 3). Exactly one proof is
 * enforced in the module, which knows the account's providers; the adapter bounds the
 * strings and requires the typed confirmation.
 */
export const deleteAccountSchema = z
  .object({
    password: z.string().max(200).optional(),
    reauthToken: z.string().max(8192).optional(),
    confirmation: z.string(),
  })
  .strict();

export const sessionMaxAgeSeconds = config.auth.sessionLifetimeDays * 24 * 60 * 60;

export function defaultContainer(): Container {
  return container();
}

export function requestContext(request: Request, c: Container): auth.RequestContext {
  return {
    ip: clientIp(request, c.trustedProxyHops),
    userAgent: request.headers.get("user-agent"),
  };
}

export function sessionCookie(request: Request, c: Container): string | undefined {
  const header = request.headers.get("cookie");
  if (header === null) return undefined;
  const name = sessionCookieName(c.secureCookies);
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator === -1) continue;
    if (part.slice(0, separator).trim() === name) return part.slice(separator + 1).trim();
  }
  return undefined;
}

export function sessionCookieFor(c: Container, rawToken: string, maxAgeSeconds: number): string {
  return cookieHeader(sessionCookieName(c.secureCookies), rawToken, {
    secure: c.secureCookies,
    maxAgeSeconds,
  });
}

export function clearedSessionCookie(c: Container): string {
  return cookieHeader(sessionCookieName(c.secureCookies), "", {
    secure: c.secureCookies,
    maxAgeSeconds: 0,
    expires: new Date(0),
  });
}

export async function requireIdentity(request: Request, c: Container): Promise<auth.SessionIdentity> {
  return auth.currentIdentity(c.database, c.authDeps, sessionCookie(request, c));
}

/**
 * ADR-011, API-CONVENTIONS section 6: `If-Match: "<version>"`; a bare integer is accepted
 * too. `null` when the header is absent or unreadable, which the caller answers with
 * `version_required`.
 */
export function ifMatchVersion(request: Request): number | null {
  const header = request.headers.get("if-match");
  if (header === null) return null;
  const parsed = Number.parseInt(header.replace(/"/g, "").trim(), 10);
  return Number.isInteger(parsed) ? parsed : null;
}

/** API-CONVENTIONS section 7: 1..100 characters of `[A-Za-z0-9_-]`, scoped to the user. */
function readIdempotencyKey(request: Request): string | null {
  const header = request.headers.get("idempotency-key");
  if (header === null || header.trim() === "") return null;
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(header)) {
    throw new AppError("validation_failed", {
      details: { fields: [{ path: "Idempotency-Key", rule: "format" }] },
    });
  }
  return header;
}

/** Every creating `POST` on the internal API requires a key. */
export function requiredIdempotencyKey(request: Request): string {
  const key = readIdempotencyKey(request);
  if (key === null) throw new AppError("idempotency_key_required");
  return key;
}

/** `includeArchived` is a boolean query parameter; anything else is `validation_failed`. */
export function includeArchivedQuery(url: URL): boolean {
  const raw = url.searchParams.get("includeArchived");
  if (raw === null) return false;
  if (raw === "true") return true;
  if (raw === "false") return false;
  throw new AppError("validation_failed", {
    details: { fields: [{ path: "includeArchived", rule: "boolean" }] },
  });
}

/**
 * NFR-022. Reads fail open: a limiter outage must not take the whole app down, and the
 * endpoints that must never fail open (register, sign-in, password reset) call the limiter
 * directly instead of through this guard.
 */
export async function enforceUserRate(
  c: Container,
  identity: auth.SessionIdentity,
  kind: "read" | "write" | "heavy" | "timer" | "delete",
): Promise<void> {
  const limit = {
    read: config.rateLimit.readPerUserPerMinute,
    write: config.rateLimit.writePerUserPerMinute,
    heavy: config.rateLimit.heavyPerUserPerMinute,
    timer: config.rateLimit.timerPerUserPerMinute,
    delete: config.rateLimit.deletePerUserPerMinute,
  }[kind];
  try {
    const result = await c.authDeps.limiter.consume(
      `user:${identity.userId}:${kind}`,
      limit,
      config.rateLimit.windowSeconds,
    );
    if (!result.allowed) throw new AppError("rate_limited", { retryAfter: result.resetSeconds });
  } catch (error) {
    if (error instanceof AppError) throw error;
  }
}

/**
 * STAT-01..06 glue, shared by the six statistics routes: the query shape, the caller's
 * clock and the validated range (FR-086). The module still owns the range rules; this
 * only turns a `Request` into the arguments they need.
 */
export async function statsRequest(
  request: Request,
  c: Container,
  identity: auth.SessionIdentity,
): Promise<{
  database: Database;
  userId: string;
  context: StatsContext;
  range: StatsRange;
}> {
  const parsed = statsRangeQuery.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  if (!parsed.success) {
    throw new AppError("validation_failed", {
      details: {
        fields: parsed.error.issues.map((issue) => ({
          path: issue.path.join(".") || "query",
          rule: issue.code,
        })),
      },
    });
  }
  const clock = await getUserClockContext(c.database, identity.userId);
  const context: StatsContext = { now: new Date(), ...clock };
  return {
    database: c.database,
    userId: identity.userId,
    context,
    range: resolveRange(parsed.data, context),
  };
}