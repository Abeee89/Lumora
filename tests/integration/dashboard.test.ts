import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ZodType } from "zod";

import { config } from "@/kernel/config";
import {
  type ApiResponse,
  call,
  database,
  errorEnvelopeSchema,
  goalProgressSchema,
  onboardingStateSchema,
  parseBody,
  planEntryListSchema,
  planEntryWrittenSchema,
  profileViewSchema,
  sessionListSchema,
  signUpUser,
  statsBySubjectSchema,
  statsDailySchema,
  stopTimerResultSchema,
  subjectListSchema,
  subjectSchema,
  timerStateResponseSchema,
  timerStateSchema,
  todoListSchema,
  todoSchema,
  type TestUser,
  type TimerWire,
} from "./support/api";
import { startApiEnvironment, type ApiEnvironment } from "./support/environment";

const DAY_MS = 86_400_000;

/** The tests sign up in UTC, so the local day is the UTC day of the instant. */
const localDate = (offsetDays = 0): string =>
  new Date(Date.now() + offsetDays * DAY_MS).toISOString().slice(0, 10);

/**
 * MILESTONES M13 acceptance for the Dashboard reads and the onboarding wizard: AC-E2E-01
 * (register, wizard, a first session saved), FR-134-1, FR-135-1..3, FR-136-2/3, and the
 * four cards of A-2 (FR-020..FR-024). The dashboard composes module endpoints, so this
 * suite drives exactly the queries `src/app/dashboard/page.tsx` issues.
 */
describe("dashboard and onboarding", () => {
  let environment: ApiEnvironment;

  beforeAll(async () => {
    environment = await startApiEnvironment();
  }, 240_000);

  afterAll(async () => {
    await database().end();
    await environment?.stop();
  });

  const expectOk = <T,>(response: ApiResponse, schema: ZodType<T>, label: string): T => {
    expect(response.status, JSON.stringify(response.body)).toBeLessThan(300);
    return parseBody(schema, response, label);
  };

  async function createSubject(user: TestUser, name: string, color = "blue"): Promise<string> {
    const response = await call("/api/app/subjects", {
      method: "POST",
      cookie: user.cookie,
      headers: { "idempotency-key": crypto.randomUUID() },
      body: { name, color },
    });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return parseBody(subjectSchema, response, "POST /api/app/subjects").id;
  }

  async function profileOf(user: TestUser) {
    const response = await call("/api/app/profile", { cookie: user.cookie });
    return expectOk(response, profileViewSchema, "GET /api/app/profile");
  }

  async function wizard(user: TestUser, body: Record<string, unknown>) {
    const response = await call("/api/app/profile/onboarding", {
      method: "PATCH",
      cookie: user.cookie,
      body,
    });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return parseBody(onboardingStateSchema, response, "PATCH /api/app/profile/onboarding");
  }

  async function startStopwatch(user: TestUser, subjectId: string): Promise<TimerWire> {
    const response = await call("/api/app/timer/start", {
      method: "POST",
      cookie: user.cookie,
      headers: { "idempotency-key": crypto.randomUUID() },
      body: { mode: "stopwatch", subjectId, replaceRunning: false },
    });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return parseBody(timerStateSchema, response, "POST /api/app/timer/start");
  }

  /** The server owns every instant, so a test ages the run instead of waiting for it. */
  async function elapse(runId: string, seconds: number): Promise<void> {
    await database().query(
      `UPDATE timer_run_segments
          SET started_at = now() - ($2::double precision * interval '1 second')
        WHERE run_id = $1`,
      [runId, seconds],
    );
    await database().query(
      `UPDATE timer_runs
          SET started_at = now() - ($2::double precision * interval '1 second'),
              last_heartbeat_at = now()
        WHERE id = $1`,
      [runId, seconds],
    );
  }

  async function stopRun(user: TestUser, state: TimerWire) {
    const response = await call("/api/app/timer/stop", {
      method: "POST",
      cookie: user.cookie,
      headers: { "if-match": `"${state.version}"`, "idempotency-key": crypto.randomUUID() },
      body: {},
    });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return parseBody(stopTimerResultSchema, response, "POST /api/app/timer/stop");
  }

  /**
   * One studied run of `minutes`, which is what every card below reads back. The extra two
   * seconds are slack for the clock crossing: `elapse` writes the segment start from the
   * database's `now()`, while the stop reads the application's clock, so a sub-second step
   * between the two would otherwise turn a 60-second run into 59 and discard it.
   */
  async function study(user: TestUser, subjectId: string, minutes: number) {
    const run = await startStopwatch(user, subjectId);
    await elapse(run.id, minutes * 60 + 2);
    const stopped = await stopRun(user, run);
    expect(stopped.outcome, JSON.stringify(stopped)).toBe("saved");
    expect(stopped.session?.durationSeconds).toBeGreaterThanOrEqual(minutes * 60);
    return stopped;
  }

  async function goalProgress(user: TestUser, date?: string) {
    const query = date === undefined ? "" : `?date=${date}`;
    const response = await call(`/api/app/goals/progress${query}`, { cookie: user.cookie });
    return expectOk(response, goalProgressSchema, "GET /api/app/goals/progress");
  }

  it("walks AC-E2E-01: register, four wizard steps, first session saved", async () => {
    const user = await signUpUser({ timezone: "UTC" });

    // A fresh account is unfinished and undismissed, which is what sends it to the wizard.
    const fresh = await profileOf(user);
    expect(fresh.onboarding).toEqual({ completedAt: null, dismissedAt: null, steps: {} });

    // Step 1: the primary goal, then the step stamp.
    const goalWrite = await call("/api/app/profile", {
      method: "PATCH",
      cookie: user.cookie,
      headers: { "if-match": `"${fresh.version}"` },
      body: { primaryGoal: "exam_prep" },
    });
    const afterGoal = expectOk(goalWrite, profileViewSchema, "PATCH /api/app/profile");
    expect(afterGoal.primaryGoal).toBe("exam_prep");
    const step1 = await wizard(user, { action: "complete_step", step: "primary_goal" });
    expect(Object.keys(step1.steps)).toEqual(["primary_goal"]);

    // Step 2: the first subject.
    const subjectId = await createSubject(user, "Biology");
    const step2 = await wizard(user, { action: "complete_step", step: "first_subject" });
    expect(Object.keys(step2.steps).sort()).toEqual(["first_subject", "primary_goal"]);

    // Step 3: the daily goal and the zone.
    const goalSet = await call("/api/app/goals/daily", {
      method: "PUT",
      cookie: user.cookie,
      body: { targetMinutes: 30 },
    });
    expect(goalSet.status, JSON.stringify(goalSet.body)).toBe(200);
    const step3 = await wizard(user, { action: "complete_step", step: "daily_goal_timezone" });
    expect(step3.steps["daily_goal_timezone"]).toBeTruthy();

    // Step 4: the guided session, which must be saved before the step is stamped.
    const saved = await study(user, subjectId, 2);
    const step4 = await wizard(user, { action: "complete_step", step: "first_session" });
    expect(step4.steps["first_session"]).toBeTruthy();
    expect(step4.completedAt).toBeNull();

    const finished = await wizard(user, { action: "complete" });
    expect(finished.completedAt).not.toBeNull();

    // The Dashboard's first screen reads the same four figures the wizard just wrote.
    const goal = await goalProgress(user);
    expect(goal.minutes).toBeGreaterThanOrEqual(2);
    expect(goal.targetMinutes).toBe(30);
    // Two minutes against a thirty minute target: recorded, not yet met.
    expect(goal.goalMet).toBe(false);

    const timer = await call("/api/app/timer", { cookie: user.cookie });
    expect(
      parseBody(timerStateResponseSchema, timer, "GET /api/app/timer").timer,
    ).toBeNull();

    const sessions = await call("/api/app/sessions", { cookie: user.cookie });
    const list = parseBody(sessionListSchema, sessions, "GET /api/app/sessions").data;
    expect(list[0]?.durationSeconds).toBeGreaterThanOrEqual(120);

    const daily = await call(
      `/api/app/stats/daily?from=${localDate(-(config.dashboard.weekDays - 1))}&to=${localDate()}`,
      { cookie: user.cookie },
    );
    const totals = expectOk(daily, statsDailySchema, "GET /api/app/stats/daily");
    expect(totals.days).toHaveLength(config.dashboard.weekDays);
    expect(totals.totalMinutes).toBeGreaterThanOrEqual(2);
    expect(saved.session?.id).toBe(list[0]?.id);
  });

  it("leaves nothing behind for a skipped step and keeps the defaults for a dismissed wizard", async () => {
    const user = await signUpUser({ timezone: "UTC" });
    const fresh = await profileOf(user);

    // FR-135-1: skipping writes no data at all. Only the step stamp of step 1 exists.
    await wizard(user, { action: "complete_step", step: "primary_goal" });
    const skipped = await profileOf(user);
    expect(skipped.primaryGoal).toBeNull();
    expect(Object.keys(skipped.onboarding.steps)).toEqual(["primary_goal"]);
    const subjects = await call("/api/app/subjects", { cookie: user.cookie });
    expect(expectOk(subjects, subjectListSchema, "GET subjects").data).toEqual([]);

    // AC-FR-135-2: leaving the wizard keeps the documented defaults.
    const dismissed = await wizard(user, { action: "dismiss" });
    expect(dismissed.completedAt).toBeNull();
    expect(dismissed.dismissedAt).not.toBeNull();
    const goal = await goalProgress(user);
    expect(goal.targetMinutes).toBe(config.goal.defaultMinutes);
    expect(goal.minutes).toBe(0);

    // FR-135-3: reopening moves the profile back to the wizard's state.
    const reopened = await wizard(user, { action: "reopen" });
    expect(reopened.completedAt).toBeNull();
    expect(reopened.dismissedAt).toBeNull();
    // The recorded step survives, so the wizard resumes rather than restarting.
    expect(Object.keys(reopened.steps)).toEqual(["primary_goal"]);
    expect((await profileOf(user)).version).toBeGreaterThan(fresh.version);
  });

  it("discards a stop under a minute and saves one at the FR-136 bound", async () => {
    const user = await signUpUser({ timezone: "UTC" });
    const subjectId = await createSubject(user, "Chemistry");

    const short = await startStopwatch(user, subjectId);
    await elapse(short.id, 59);
    const discarded = await stopRun(user, short);
    expect(discarded.outcome).toBe("discarded");
    expect(discarded.session).toBeUndefined();
    expect(discarded.message.length).toBeGreaterThan(0);

    const kept = await study(user, subjectId, 1);
    expect(kept.session?.durationSeconds).toBeGreaterThanOrEqual(60);

    const sessions = await call("/api/app/sessions", { cookie: user.cookie });
    const list = parseBody(sessionListSchema, sessions, "GET /api/app/sessions").data;
    expect(list).toHaveLength(1);
    expect(list[0]?.id).toBe(kept.session?.id);
  });

  it("reads the goal card as 45 of 120 and as met once the target is 30 (FR-020)", async () => {
    const user = await signUpUser({ timezone: "UTC" });

    // AC-FR-020-3: before any goal is set the target is the default 120 minutes.
    const before = await goalProgress(user);
    expect(before.targetMinutes).toBe(120);
    expect(before.percent).toBe(0);
    expect(before.goalMet).toBe(false);

    const subjectId = await createSubject(user, "History");
    await study(user, subjectId, 45);

    // AC-FR-020-1: 45 of 120 is 38 percent on the card.
    const progress = await goalProgress(user);
    expect(progress.minutes).toBe(45);
    expect(progress.targetMinutes).toBe(120);
    expect(progress.percent).toBe(38);
    expect(progress.goalMet).toBe(false);
    // A-2 shows the day figure only; per-subject rows appear with a subject goal.
    expect(progress.subjects).toEqual([]);

    // AC-FR-020-2: the same 45 minutes meet a lowered 30 minute target.
    const lowered = await call("/api/app/goals/daily", {
      method: "PUT",
      cookie: user.cookie,
      body: { targetMinutes: 30 },
    });
    expect(lowered.status, JSON.stringify(lowered.body)).toBe(200);
    const met = await goalProgress(user);
    expect(met.targetMinutes).toBe(30);
    // The module reports the true ratio: 45 of 30 is 150 percent, and the arc fills
    // (AC-FR-020-2 counts on this state for its text label).
    expect(met.percent).toBe(150);
    expect(met.goalMet).toBe(true);
  });

  it("bounds the plan card to the next fourteen days and names an archived subject (FR-022, FR-024)", async () => {
    const user = await signUpUser({ timezone: "UTC" });
    const subjectId = await createSubject(user, "Algebra");

    // Five entries inside the window and one well outside it.
    const starts = [1, 3, 5, 7, 9].map(
      (days) => new Date(Date.now() + days * DAY_MS).toISOString(),
    );
    for (const startsAt of starts) {
      const response = await call("/api/app/plan-entries", {
        method: "POST",
        cookie: user.cookie,
        headers: { "idempotency-key": crypto.randomUUID() },
        body: { subjectId, startsAt, durationMin: 45, confirmedWarnings: [] },
      });
      expect(response.status, JSON.stringify(response.body)).toBe(201);
      parseBody(planEntryWrittenSchema, response, "POST /api/app/plan-entries");
    }
    const far = await call("/api/app/plan-entries", {
      method: "POST",
      cookie: user.cookie,
      headers: { "idempotency-key": crypto.randomUUID() },
      body: {
        subjectId,
        startsAt: new Date(Date.now() + 40 * DAY_MS).toISOString(),
        durationMin: 45,
        confirmedWarnings: [],
      },
    });
    expect(far.status, JSON.stringify(far.body)).toBe(201);

    // The Dashboard asks for today..+13 days with status=upcoming.
    const inWindow = await call(
      `/api/app/plan-entries?from=${localDate()}&to=${localDate(13)}&status=upcoming`,
      { cookie: user.cookie },
    );
    const entries = expectOk(inWindow, planEntryListSchema, "GET /api/app/plan-entries").data;
    expect(entries).toHaveLength(5);
    const firstThree = entries.slice(0, config.dashboard.planEntries);
    expect(firstThree.map((entry) => entry.startsAt)).toEqual(
      [...starts].sort().slice(0, config.dashboard.planEntries),
    );
    expect(entries.every((entry) => entry.localDate >= localDate())).toBe(true);

    // FR-024: seven days of per-subject minutes, with an archived subject still named.
    await study(user, subjectId, 3);
    const archive = await call(`/api/app/subjects/${subjectId}/archive`, {
      method: "POST",
      cookie: user.cookie,
      headers: { "if-match": '"1"' },
    });
    expect(archive.status, JSON.stringify(archive.body)).toBe(200);

    const range = `from=${localDate(-(config.dashboard.weekDays - 1))}&to=${localDate()}`;
    const bySubject = await call(`/api/app/stats/by-subject?${range}`, { cookie: user.cookie });
    const rows = expectOk(bySubject, statsBySubjectSchema, "GET /api/app/stats/by-subject");
    expect(rows.subjects).toHaveLength(1);
    expect(rows.subjects[0]?.subjectId).toBe(subjectId);
    expect(rows.subjects[0]?.archived).toBe(true);
    expect(rows.subjects[0]?.name).toBe("Algebra");
    expect(rows.subjects[0]?.minutes).toBe(3);
    expect(rows.subjects[0]?.percent).toBe(100);

    const daily = await call(`/api/app/stats/daily?${range}`, { cookie: user.cookie });
    const totals = expectOk(daily, statsDailySchema, "GET /api/app/stats/daily");
    expect(totals.days.filter((day) => day.minutes > 0)).toHaveLength(1);
  });

  it("merges the today and overdue queries without duplicates (FR-023)", async () => {
    const user = await signUpUser({ timezone: "UTC" });
    const subjectId = await createSubject(user, "Physics");

    const create = async (body: Record<string, unknown>) => {
      const response = await call("/api/app/todos", {
        method: "POST",
        cookie: user.cookie,
        headers: { "idempotency-key": crypto.randomUUID() },
        body,
      });
      expect(response.status, JSON.stringify(response.body)).toBe(201);
      return parseBody(todoSchema, response, "POST /api/app/todos");
    };

    const highToday = await create({ title: "Past paper", priority: "high", dueDate: localDate() });
    await create({ title: "Notes", priority: "low", dueDate: localDate() });
    const overdue = await create({
      title: "Flashcards",
      priority: "medium",
      dueDate: localDate(-3),
      subjectId,
    });
    const done = await create({ title: "Reading", priority: "high", dueDate: localDate() });
    const complete = await call(`/api/app/todos/${done.id}/completion`, {
      method: "PUT",
      cookie: user.cookie,
      body: { done: true },
    });
    expect(complete.status, JSON.stringify(complete.body)).toBe(200);

    // The two queries the dashboard fires, exactly as it fires them.
    const dueToday = await call("/api/app/todos?status=open&due=today", { cookie: user.cookie });
    const dueOverdue = await call("/api/app/todos?status=open&due=overdue", {
      cookie: user.cookie,
    });
    const today = expectOk(dueToday, todoListSchema, "GET /api/app/todos?due=today").data;
    const late = expectOk(dueOverdue, todoListSchema, "GET /api/app/todos?due=overdue").data;

    expect(today.map((row) => row.title).sort()).toEqual(["Notes", "Past paper"]);
    expect(late.map((row) => row.title)).toEqual(["Flashcards"]);
    expect(late[0]?.id).toBe(overdue.id);
    expect(late[0]?.overdue).toBe(true);
    expect(late[0]?.subjectId).toBe(subjectId);
    expect(today[0]?.overdue).toBe(false);
    expect(highToday.version).toBe(1);

    // The tick the Dashboard offers is idempotent, so a double click cannot unset it.
    const tick = await call(`/api/app/todos/${highToday.id}/completion`, {
      method: "PUT",
      cookie: user.cookie,
      body: { done: true },
    });
    expect(tick.status, JSON.stringify(tick.body)).toBe(200);
    const again = await call(`/api/app/todos/${highToday.id}/completion`, {
      method: "PUT",
      cookie: user.cookie,
      body: { done: true },
    });
    expect(expectOk(again, todoSchema, "PUT /api/app/todos/:id/completion").done).toBe(true);
    const after = await call("/api/app/todos?status=open&due=today", { cookie: user.cookie });
    expect(expectOk(after, todoListSchema, "GET /api/app/todos?due=today").data).toHaveLength(1);
  });

  it("reports a both-stamped wizard as finished and a mid-flight one as pending (FR-134-1)", async () => {
    const user = await signUpUser({ timezone: "UTC" });
    const midFlight = await profileOf(user);
    expect(midFlight.onboarding.completedAt).toBeNull();
    expect(midFlight.onboarding.dismissedAt).toBeNull();

    const completed = await wizard(user, { action: "complete" });
    expect(completed.completedAt).not.toBeNull();
    expect(completed.dismissedAt).toBeNull();

    // A later dismiss does not undo the completion.
    const dismissed = await wizard(user, { action: "dismiss" });
    expect(dismissed.completedAt).not.toBeNull();
    expect(dismissed.dismissedAt).not.toBeNull();

    // An unknown step is refused, so a typo in the wizard cannot stamp a step.
    const bad = await call("/api/app/profile/onboarding", {
      method: "PATCH",
      cookie: user.cookie,
      body: { action: "complete_step", step: "second_session" },
    });
    expect(bad.status).toBe(400);
    expect(parseBody(errorEnvelopeSchema, bad, "PATCH onboarding typo").code).toBe(
      "validation_failed",
    );
  });
});
