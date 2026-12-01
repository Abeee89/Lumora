/**
 * In-process API client for integration tests: the real route handlers, the real
 * container, the real database. Nothing is stubbed except the clock of a caller that
 * asks for one.
 *
 * Every call goes through the same adapter the browser hits, so status codes, the error
 * envelope, `Retry-After` and cookies are exercised as shipped.
 */
import { z } from "zod";
import { POST as revokeOthers } from "@/app/api/app/auth/sign-ins/revoke-others/route";

import { DELETE as deleteSignIn } from "@/app/api/app/auth/sign-ins/[signInId]/route";
import { GET as getSignIns } from "@/app/api/app/auth/sign-ins/route";
import { POST as signOut } from "@/app/api/app/auth/sign-out/route";
import { POST as signIn } from "@/app/api/app/auth/sign-in/route";
import { POST as signUp } from "@/app/api/app/auth/sign-up/route";
import { POST as completeReset } from "@/app/api/app/auth/password-reset/complete/route";
import { POST as requestReset } from "@/app/api/app/auth/password-reset/request/route";
import { GET as getProfile, PATCH as patchProfile } from "@/app/api/app/profile/route";
import { PATCH as patchOnboarding } from "@/app/api/app/profile/onboarding/route";
import { GET as getExports, POST as requestExport } from "@/app/api/app/exports/route";
import { GET as getExport } from "@/app/api/app/exports/[exportId]/route";
import { GET as downloadExport } from "@/app/api/app/exports/[exportId]/download/route";
import { POST as requestAccountDeletion } from "@/app/api/app/account/deletion/route";
import { POST as bulkTopics } from "@/app/api/app/subjects/[subjectId]/topics/bulk/route";
import { PUT as reorderTopics } from "@/app/api/app/subjects/[subjectId]/topics/order/route";
import { GET as getTopics, POST as createTopic } from "@/app/api/app/subjects/[subjectId]/topics/route";
import { POST as archiveSubject } from "@/app/api/app/subjects/[subjectId]/archive/route";
import { POST as restoreSubject } from "@/app/api/app/subjects/[subjectId]/restore/route";
import { GET as getSubject, PATCH as patchSubject } from "@/app/api/app/subjects/[subjectId]/route";
import { PUT as reorderSubjects } from "@/app/api/app/subjects/order/route";
import { GET as getSubjects, POST as createSubject } from "@/app/api/app/subjects/route";
import { POST as archiveTopic } from "@/app/api/app/topics/[topicId]/archive/route";
import { POST as restoreTopic } from "@/app/api/app/topics/[topicId]/restore/route";
import { GET as getTopic, PATCH as patchTopic } from "@/app/api/app/topics/[topicId]/route";
import { GET as getExams, POST as createExam } from "@/app/api/app/exams/route";
import { GET as getExam, PATCH as patchExam } from "@/app/api/app/exams/[examId]/route";
import { PUT as setExamTopics } from "@/app/api/app/exams/[examId]/topics/route";
import { PUT as setExamTopic } from "@/app/api/app/exams/[examId]/topics/[topicId]/route";
import { GET as getPlanEntries, POST as createPlanEntry } from "@/app/api/app/plan-entries/route";
import {
  DELETE as deletePlanEntry,
  GET as getPlanEntry,
  PATCH as patchPlanEntry,
} from "@/app/api/app/plan-entries/[entryId]/route";
import { POST as markPlanEntryMissed } from "@/app/api/app/plan-entries/[entryId]/missed/route";
import { GET as getSessions, POST as createSession } from "@/app/api/app/sessions/route";
import {
  DELETE as deleteSession,
  GET as getSession,
  PATCH as patchSession,
} from "@/app/api/app/sessions/[sessionId]/route";
import { GET as getTimer } from "@/app/api/app/timer/route";
import { POST as startTimer } from "@/app/api/app/timer/start/route";
import { POST as pauseTimer } from "@/app/api/app/timer/pause/route";
import { POST as resumeTimer } from "@/app/api/app/timer/resume/route";
import { POST as stopTimer } from "@/app/api/app/timer/stop/route";
import { POST as heartbeatTimer } from "@/app/api/app/timer/heartbeat/route";
import { GET as getTimerSettings, PATCH as patchTimerSettings } from "@/app/api/app/timer/settings/route";
import { GET as getGoals } from "@/app/api/app/goals/route";
import { PUT as putDailyGoal } from "@/app/api/app/goals/daily/route";
import { GET as getGoalProgress } from "@/app/api/app/goals/progress/route";
import {
  DELETE as deleteSubjectGoal,
  PUT as putSubjectGoal,
} from "@/app/api/app/goals/subjects/[subjectId]/route";
import { GET as getCalendarHeatmap } from "@/app/api/app/calendar/heatmap/route";
import { GET as getCalendarDay } from "@/app/api/app/calendar/days/[date]/route";
import { GET as getTodos, POST as createTodo } from "@/app/api/app/todos/route";
import {
  DELETE as deleteTodo,
  GET as getTodo,
  PATCH as patchTodo,
} from "@/app/api/app/todos/[todoId]/route";
import { PUT as setTodoCompletion } from "@/app/api/app/todos/[todoId]/completion/route";
import { GET as getNotes, POST as createNote } from "@/app/api/app/notes/route";
import {
  DELETE as deleteNote,
  GET as getNote,
  PATCH as patchNote,
} from "@/app/api/app/notes/[noteId]/route";
import { GET as renderNote } from "@/app/api/app/notes/[noteId]/render/route";
import { GET as getStatsDaily } from "@/app/api/app/stats/daily/route";
import { GET as getStatsWeekly } from "@/app/api/app/stats/weekly/route";
import { GET as getStatsMonthly } from "@/app/api/app/stats/monthly/route";
import { GET as getStatsBySubject } from "@/app/api/app/stats/by-subject/route";
import { GET as getStatsGoalHitRate } from "@/app/api/app/stats/goal-hit-rate/route";
import { GET as getStatsPlannedVsActual } from "@/app/api/app/stats/planned-vs-actual/route";
import type { Database } from "@/kernel/db";
import { container } from "@/server/container";

/** The process-wide container the route handlers resolve; env is set in `beforeAll`. */
export function database(): Database {
  return container().database;
}

export async function userIdOf(email: string): Promise<string> {
  const row = await database().one<{ id: string }>("SELECT id FROM users WHERE lower(email) = lower($1)", [email]);
  if (row === undefined) throw new Error(`no user for ${email}`);
  return row.id;
}

export interface ApiResponse {
  status: number;
  body: unknown;
  headers: Headers;
  cookies: Record<string, string>;
}

export interface CallOptions {
  method?: string;
  body?: unknown;
  cookie?: string;
  origin?: string | null;
  headers?: Record<string, string>;
  ip?: string;
}

export const appOrigin = "http://localhost:3000";

function parseCookies(response: Response): Record<string, string> {
  const jar: Record<string, string> = {};
  for (const raw of response.headers.getSetCookie()) {
    const pair = raw.split(";")[0] ?? "";
    const separator = pair.indexOf("=");
    if (separator <= 0) continue;
    jar[pair.slice(0, separator)] = pair.slice(separator + 1);
  }
  return jar;
}

/** The session cookie name is fixed per test process (SESSION_COOKIE_SECURE=false). */
export function sessionCookie(cookies: Record<string, string>): string {
  const entry = Object.entries(cookies).find(([name]) => name.endsWith("lumora_session"));
  if (entry === undefined) throw new Error(`no session cookie in ${JSON.stringify(cookies)}`);
  return `${entry[0]}=${entry[1]}`;
}

export async function call(path: string, options: CallOptions = {}): Promise<ApiResponse> {
  const method = options.method ?? "GET";
  const headers = new Headers(options.headers ?? {});
  if (options.body !== undefined) headers.set("content-type", "application/json");
  if (options.cookie !== undefined) headers.set("cookie", options.cookie);
  if (options.origin !== null) headers.set("origin", options.origin ?? appOrigin);
  headers.set("x-forwarded-for", options.ip ?? "203.0.113.10");

  const request = new Request(`${appOrigin}${path}`, {
    method,
    headers,
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  });

  const response = await dispatch(method, new URL(request.url).pathname, request);

  const text = await response.text();
  let body: unknown = null;
  if (text.length > 0) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }
  return { status: response.status, body, headers: response.headers, cookies: parseCookies(response) };
}

export interface BinaryResponse {
  status: number;
  bytes: Uint8Array;
  headers: Headers;
  /** The parsed error envelope for a non-2xx answer, otherwise null. */
  error: unknown;
}

/** PROF-08 streams bytes; this variant keeps them intact and parses an error as JSON. */
export async function callDownload(path: string, options: CallOptions = {}): Promise<BinaryResponse> {
  const headers = new Headers();
  if (options.cookie !== undefined) headers.set("cookie", options.cookie);
  headers.set("x-forwarded-for", options.ip ?? "203.0.113.10");
  const request = new Request(`${appOrigin}${path}`, { method: "GET", headers });
  const response = await dispatch("GET", new URL(request.url).pathname, request);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (response.ok) return { status: response.status, bytes, headers: response.headers, error: null };
  const text = new TextDecoder().decode(bytes);
  let error: unknown;
  try {
    error = JSON.parse(text);
  } catch {
    error = text;
  }
  return { status: response.status, bytes, headers: response.headers, error };
}

async function dispatch(method: string, path: string, request: Request): Promise<Response> {
  if (method === "POST" && path === "/api/app/auth/sign-up") return signUp(request);
  if (method === "POST" && path === "/api/app/auth/sign-in") return signIn(request);
  if (method === "POST" && path === "/api/app/auth/sign-out") return signOut(request);
  if (method === "POST" && path === "/api/app/auth/password-reset/request") return requestReset(request);
  if (method === "POST" && path === "/api/app/auth/password-reset/complete") return completeReset(request);
  if (method === "GET" && path === "/api/app/auth/sign-ins") return getSignIns(request);
  if (method === "POST" && path === "/api/app/auth/sign-ins/revoke-others") return revokeOthers(request);
  if (method === "PATCH" && path === "/api/app/profile") return patchProfile(request);
  if (method === "PATCH" && path === "/api/app/profile/onboarding") return patchOnboarding(request);
  if (method === "GET" && path === "/api/app/profile") return getProfile(request);
  if (method === "GET" && path === "/api/app/subjects") return getSubjects(request);
  if (method === "POST" && path === "/api/app/subjects") return createSubject(request);
  if (method === "PUT" && path === "/api/app/subjects/order") return reorderSubjects(request);

  const subjectPath = /^\/api\/app\/subjects\/([^/]+)$/.exec(path);
  if (subjectPath !== null) {
    const params = { params: Promise.resolve({ subjectId: subjectPath[1] ?? "" }) };
    if (method === "GET") return getSubject(request, params);
    if (method === "PATCH") return patchSubject(request, params);
  }

  const subjectActionPath = /^\/api\/app\/subjects\/([^/]+)\/(archive|restore)$/.exec(path);
  if (method === "POST" && subjectActionPath !== null) {
    const params = { params: Promise.resolve({ subjectId: subjectActionPath[1] ?? "" }) };
    return subjectActionPath[2] === "archive"
      ? archiveSubject(request, params)
      : restoreSubject(request, params);
  }

  const subjectTopicsPath = /^\/api\/app\/subjects\/([^/]+)\/topics$/.exec(path);
  if (subjectTopicsPath !== null) {
    const params = { params: Promise.resolve({ subjectId: subjectTopicsPath[1] ?? "" }) };
    if (method === "GET") return getTopics(request, params);
    if (method === "POST") return createTopic(request, params);
  }

  const topicsOrderPath = /^\/api\/app\/subjects\/([^/]+)\/topics\/order$/.exec(path);
  if (method === "PUT" && topicsOrderPath !== null) {
    return reorderTopics(request, { params: Promise.resolve({ subjectId: topicsOrderPath[1] ?? "" }) });
  }

  const topicsBulkPath = /^\/api\/app\/subjects\/([^/]+)\/topics\/bulk$/.exec(path);
  if (method === "POST" && topicsBulkPath !== null) {
    return bulkTopics(request, { params: Promise.resolve({ subjectId: topicsBulkPath[1] ?? "" }) });
  }

  const topicPath = /^\/api\/app\/topics\/([^/]+)$/.exec(path);
  if (topicPath !== null) {
    const params = { params: Promise.resolve({ topicId: topicPath[1] ?? "" }) };
    if (method === "GET") return getTopic(request, params);
    if (method === "PATCH") return patchTopic(request, params);
  }

  const topicActionPath = /^\/api\/app\/topics\/([^/]+)\/(archive|restore)$/.exec(path);
  if (method === "POST" && topicActionPath !== null) {
    const params = { params: Promise.resolve({ topicId: topicActionPath[1] ?? "" }) };
    return topicActionPath[2] === "archive"
      ? archiveTopic(request, params)
      : restoreTopic(request, params);
  }

  const examsPath = /^\/api\/app\/exams$/.exec(path);
  if (examsPath !== null) {
    if (method === "GET") return getExams(request);
    if (method === "POST") return createExam(request);
  }

  const examPath = /^\/api\/app\/exams\/([^/]+)$/.exec(path);
  if (examPath !== null) {
    const params = { params: Promise.resolve({ examId: examPath[1] ?? "" }) };
    if (method === "GET") return getExam(request, params);
    if (method === "PATCH") return patchExam(request, params);
  }

  const examTopicsPath = /^\/api\/app\/exams\/([^/]+)\/topics$/.exec(path);
  if (method === "PUT" && examTopicsPath !== null) {
    return setExamTopics(request, { params: Promise.resolve({ examId: examTopicsPath[1] ?? "" }) });
  }

  const examTopicPath = /^\/api\/app\/exams\/([^/]+)\/topics\/([^/]+)$/.exec(path);
  if (method === "PUT" && examTopicPath !== null) {
    return setExamTopic(request, {
      params: Promise.resolve({ examId: examTopicPath[1] ?? "", topicId: examTopicPath[2] ?? "" }),
    });
  }
  const planEntriesPath = /^\/api\/app\/plan-entries$/.exec(path);
  if (planEntriesPath !== null) {
    if (method === "GET") return getPlanEntries(request);
    if (method === "POST") return createPlanEntry(request);
  }

  const planEntryPath = /^\/api\/app\/plan-entries\/([^/]+)$/.exec(path);
  if (planEntryPath !== null) {
    const params = { params: Promise.resolve({ entryId: planEntryPath[1] ?? "" }) };
    if (method === "GET") return getPlanEntry(request, params);
    if (method === "PATCH") return patchPlanEntry(request, params);
    if (method === "DELETE") return deletePlanEntry(request, params);
  }

  const planMissedPath = /^\/api\/app\/plan-entries\/([^/]+)\/missed$/.exec(path);
  if (method === "POST" && planMissedPath !== null) {
    return markPlanEntryMissed(request, {
      params: Promise.resolve({ entryId: planMissedPath[1] ?? "" }),
    });
  }
  const sessionsPath = /^\/api\/app\/sessions$/.exec(path);
  if (sessionsPath !== null) {
    if (method === "GET") return getSessions(request);
    if (method === "POST") return createSession(request);
  }

  const sessionPath = /^\/api\/app\/sessions\/([^/]+)$/.exec(path);
  if (sessionPath !== null) {
    const params = { params: Promise.resolve({ sessionId: sessionPath[1] ?? "" }) };
    if (method === "GET") return getSession(request, params);
    if (method === "PATCH") return patchSession(request, params);
    if (method === "DELETE") return deleteSession(request, params);
  }

  const timerPath = /^\/api\/app\/timer$/.exec(path);
  if (method === "GET" && timerPath !== null) return getTimer(request);

  const timerActionPath = /^\/api\/app\/timer\/(start|pause|resume|stop|heartbeat)$/.exec(path);
  if (method === "POST" && timerActionPath !== null) {
    const action = timerActionPath[1] ?? "";
    if (action === "start") return startTimer(request);
    if (action === "pause") return pauseTimer(request);
    if (action === "resume") return resumeTimer(request);
    if (action === "stop") return stopTimer(request);
    return heartbeatTimer(request);
  }

  const timerSettingsPath = /^\/api\/app\/timer\/settings$/.exec(path);
  if (timerSettingsPath !== null) {
    if (method === "GET") return getTimerSettings(request);
    if (method === "PATCH") return patchTimerSettings(request);
  }

  const goalsPath = /^\/api\/app\/goals$/.exec(path);
  if (method === "GET" && goalsPath !== null) return getGoals(request);

  const dailyGoalPath = /^\/api\/app\/goals\/daily$/.exec(path);
  if (method === "PUT" && dailyGoalPath !== null) return putDailyGoal(request);

  const goalProgressPath = /^\/api\/app\/goals\/progress$/.exec(path);
  if (method === "GET" && goalProgressPath !== null) return getGoalProgress(request);

  const subjectGoalPath = /^\/api\/app\/goals\/subjects\/([^/]+)$/.exec(path);
  if (subjectGoalPath !== null) {
    const params = { params: Promise.resolve({ subjectId: subjectGoalPath[1] ?? "" }) };
    if (method === "PUT") return putSubjectGoal(request, params);
    if (method === "DELETE") return deleteSubjectGoal(request, params);
  }

  const calendarHeatmapPath = /^\/api\/app\/calendar\/heatmap$/.exec(path);
  if (method === "GET" && calendarHeatmapPath !== null) return getCalendarHeatmap(request);
  const calendarDayPath = /^\/api\/app\/calendar\/days\/([^/]+)$/.exec(path);
  if (method === "GET" && calendarDayPath !== null) {
    return getCalendarDay(request, { params: Promise.resolve({ date: calendarDayPath[1] ?? "" }) });
  }


  const todosPath = /^\/api\/app\/todos$/.exec(path);
  if (todosPath !== null) {
    if (method === "GET") return getTodos(request);
    if (method === "POST") return createTodo(request);
  }

  const todoPath = /^\/api\/app\/todos\/([^/]+)$/.exec(path);
  if (todoPath !== null) {
    const params = { params: Promise.resolve({ todoId: todoPath[1] ?? "" }) };
    if (method === "GET") return getTodo(request, params);
    if (method === "PATCH") return patchTodo(request, params);
    if (method === "DELETE") return deleteTodo(request, params);
  }

  const todoCompletionPath = /^\/api\/app\/todos\/([^/]+)\/completion$/.exec(path);
  if (method === "PUT" && todoCompletionPath !== null) {
    return setTodoCompletion(request, {
      params: Promise.resolve({ todoId: todoCompletionPath[1] ?? "" }),
    });
  }

  const noteRenderPath = /^\/api\/app\/notes\/([^/]+)\/render$/.exec(path);
  if (method === "GET" && noteRenderPath !== null) {
    return renderNote(request, { params: Promise.resolve({ noteId: noteRenderPath[1] ?? "" }) });
  }

  const notesPath = /^\/api\/app\/notes$/.exec(path);
  if (notesPath !== null) {
    if (method === "GET") return getNotes(request);
    if (method === "POST") return createNote(request);
  }

  const notePath = /^\/api\/app\/notes\/([^/]+)$/.exec(path);
  if (notePath !== null) {
    const params = { params: Promise.resolve({ noteId: notePath[1] ?? "" }) };
    if (method === "GET") return getNote(request, params);
    if (method === "PATCH") return patchNote(request, params);
    if (method === "DELETE") return deleteNote(request, params);
  }

  const statsPath = /^\/api\/app\/stats\/(daily|weekly|monthly|by-subject|goal-hit-rate|planned-vs-actual)$/.exec(path);
  if (method === "GET" && statsPath !== null) {
    const action = statsPath[1] ?? "";
    if (action === "daily") return getStatsDaily(request);
    if (action === "weekly") return getStatsWeekly(request);
    if (action === "monthly") return getStatsMonthly(request);
    if (action === "by-subject") return getStatsBySubject(request);
    if (action === "goal-hit-rate") return getStatsGoalHitRate(request);
    return getStatsPlannedVsActual(request);
  }

  const signInPath = /^\/api\/app\/auth\/sign-ins\/([^/]+)$/.exec(path);
  if (method === "DELETE" && signInPath !== null) {
    return deleteSignIn(request, { params: Promise.resolve({ signInId: signInPath[1] ?? "" }) });
  }

  const exportsPath = /^\/api\/app\/exports$/.exec(path);
  if (exportsPath !== null) {
    if (method === "GET") return getExports(request);
    if (method === "POST") return requestExport(request);
  }

  const exportDownloadPath = /^\/api\/app\/exports\/([^/]+)\/download$/.exec(path);
  if (method === "GET" && exportDownloadPath !== null) {
    return downloadExport(request, {
      params: Promise.resolve({ exportId: exportDownloadPath[1] ?? "" }),
    });
  }

  const exportPath = /^\/api\/app\/exports\/([^/]+)$/.exec(path);
  if (method === "GET" && exportPath !== null) {
    return getExport(request, { params: Promise.resolve({ exportId: exportPath[1] ?? "" }) });
  }

  if (method === "POST" && path === "/api/app/account/deletion") {
    return requestAccountDeletion(request);
  }

  throw new Error(`unrouted ${method} ${path}`);
}

/**
 * The wire shapes this suite reads. They are parsed, never cast: a response that drifts
 * from the documented envelope fails the test that touched it, with the field named.
 */
export const profileViewSchema = z
  .object({
    email: z.string(),
    displayName: z.string(),
    timezone: z.string(),
    rolloverHour: z.number(),
    theme: z.enum(["light", "dark", "system"]),
    primaryGoal: z.enum(["exam_prep", "coursework", "self_learning"]).nullable(),
    onboarding: z.object({
      completedAt: z.string().nullable(),
      dismissedAt: z.string().nullable(),
      steps: z.record(z.string(), z.string()),
    }),
    hasPassword: z.boolean(),
    googleLinked: z.boolean(),
    version: z.number(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .loose();

/** PROF-03 answers the onboarding state itself, not the whole profile view. */
export const onboardingStateSchema = z
  .object({
    completedAt: z.string().nullable(),
    dismissedAt: z.string().nullable(),
    steps: z.record(z.string(), z.string()),
  })
  .strict();

export const signInListSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      current: z.boolean(),
      device: z.string(),
      lastActiveAt: z.string(),
      createdAt: z.string(),
    }),
  ),
});

export const errorEnvelopeSchema = z
  .object({
    code: z.string(),
    message: z.string(),
    requestId: z.string(),
    details: z.unknown().optional(),
  })
  .loose();

export type ProfileView = z.infer<typeof profileViewSchema>;
export type SignInList = z.infer<typeof signInListSchema>;

/** Parses a response body with the schema for that endpoint, naming the path on failure. */
export function parseBody<Schema extends z.ZodType>(
  schema: Schema,
  response: { body: unknown; status: number },
  path: string,
): z.infer<Schema> {
  const parsed = schema.safeParse(response.body);
  if (!parsed.success) {
    throw new Error(`${path} answered ${response.status} with an unexpected body: ${parsed.error.message}`);
  }
  return parsed.data;
}

export const subjectSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    color: z.string(),
    position: z.number(),
    archivedAt: z.string().nullable(),
    version: z.number(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .loose();

/** A-7 reads the two counts from the list response only (deviation recorded in M03). */
export const subjectListItemSchema = subjectSchema.extend({
  topicCount: z.number(),
  doneTopicCount: z.number(),
});

export const subjectListSchema = z.object({ data: z.array(subjectListItemSchema) });

/** SUBJ-05 and TOP-06 answer the reordered rows without the counts SUBJ-01 adds. */
export const subjectCollectionSchema = z.object({ data: z.array(subjectSchema) });

export const topicSchema = z
  .object({
    id: z.string(),
    subjectId: z.string(),
    name: z.string(),
    weight: z.number(),
    status: z.enum(["not_started", "in_progress", "done"]),
    position: z.number(),
    archivedAt: z.string().nullable(),
    version: z.number(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .loose();

export const topicListSchema = z.object({ data: z.array(topicSchema) });

const examCountdownSchema = z
  .object({ daysRemaining: z.number().int(), isToday: z.boolean() })
  .loose();

const examChecklistItemSchema = z
  .object({
    topicId: z.string(),
    name: z.string(),
    completed: z.boolean(),
    weight: z.number().int(),
  })
  .loose();

export const examSchema = z
  .object({
    id: z.string(),
    subjectId: z.string(),
    title: z.string(),
    examDate: z.string(),
    state: z.enum(["upcoming", "archived"]),
    countdown: examCountdownSchema.nullable(),
    checklist: z.array(examChecklistItemSchema),
    version: z.number(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .loose();

export const examListItemSchema = examSchema
  .omit({ checklist: true })
  .extend({ topicCount: z.number(), completedCount: z.number() });

export const examListSchema = z.object({
  data: z.array(examListItemSchema),
  page: z.object({ nextCursor: z.string().nullable(), hasMore: z.boolean() }),
});

export type ExamWire = z.infer<typeof examSchema>;
export type ExamListWire = z.infer<typeof examListSchema>;

/** API-SCHEMAS section 8. Strict: a field the spec does not list fails the test. */
export const planEntrySchema = z
  .object({
    id: z.string(),
    subjectId: z.string(),
    topicId: z.string().nullable(),
    startsAt: z.string(),
    durationMin: z.number(),
    timezone: z.string(),
    localDate: z.string(),
    status: z.enum(["upcoming", "done", "missed"]),
    missedAt: z.string().nullable(),
    plannedMin: z.number(),
    actualSeconds: z.number(),
    varianceSeconds: z.number(),
    version: z.number(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();

export const planWarningSchema = z.union([
  z
    .object({
      code: z.literal("overlap"),
      planEntryId: z.string(),
      subjectId: z.string(),
      startsAt: z.string(),
      durationMin: z.number(),
    })
    .strict(),
  z.object({ code: z.literal("exam_date"), examId: z.string(), examDate: z.string() }).strict(),
]);

export const dayAllocationSchema = z
  .object({
    localDate: z.string(),
    seconds: z.number().int().min(1).max(86400),
    isManual: z.boolean(),
  })
  .strict();

/** API-SCHEMAS section 9. Strict: a field the spec does not list fails the test. */
export const sessionSchema = z
  .object({
    id: z.string(),
    subjectId: z.string(),
    topicId: z.string().nullable(),
    planEntryId: z.string().nullable(),
    source: z.enum(["timer", "manual"]),
    mode: z.enum(["stopwatch", "pomodoro"]).nullable(),
    startedAt: z.string(),
    endedAt: z.string(),
    durationSeconds: z.number().int().min(60).max(86400),
    pomodorosCompleted: z.number().int().min(0),
    autoClosed: z.boolean(),
    timezone: z.string(),
    localDate: z.string(),
    dayAllocations: z.array(dayAllocationSchema),
    serverTime: z.string().optional(),
    version: z.number(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();

export const sessionListSchema = z.object({
  data: z.array(sessionSchema),
  page: z.object({ nextCursor: z.string().nullable(), hasMore: z.boolean() }),
});

export type SessionWire = z.infer<typeof sessionSchema>;
export type SessionListWire = z.infer<typeof sessionListSchema>;

/**
 * API-SCHEMAS section 10. Strict: a field the spec does not list fails the test.
 * `segments.focusSeconds` is the measured study time (BR-012) and is what FR-021 and
 * AC-FR-052-2 read for an elapsed value the documented pair cannot express when paused;
 * the addition is recorded in M07-EVIDENCE.
 */
export const timerSegmentsSummarySchema = z
  .object({
    count: z.number().int().min(0),
    openSegmentStartedAt: z.string().nullable(),
    focusSeconds: z.number().int().min(0),
  })
  .strict();

export const timerStateSchema = z
  .object({
    id: z.string(),
    state: z.enum(["running", "paused"]),
    mode: z.enum(["stopwatch", "pomodoro"]),
    subjectId: z.string(),
    topicId: z.string().nullable(),
    planEntryId: z.string().nullable(),
    phase: z.enum(["focus", "break", "long_break"]).nullable(),
    phaseEndsAt: z.string().nullable(),
    cycleIndex: z.number().int().min(1),
    pomodorosCompleted: z.number().int().min(0),
    focusMin: z.number().int(),
    breakMin: z.number().int(),
    longBreakMin: z.number().int(),
    cyclesBeforeLongBreak: z.number().int(),
    startedAt: z.string(),
    segments: timerSegmentsSummarySchema,
    lastHeartbeatAt: z.string(),
    serverTime: z.string(),
    version: z.number().int().min(1),
  })
  .strict();

/** TIM-01 wraps the state with the clock the client computes elapsed time from. */
export const timerStateResponseSchema = z
  .object({ timer: timerStateSchema.nullable(), serverTime: z.string() })
  .strict();

export const stopTimerResultSchema = z
  .object({
    outcome: z.enum(["saved", "time_only", "discarded"]),
    session: sessionSchema.optional(),
    message: z.string(),
  })
  .strict();

export const timerSettingsSchema = z
  .object({
    focusMin: z.number().int(),
    breakMin: z.number().int(),
    longBreakMin: z.number().int(),
    cyclesBeforeLongBreak: z.number().int(),
    audioLoop: z.enum(["none", "rain", "white_noise", "cafe"]),
    audioVolume: z.number().int(),
    version: z.number().int().min(0),
    updatedAt: z.string().nullable(),
  })
  .strict();

export type TimerWire = z.infer<typeof timerStateSchema>;
export type StopTimerWire = z.infer<typeof stopTimerResultSchema>;
export type TimerSettingsWire = z.infer<typeof timerSettingsSchema>;

/**
 * API-SCHEMAS section 14. Strict: a field the spec does not list fails the test.
 * `SubjectGoal.subjectArchived` is the flag GOAL-01 promises for an archived subject's
 * suspended goal (API-ENDPOINTS GOAL-01, AC-FR-071-4); the schema table omits it.
 */
export const dailyGoalSchema = z
  .object({ targetMinutes: z.number().int().min(5).max(1440), effectiveFrom: z.string() })
  .strict();

export const subjectGoalSchema = z
  .object({
    subjectId: z.string(),
    targetMinutes: z.number().int().min(5).max(1440),
    subjectArchived: z.boolean(),
  })
  .strict();

export const goalSetSchema = z
  .object({ daily: dailyGoalSchema, subjects: z.array(subjectGoalSchema) })
  .strict();

export const subjectGoalProgressSchema = z
  .object({
    subjectId: z.string(),
    minutes: z.number().int().min(0),
    targetMinutes: z.number().int().min(5).max(1440),
    percent: z.number().int().min(0),
    goalMet: z.boolean(),
  })
  .strict();

export const goalProgressSchema = z
  .object({
    date: z.string(),
    minutes: z.number().int().min(0),
    targetMinutes: z.number().int().min(5).max(1440),
    percent: z.number().int().min(0),
    goalMet: z.boolean(),
    subjects: z.array(subjectGoalProgressSchema),
  })
  .strict();

export type GoalSetWire = z.infer<typeof goalSetSchema>;
export type GoalProgressWire = z.infer<typeof goalProgressSchema>;

/** Create and update answer the entry with the advisories the caller confirmed. */
export const planEntryWrittenSchema = planEntrySchema.extend({
  warnings: z.array(planWarningSchema),
});

export const planEntryListSchema = z.object({ data: z.array(planEntrySchema) });

export type PlanEntryWire = z.infer<typeof planEntrySchema>;
export type PlanWarningWire = z.infer<typeof planWarningSchema>;

/** API-SCHEMAS section 15. Strict: a field the spec does not list fails the test. */
export const calendarDaySchema = z
  .object({
    date: z.string(),
    minutes: z.number().int().min(0),
    bucket: z.enum(["0", "1_59", "60_119", "120_plus"]),
    isToday: z.boolean(),
  })
  .strict();

export const calendarMonthSchema = z
  .object({ month: z.string(), days: z.array(calendarDaySchema) })
  .strict();

export const calendarDaySessionSchema = sessionSchema.extend({
  daySeconds: z.number().int().min(0),
  subjectName: z.string(),
  subjectArchived: z.boolean(),
});

export const calendarPlanEntrySchema = z
  .object({
    id: z.string(),
    subjectId: z.string(),
    subjectName: z.string(),
    startsAt: z.string(),
    plannedMin: z.number().int().min(5).max(480),
    actualSeconds: z.number().int().min(0),
    status: z.enum(["upcoming", "done", "missed"]),
  })
  .strict();

export const calendarDayDetailSchema = z
  .object({
    date: z.string(),
    totalMinutes: z.number().int().min(0),
    sessions: z.array(calendarDaySessionSchema),
    planEntries: z.array(calendarPlanEntrySchema),
  })
  .strict();

export type CalendarMonthWire = z.infer<typeof calendarMonthSchema>;
export type CalendarDayDetailWire = z.infer<typeof calendarDayDetailSchema>;

/** API-SCHEMAS section 16. Strict: a field the spec does not list fails the test. */
const statsMinutes = z.number().int().min(0);

export const statsDailySchema = z
  .object({
    from: z.string(),
    to: z.string(),
    days: z.array(
      z
        .object({
          date: z.string(),
          minutes: statsMinutes,
          timerMinutes: statsMinutes,
          manualMinutes: statsMinutes,
        })
        .strict(),
    ),
    totalMinutes: statsMinutes,
  })
  .strict();

export const statsWeeklySchema = z
  .object({
    from: z.string(),
    to: z.string(),
    weeks: z.array(
      z.object({ weekStart: z.string(), minutes: statsMinutes, partial: z.boolean() }).strict(),
    ),
    totalMinutes: statsMinutes,
  })
  .strict();

export const statsMonthlySchema = z
  .object({
    from: z.string(),
    to: z.string(),
    months: z.array(
      z.object({ month: z.string(), minutes: statsMinutes, current: z.boolean() }).strict(),
    ),
    totalMinutes: statsMinutes,
  })
  .strict();

export const statsBySubjectSchema = z
  .object({
    from: z.string(),
    to: z.string(),
    subjects: z.array(
      z
        .object({
          subjectId: z.string(),
          name: z.string(),
          archived: z.boolean(),
          minutes: statsMinutes,
          percent: z.number().int().min(0).max(100),
        })
        .strict(),
    ),
    totalMinutes: statsMinutes,
  })
  .strict();

export const statsGoalHitRateSchema = z.union([
  z
    .object({
      from: z.string(),
      to: z.string(),
      daysMet: statsMinutes,
      daysTotal: statsMinutes,
      percent: z.number().int().min(0).max(100),
    })
    .strict(),
  z.object({ from: z.string(), to: z.string(), noData: z.literal(true) }).strict(),
]);

const statsVarianceSchema = z.object({ plannedMin: statsMinutes, actualMin: statsMinutes, varianceMin: z.number().int() });

export const statsPlannedVsActualSchema = z
  .object({
    from: z.string(),
    to: z.string(),
    byDay: z.array(statsVarianceSchema.extend({ date: z.string() }).strict()),
    bySubject: z.array(statsVarianceSchema.extend({ subjectId: z.string() }).strict()),
    byEntry: z.array(statsVarianceSchema.extend({ planEntryId: z.string() }).strict()),
    hasPlan: z.boolean(),
  })
  .strict();

export type StatsDailyWire = z.infer<typeof statsDailySchema>;
export type StatsWeeklyWire = z.infer<typeof statsWeeklySchema>;
export type StatsMonthlyWire = z.infer<typeof statsMonthlySchema>;
export type StatsBySubjectWire = z.infer<typeof statsBySubjectSchema>;
export type StatsGoalHitRateWire = z.infer<typeof statsGoalHitRateSchema>;
export type StatsPlannedVsActualWire = z.infer<typeof statsPlannedVsActualSchema>;

/** API-SCHEMAS section 11. Strict: a field the spec does not list fails the test. */
export const todoSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    subjectId: z.string().nullable(),
    topicId: z.string().nullable(),
    dueDate: z.string().nullable(),
    priority: z.enum(["high", "medium", "low"]),
    done: z.boolean(),
    completedAt: z.string().nullable(),
    overdue: z.boolean(),
    version: z.number().int().min(1),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();

export const todoListSchema = z.object({
  data: z.array(todoSchema),
  page: z.object({ nextCursor: z.string().nullable(), hasMore: z.boolean() }),
});

export type TodoWire = z.infer<typeof todoSchema>;
export type TodoListWire = z.infer<typeof todoListSchema>;

/** API-SCHEMAS section 12. Strict: a field the spec does not list fails the test. */
export const noteSchema = z
  .object({
    id: z.string(),
    subjectId: z.string(),
    topicId: z.string().nullable(),
    title: z.string(),
    body: z.string(),
    version: z.number().int().min(1),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();

export const noteListItemSchema = noteSchema
  .omit({ body: true })
  .extend({ bodyPreview: z.string() })
  .strict();

export const noteListSchema = z.object({
  data: z.array(noteListItemSchema),
  page: z.object({ nextCursor: z.string().nullable(), hasMore: z.boolean() }),
});

export const renderedNoteSchema = z.object({ html: z.string() }).strict();

export type NoteWire = z.infer<typeof noteSchema>;
export type NoteListItemWire = z.infer<typeof noteListItemSchema>;
export type NoteListWire = z.infer<typeof noteListSchema>;

export const bulkPreviewSchema = z.object({
  valid: z.array(z.string()),
  duplicates: z.array(z.string()),
  tooLong: z.array(z.string()),
});

export type SubjectWire = z.infer<typeof subjectSchema>;
export type TopicWire = z.infer<typeof topicSchema>;

export interface TestUser {
  email: string;
  password: string;
  userId: string;
  cookie: string;
  version: number;
}

let sequence = 0;

export function uniqueEmail(prefix: string): string {
  sequence += 1;
  return `${prefix}-${process.pid}-${sequence}@example.com`;
}

/**
 * Per-IP limits are 5 sign-ups, 5 resets and 10 sign-ins per minute (config.rateLimit).
 * Tests that are not about the limit itself get their own address so the fixed window
 * never turns an unrelated assertion into a 429. The third octet encodes the PID: without
 * it a second run inside the same minute would reuse the counters of the first.
 */
export function uniqueIp(): string {
  sequence += 1;
  return `198.18.${(process.pid % 200) + 20}.${(sequence % 200) + 1}`;
}

/** Signs a user up through AUTH-01 and returns the session the browser would hold. */
export async function signUpUser(
  options: { email?: string; password?: string; timezone?: string; ip?: string } = {},
): Promise<TestUser> {
  const email = options.email ?? uniqueEmail("owner");
  const password = options.password ?? "correct horse battery";
  const response = await call("/api/app/auth/sign-up", {
    method: "POST",
    body: { email, password, ageConfirmed: true, timezone: options.timezone ?? "UTC" },
    ip: options.ip ?? uniqueIp(),
  });
  if (response.status !== 201) {
    throw new Error(`sign-up failed: ${response.status} ${JSON.stringify(response.body)}`);
  }
  const view = parseBody(profileViewSchema, response, "/api/app/auth/sign-up");
  return {
    email,
    password,
    userId: await userIdOf(email),
    cookie: sessionCookie(response.cookies),
    version: view.version,
  };
}

export async function signInUser(user: TestUser): Promise<string> {
  const response = await call("/api/app/auth/sign-in", {
    method: "POST",
    body: { email: user.email, password: user.password },
    ip: uniqueIp(),
  });
  if (response.status !== 200) {
    throw new Error(`sign-in failed: ${response.status} ${JSON.stringify(response.body)}`);
  }
  return sessionCookie(response.cookies);
}
