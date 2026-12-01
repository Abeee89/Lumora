import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  call,
  database,
  parseBody,
  planEntryWrittenSchema,
  sessionSchema,
  signUpUser,
  statsBySubjectSchema,
  statsDailySchema,
  statsGoalHitRateSchema,
  statsMonthlySchema,
  statsPlannedVsActualSchema,
  statsWeeklySchema,
  subjectSchema,
  type PlanEntryWire,
  type SessionWire,
  type StatsBySubjectWire,
  type StatsDailyWire,
  type StatsGoalHitRateWire,
  type StatsMonthlyWire,
  type StatsPlannedVsActualWire,
  type StatsWeeklyWire,
  type SubjectWire,
  type TestUser,
} from "./support/api";
import { startApiEnvironment, type ApiEnvironment } from "./support/environment";

/**
 * MILESTONES M12 acceptance for STAT-01..STAT-06 (FR-080..FR-089, NFR-096): every view
 * reconciles to the same total, days and weeks and months are zero-filled, the timer and
 * manual parts add back to the day, an archived subject keeps its minutes and its label,
 * the goal hit rate judges each day against the target in force on it inside the account
 * window, planned and actual minutes stay apart with a signed variance, and the range
 * rules answer `invalid_date_range`. Every date the filters read is a fixed October 2026 day in
 * the past, and the plan entries are created at a fixed 2031 instant the future rule accepts and
 * then backdated, so no fixture rots as the clock passes it; the one date-dependent assertion
 * reads the run's own UTC clock.
 */
describe("statistics endpoints", () => {
  let environment: ApiEnvironment;

  beforeAll(async () => {
    environment = await startApiEnvironment();
  }, 240_000);

  afterAll(async () => {
    await database().end();
    await environment?.stop();
  });

  /** Fixed fully-past days: two for the daily fixture, two for the midnight split. */
  const d0 = "2026-10-05";
  const d1 = "2026-10-06";
  const splitFrom = "2026-10-14T23:50:00.000Z";
  const splitTo = "2026-10-15T00:20:00.000Z";

  const utcToday = (): string => new Date().toISOString().slice(0, 10);

  async function createSubject(user: TestUser, name: string): Promise<SubjectWire> {
    const response = await call("/api/app/subjects", {
      method: "POST",
      cookie: user.cookie,
      headers: { "idempotency-key": crypto.randomUUID() },
      body: { name, color: "teal" },
    });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return parseBody(subjectSchema, response, "POST subject");
  }

  async function createSession(
    user: TestUser,
    subjectId: string,
    startedAt: string,
    endedAt: string,
    planEntryId?: string,
  ): Promise<SessionWire> {
    const response = await call("/api/app/sessions", {
      method: "POST",
      cookie: user.cookie,
      headers: { "idempotency-key": crypto.randomUUID() },
      body: { subjectId, startedAt, endedAt, ...(planEntryId === undefined ? {} : { planEntryId }) },
    });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return parseBody(sessionSchema, response, "POST session");
  }

  /** A manual session is what the API creates; flipping the flag makes it a timer day. */
  async function markTimer(session: SessionWire): Promise<void> {
    await database().query("UPDATE study_session_days SET is_manual = false WHERE session_id = $1", [
      session.id,
    ]);
  }

  /** PLAN-02 rejects a past start, so an entry is created ahead and then backdated. */
  async function createPlanEntry(
    user: TestUser,
    subjectId: string,
    startsAt: string,
    durationMin: number,
  ): Promise<PlanEntryWire> {
    const response = await call("/api/app/plan-entries", {
      method: "POST",
      cookie: user.cookie,
      headers: { "idempotency-key": crypto.randomUUID() },
      body: { subjectId, startsAt, durationMin },
    });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return parseBody(planEntryWrittenSchema, response, "POST plan entry");
  }

  async function backdate(entryId: string, startsAt: string): Promise<void> {
    await database().query(
      `UPDATE plan_entries
       SET starts_at = $2::timestamptz, local_date = ($2::timestamptz)::date
       WHERE id = $1`,
      [entryId, startsAt],
    );
  }

  /** A target as it was in force on a past day: the suite cannot write history over HTTP. */
  async function seedHistory(user: TestUser, date: string, targetMinutes: number): Promise<void> {
    await database().query(
      `INSERT INTO daily_goal_history (user_id, effective_from, target_minutes)
       VALUES ($1, $2, $3)`,
      [user.userId, date, targetMinutes],
    );
  }

  const query = (from: string, to: string): string => `?from=${from}&to=${to}`;

  const dailyOf = async (user: TestUser, search: string): Promise<StatsDailyWire> => {
    const response = await call(`/api/app/stats/daily${search}`, { cookie: user.cookie });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return parseBody(statsDailySchema, response, "GET stats/daily");
  };
  const weeklyOf = async (user: TestUser, search: string): Promise<StatsWeeklyWire> => {
    const response = await call(`/api/app/stats/weekly${search}`, { cookie: user.cookie });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return parseBody(statsWeeklySchema, response, "GET stats/weekly");
  };
  const monthlyOf = async (user: TestUser, search: string): Promise<StatsMonthlyWire> => {
    const response = await call(`/api/app/stats/monthly${search}`, { cookie: user.cookie });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return parseBody(statsMonthlySchema, response, "GET stats/monthly");
  };
  const subjectsOf = async (user: TestUser, search: string): Promise<StatsBySubjectWire> => {
    const response = await call(`/api/app/stats/by-subject${search}`, { cookie: user.cookie });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return parseBody(statsBySubjectSchema, response, "GET stats/by-subject");
  };
  const goalRateOf = async (user: TestUser, search: string): Promise<StatsGoalHitRateWire> => {
    const response = await call(`/api/app/stats/goal-hit-rate${search}`, { cookie: user.cookie });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return parseBody(statsGoalHitRateSchema, response, "GET stats/goal-hit-rate");
  };
  const plannedOf = async (user: TestUser, search: string): Promise<StatsPlannedVsActualWire> => {
    const response = await call(`/api/app/stats/planned-vs-actual${search}`, {
      cookie: user.cookie,
    });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    return parseBody(statsPlannedVsActualSchema, response, "GET stats/planned-vs-actual");
  };

  /** Two days of study across two subjects: 40 + 35 timer minutes, then 90 + 20. */
  async function seedTwoDays(user: TestUser): Promise<{ maths: SubjectWire; history: SubjectWire }> {
    const maths = await createSubject(user, "Maths");
    const history = await createSubject(user, "History");
    const first = await createSession(user, maths.id, `${d0}T10:00:00.000Z`, `${d0}T10:40:00.000Z`);
    await markTimer(first);
    const second = await createSession(user, maths.id, `${d0}T11:00:00.000Z`, `${d0}T11:35:00.000Z`);
    await markTimer(second);
    const third = await createSession(user, history.id, `${d1}T09:00:00.000Z`, `${d1}T10:30:00.000Z`);
    await markTimer(third);
    await createSession(user, maths.id, `${d1}T13:00:00.000Z`, `${d1}T13:20:00.000Z`);
    return { maths, history };
  }

  describe("STAT-01 daily totals", () => {
    it("zero-fills the range and splits timer from manual minutes (FR-080, FR-088, AC-E2E-06)", async () => {
      const user = await signUpUser();
      await seedTwoDays(user);

      const daily = await dailyOf(user, query(d0, "2026-10-08"));
      expect(daily.from).toBe(d0);
      expect(daily.to).toBe("2026-10-08");
      expect(daily.days.map((day) => day.date)).toEqual([
        "2026-10-05",
        "2026-10-06",
        "2026-10-07",
        "2026-10-08",
      ]);
      expect(daily.days[0]).toEqual({
        date: d0,
        minutes: 75,
        timerMinutes: 75,
        manualMinutes: 0,
      });
      expect(daily.days[1]).toEqual({
        date: d1,
        minutes: 110,
        timerMinutes: 90,
        manualMinutes: 20,
      });
      expect(daily.days[2]?.minutes).toBe(0);
      expect(daily.totalMinutes).toBe(185);
      for (const day of daily.days) {
        expect(day.timerMinutes + day.manualMinutes).toBe(day.minutes);
      }
    });

    it("defaults to the last 30 local days ending today", async () => {
      const user = await signUpUser();
      const daily = await dailyOf(user, "");
      const today = utcToday();
      expect(daily.to).toBe(today);
      expect(daily.days).toHaveLength(30);
      expect(daily.days[daily.days.length - 1]?.date).toBe(today);
      expect(daily.totalMinutes).toBe(0);
    });

    it("puts a session that crosses midnight on both days (EC-009)", async () => {
      const user = await signUpUser();
      const subject = await createSubject(user, "Maths");
      await createSession(user, subject.id, splitFrom, splitTo);

      const daily = await dailyOf(user, query("2026-10-14", "2026-10-15"));
      expect(daily.days).toEqual([
        { date: "2026-10-14", minutes: 10, timerMinutes: 0, manualMinutes: 10 },
        { date: "2026-10-15", minutes: 20, timerMinutes: 0, manualMinutes: 20 },
      ]);
      expect(daily.totalMinutes).toBe(30);
    });
  });

  describe("STAT-02 and STAT-03 full buckets", () => {
    it("puts one range's minutes into one week and one month per calendar (FR-081, FR-082)", async () => {
      const user = await signUpUser();
      await seedTwoDays(user);
      const weekly = await weeklyOf(user, query(d0, d1));
      expect(weekly.weeks).toEqual([{ weekStart: "2026-10-05", minutes: 185, partial: true }]);
      expect(weekly.totalMinutes).toBe(185);

      const monthly = await monthlyOf(user, query("2026-09-01", "2026-10-31"));
      expect(monthly.months).toEqual([
        { month: "2026-09", minutes: 0, current: false },
        { month: "2026-10", minutes: 185, current: false },
      ]);
      expect(monthly.totalMinutes).toBe(185);
    });

    it("splits the same minutes into partial weeks at the range edges (AC-FR-081-2)", async () => {
      const user = await signUpUser();
      await seedTwoDays(user);

      const weekly = await weeklyOf(user, query("2026-10-04", "2026-10-10"));
      expect(weekly.weeks).toEqual([
        { weekStart: "2026-09-28", minutes: 0, partial: true },
        { weekStart: "2026-10-05", minutes: 185, partial: true },
      ]);
    });
  });

  describe("STAT-04 time by subject", () => {
    it("reconciles subject minutes with the daily total and sums whole percents to 100 (FR-083)", async () => {
      const user = await signUpUser();
      const { maths, history } = await seedTwoDays(user);

      const bySubject = await subjectsOf(user, query(d0, d1));
      expect(bySubject.totalMinutes).toBe(185);
      const minutes = Object.fromEntries(
        bySubject.subjects.map((row) => [row.subjectId, row.minutes]),
      );
      expect(minutes).toEqual({ [maths.id]: 95, [history.id]: 90 });
      expect(bySubject.subjects.reduce((sum, row) => sum + row.percent, 0)).toBe(100);
      expect(bySubject.subjects.find((row) => row.subjectId === maths.id)?.percent).toBe(51);
      expect(bySubject.subjects).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ subjectId: maths.id, archived: false, name: "Maths" }),
          expect.objectContaining({ subjectId: history.id, archived: false, name: "History" }),
        ]),
      );
    });

    it("keeps an archived subject's minutes and marks it archived (AC-FR-083-2)", async () => {
      const user = await signUpUser();
      const { history } = await seedTwoDays(user);

      const archived = await call(`/api/app/subjects/${history.id}/archive`, {
        method: "POST",
        cookie: user.cookie,
        headers: { "if-match": `"${history.version}"` },
      });
      expect(archived.status).toBe(200);

      const bySubject = await subjectsOf(user, query(d0, d1));
      expect(bySubject.totalMinutes).toBe(185);
      expect(bySubject.subjects.find((row) => row.subjectId === history.id)).toMatchObject({
        name: "History",
        archived: true,
        minutes: 90,
      });
    });

    it("isolates one user's totals from another user's sessions (ownership)", async () => {
      const owner = await signUpUser();
      await seedTwoDays(owner);
      const other = await signUpUser();
      const subject = await createSubject(other, "Chemistry");
      await createSession(other, subject.id, `${d0}T08:00:00.000Z`, `${d0}T09:00:00.000Z`);

      const ownerDaily = await dailyOf(owner, query(d0, d1));
      const otherDaily = await dailyOf(other, query(d0, d1));
      expect(ownerDaily.totalMinutes).toBe(185);
      expect(otherDaily.totalMinutes).toBe(60);
      const otherSubjects = await subjectsOf(other, query(d0, d1));
      expect(otherSubjects.subjects).toEqual([
        { subjectId: subject.id, name: "Chemistry", archived: false, minutes: 60, percent: 100 },
      ]);
    });
  });

  describe("STAT-05 goal hit rate", () => {
    it("judges each day against the target in force on it (AC-FR-084-1, AC-FR-084-2)", async () => {
      const user = await signUpUser();
      await seedTwoDays(user);
      await seedHistory(user, "2026-10-01", 60);
      await seedHistory(user, d1, 200);

      // d0: 75 of 60 met; d1: 110 of 200 missed.
      expect(await goalRateOf(user, query(d0, d1))).toEqual({
        from: d0,
        to: d1,
        daysMet: 1,
        daysTotal: 2,
        percent: 50,
      });
    });

    it("excludes the days before the account existed (AC-FR-084-3)", async () => {
      const user = await signUpUser();
      await seedTwoDays(user);
      await seedHistory(user, "2026-10-01", 60);
      await seedHistory(user, d1, 200);

      // The history starts on 10-01, so 10-01..10-04 count from their zero minutes.
      expect(await goalRateOf(user, query("2026-09-20", d1))).toEqual({
        from: "2026-09-20",
        to: d1,
        daysMet: 1,
        daysTotal: 6,
        percent: 17,
      });
    });

    it("answers noData instead of 0 percent with no eligible day (AC-FR-084-4)", async () => {
      const user = await signUpUser();
      await seedHistory(user, "2026-10-01", 60);
      expect(await goalRateOf(user, query("2026-09-01", "2026-09-10"))).toEqual({
        from: "2026-09-01",
        to: "2026-09-10",
        noData: true,
      });
    });

    it("stops at today inside a range that reaches the future (AC-FR-084-3)", async () => {
      const user = await signUpUser();
      await seedHistory(user, "2026-10-01", 60);
      const rate = await goalRateOf(user, query(d0, "2027-10-01"));
      const daysTotal = Math.round(
        (Date.parse(`${utcToday()}T00:00:00Z`) - Date.parse(`${d0}T00:00:00Z`)) / 86_400_000,
      ) + 1;
      expect(rate).toMatchObject({ daysMet: 0, daysTotal });
    });
  });

  describe("STAT-06 planned versus actual", () => {
    it("keeps planned and actual apart with a signed variance (FR-085, BR-002)", async () => {
      const user = await signUpUser();
      const maths = await createSubject(user, "Maths");
      const history = await createSubject(user, "History");
      const plannedDay = "2026-10-20";
      const unplannedDay = "2026-10-21";
      // A fixed instant the future rule cannot outrun: both entries are backdated below, so the
      // creation instant only has to be in the future whenever the suite runs.
      const first = await createPlanEntry(user, maths.id, "2031-01-01T10:00:00.000Z", 120);
      const second = await createPlanEntry(user, history.id, "2031-01-02T10:00:00.000Z", 60);
      await backdate(first.id, `${plannedDay}T10:00:00.000Z`);
      await backdate(second.id, `${unplannedDay}T10:00:00.000Z`);
      await createSession(
        user,
        maths.id,
        `${plannedDay}T10:00:00.000Z`,
        `${plannedDay}T11:30:00.000Z`,
        first.id,
      );
      await createSession(user, history.id, `${unplannedDay}T10:00:00.000Z`, `${unplannedDay}T11:20:00.000Z`);

      const comparison = await plannedOf(user, query(plannedDay, unplannedDay));
      expect(comparison.hasPlan).toBe(true);
      expect(comparison.byDay).toEqual([
        { date: plannedDay, plannedMin: 120, actualMin: 90, varianceMin: -30 },
        { date: unplannedDay, plannedMin: 60, actualMin: 80, varianceMin: 20 },
      ]);
      const bySubject = Object.fromEntries(
        comparison.bySubject.map((row) => [row.subjectId, row]),
      );
      expect(bySubject[maths.id]).toMatchObject({ plannedMin: 120, actualMin: 90, varianceMin: -30 });
      expect(bySubject[history.id]).toMatchObject({ plannedMin: 60, actualMin: 80, varianceMin: 20 });
      const byEntry = Object.fromEntries(comparison.byEntry.map((row) => [row.planEntryId, row]));
      expect(byEntry[first.id]).toMatchObject({ plannedMin: 120, actualMin: 90, varianceMin: -30 });
      // The 80-minute session carries no link, so the entry keeps its zero actual.
      expect(byEntry[second.id]).toMatchObject({ plannedMin: 60, actualMin: 0, varianceMin: -60 });
    });

    it("shows planned 30, actual 20 and variance -10 for a linked 20-minute session (AC-E2E-02)", async () => {
      const user = await signUpUser();
      const maths = await createSubject(user, "Maths");
      const day = "2026-10-22";
      const entry = await createPlanEntry(user, maths.id, "2031-01-03T10:00:00.000Z", 30);
      await backdate(entry.id, `${day}T10:00:00.000Z`);
      await createSession(user, maths.id, `${day}T10:00:00.000Z`, `${day}T10:20:00.000Z`, entry.id);

      const comparison = await plannedOf(user, query(day, day));
      expect(comparison.byDay).toEqual([
        { date: day, plannedMin: 30, actualMin: 20, varianceMin: -10 },
      ]);
      // Planned and actual are stored apart (BR-002): the entry keeps 30 whatever the session ran.
      expect(comparison.byEntry[0]).toMatchObject({ plannedMin: 30, actualMin: 20, varianceMin: -10 });
    });

    it("reports hasPlan false and keeps the actual minutes when no plan exists (AC-FR-085-5)", async () => {
      const user = await signUpUser();
      await seedTwoDays(user);
      const comparison = await plannedOf(user, query(d0, d1));
      expect(comparison.hasPlan).toBe(false);
      expect(comparison.byEntry).toEqual([]);
      expect(comparison.byDay.reduce((sum, day) => sum + day.actualMin, 0)).toBe(185);
      expect(comparison.byDay.every((day) => day.plannedMin === 0)).toBe(true);
    });
  });

  describe("range rules (FR-086)", () => {
    it("rejects a start after the end and a span over 24 months", async () => {
      const user = await signUpUser();
      const reversed = await call(`/api/app/stats/daily${query(d1, d0)}`, { cookie: user.cookie });
      expect(reversed.status).toBe(400);
      expect(reversed.body).toMatchObject({
        code: "invalid_date_range",
        details: { reason: "order" },
      });

      const wide = await call(`/api/app/stats/daily${query("2024-01-01", "2026-01-02")}`, {
        cookie: user.cookie,
      });
      expect(wide.status).toBe(400);
      expect(wide.body).toMatchObject({
        code: "invalid_date_range",
        details: { reason: "span", maxMonths: 24 },
      });

      const exact = await call(`/api/app/stats/daily${query("2024-01-01", "2026-01-01")}`, {
        cookie: user.cookie,
      });
      expect(exact.status).toBe(200);
    });

    it("accepts a to without a from and rejects a malformed date", async () => {
      const user = await signUpUser();
      const toOnly = await call(`/api/app/stats/daily?to=${d1}`, { cookie: user.cookie });
      expect(toOnly.status).toBe(200);
      const body = parseBody(statsDailySchema, toOnly, "GET stats/daily?to");
      expect(body.to).toBe(d1);
      expect(body.days).toHaveLength(30);
      expect(body.from).toBe("2026-09-07");

      const malformed = await call("/api/app/stats/daily?from=2026-13-01", { cookie: user.cookie });
      expect(malformed.status).toBe(400);
      expect(malformed.body).toMatchObject({ code: "validation_failed" });
    });

    it("requires a session cookie", async () => {
      const response = await call("/api/app/stats/weekly");
      expect(response.status).toBe(401);
      expect(response.body).toMatchObject({ code: "unauthenticated" });
    });
  });

  describe("frozen local dates (FR-089)", () => {
    it("keeps the recorded local day when the profile zone changes later (AC-FR-089-1)", async () => {
      const user = await signUpUser({ timezone: "UTC" });
      const subject = await createSubject(user, "Maths");
      await createSession(user, subject.id, "2026-10-08T22:00:00.000Z", "2026-10-08T22:30:00.000Z");

      const before = await dailyOf(user, query("2026-10-08", "2026-10-10"));
      expect(before.days.map((day) => [day.date, day.minutes])).toEqual([
        ["2026-10-08", 30],
        ["2026-10-09", 0],
        ["2026-10-10", 0],
      ]);

      const patched = await call("/api/app/profile", {
        method: "PATCH",
        cookie: user.cookie,
        headers: { "if-match": `"${user.version}"` },
        body: { timezone: "Pacific/Auckland" },
      });
      expect(patched.status).toBe(200);

      // Auckland would put that instant on 10-09; the stored allocation never moves.
      const after = await dailyOf(user, query("2026-10-08", "2026-10-10"));
      expect(after.days.map((day) => [day.date, day.minutes])).toEqual([
        ["2026-10-08", 30],
        ["2026-10-09", 0],
        ["2026-10-10", 0],
      ]);
    });

    it("records both offsets of the Berlin DST fall-back day on one local date (AC-FR-089-2)", async () => {
      const user = await signUpUser({ timezone: "Europe/Berlin" });
      const subject = await createSubject(user, "Maths");
      // 2026-10-25 is the fall-back day: 00:30Z is 02:30 CEST and 01:30Z is 02:30 CET.
      await createSession(user, subject.id, "2026-10-25T00:30:00.000Z", "2026-10-25T01:00:00.000Z");
      await createSession(user, subject.id, "2026-10-25T01:30:00.000Z", "2026-10-25T02:00:00.000Z");

      const daily = await dailyOf(user, query("2026-10-24", "2026-10-26"));
      expect(daily.days.map((day) => [day.date, day.minutes])).toEqual([
        ["2026-10-24", 0],
        ["2026-10-25", 60],
        ["2026-10-26", 0],
      ]);
      expect(daily.totalMinutes).toBe(60);
    });
  });
});