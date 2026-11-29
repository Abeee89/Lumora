/**
 * Analytics (FR-080..FR-089): read-only totals over the frozen local dates of the Study
 * sessions day allocations, the plan entries and the dated daily-goal history. The module
 * owns no tables (MODULE-BOUNDARIES section 2), never writes, and recomputes every figure
 * on read, so a session edit, a plan change or a timezone change can never leave a stale
 * total behind (EC-006).
 *
 * Every view is a partition of the same allocation rows, so every total reconciles: day,
 * week and month rows, the by-subject rows and the timer/manual split all sum to the same
 * `totalMinutes` (NFR-096, AC-FR-080-4, AC-FR-081-4, AC-FR-083-4, AC-FR-088-4). Whole
 * minutes are apportioned with the largest remainder, which keeps that exactness while
 * staying within one minute of each partition's own floor.
 *
 * `StatsDaily`, `StatsWeekly`, `StatsMonthly`, `StatsBySubject`, `StatsGoalHitRate` and
 * `StatsPlannedVsActual` are API-SCHEMAS section 16; the range rules are API-SCHEMAS
 * `StatsRangeQuery` (FR-086).
 */
import { config } from "../../kernel/config";
import type { Queryable } from "../../kernel/db";
import { AppError } from "../../kernel/errors";
import { localDateOf, type LocalDate } from "../../kernel/time";
import { targetForDay, type DailyGoal } from "../goals/public";

export interface StatsContext {
  now: Date;
  timezone: string;
  rolloverHour: number;
}

/** A validated inclusive range of local dates (FR-086). */
export interface StatsRange {
  from: LocalDate;
  to: LocalDate;
}

/** One zero-filled day of the daily view; `minutes` is always the two parts' sum. */
export interface StatsDay {
  date: LocalDate;
  minutes: number;
  timerMinutes: number;
  manualMinutes: number;
}

export interface StatsDaily {
  from: LocalDate;
  to: LocalDate;
  days: StatsDay[];
  totalMinutes: number;
}

export interface StatsWeek {
  weekStart: LocalDate;
  minutes: number;
  /** True when the week reaches outside the range (AC-FR-081-2). */
  partial: boolean;
}

export interface StatsWeekly {
  from: LocalDate;
  to: LocalDate;
  weeks: StatsWeek[];
  totalMinutes: number;
}

export interface StatsMonth {
  /** `YYYY-MM`. */
  month: string;
  minutes: number;
  /** True for the month still in progress (AC-FR-082-3). */
  current: boolean;
}

export interface StatsMonthly {
  from: LocalDate;
  to: LocalDate;
  months: StatsMonth[];
  totalMinutes: number;
}

export interface StatsSubjectRow {
  subjectId: string;
  name: string;
  archived: boolean;
  minutes: number;
  /** Whole percent; the rows sum to exactly 100 when `totalMinutes` is above 0. */
  percent: number;
}

export interface StatsBySubject {
  from: LocalDate;
  to: LocalDate;
  subjects: StatsSubjectRow[];
  totalMinutes: number;
}

/** AC-FR-084-4: a range with no eligible day answers `noData`, never 0 percent. */
export type StatsGoalHitRate =
  | { from: LocalDate; to: LocalDate; daysMet: number; daysTotal: number; percent: number }
  | { from: LocalDate; to: LocalDate; noData: true };

export interface StatsPlannedDay {
  date: LocalDate;
  plannedMin: number;
  actualMin: number;
  /** Signed: actual minus planned (AC-FR-085-1, AC-FR-085-2; BR-004). */
  varianceMin: number;
}

export interface StatsPlannedSubject {
  subjectId: string;
  plannedMin: number;
  actualMin: number;
  varianceMin: number;
}

export interface StatsPlannedEntry {
  planEntryId: string;
  plannedMin: number;
  actualMin: number;
  varianceMin: number;
}

export interface StatsPlannedVsActual {
  from: LocalDate;
  to: LocalDate;
  byDay: StatsPlannedDay[];
  bySubject: StatsPlannedSubject[];
  byEntry: StatsPlannedEntry[];
  /** False when the range holds no plan entry: the view then shows actual only. */
  hasPlan: boolean;
}

const pad = (value: number, width = 2): string => String(value).padStart(width, "0");

function partsOf(date: LocalDate): [number, number, number] {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  return [year, month, day];
}

function formatDate(year: number, month: number, day: number): LocalDate {
  return `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
}

/** Calendar arithmetic on local dates only: no zone is involved, so DST cannot shift one. */
export function addDays(date: LocalDate, days: number): LocalDate {
  const [year, month, day] = partsOf(date);
  const moved = new Date(Date.UTC(year, month - 1, day + days));
  return formatDate(moved.getUTCFullYear(), moved.getUTCMonth() + 1, moved.getUTCDate());
}

/** Months add with the day clamped to the target month's length (Jan 31 + 1 month = Feb 28). */
export function addMonths(date: LocalDate, months: number): LocalDate {
  const [year, month, day] = partsOf(date);
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const targetYear = target.getUTCFullYear();
  const targetMonth = target.getUTCMonth() + 1;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
  return formatDate(targetYear, targetMonth, Math.min(day, lastDay));
}

/** Every calendar day of the range, inclusive, ascending. */
export function eachDay(from: LocalDate, to: LocalDate): LocalDate[] {
  const days: LocalDate[] = [];
  for (let date = from; date <= to; date = addDays(date, 1)) days.push(date);
  return days;
}

/** The Monday of the ISO week holding `date` (FR-081: weeks start on Monday). */
export function mondayOf(date: LocalDate): LocalDate {
  const [year, month, day] = partsOf(date);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return addDays(date, -((weekday + 6) % 7));
}

export function monthOf(date: LocalDate): string {
  return date.slice(0, 7);
}

export function monthStart(month: string): LocalDate {
  return `${month}-01`;
}

export function nextMonth(month: string): string {
  const [year, number] = month.split("-").map(Number) as [number, number];
  return number === 12 ? `${year + 1}-01` : `${year}-${pad(number + 1)}`;
}

/**
 * FR-086: `from` not after `to` and the span at most 24 months. Exactly 24 calendar
 * months is accepted, one day more is not (AC-FR-086-2, AC-FR-086-3).
 */
export function assertRange(from: LocalDate, to: LocalDate): void {
  if (from > to) {
    throw new AppError("invalid_date_range", { details: { reason: "order" } });
  }
  const maxMonths = config.statistics.maxRangeMonths;
  if (to > addMonths(from, maxMonths)) {
    throw new AppError("invalid_date_range", {
      details: { reason: "span", maxMonths },
    });
  }
}

/**
 * STAT-01 query: `to` defaults to today in the profile zone, `from` to 29 days before it,
 * so the default view is the last 30 local days (PROPOSED default, FR-086).
 */
export function resolveRange(
  query: { from?: string | undefined; to?: string | undefined },
  context: StatsContext,
): StatsRange {
  const today = localDateOf(context.now, context.timezone, context.rolloverHour);
  const to = query.to ?? today;
  const from = query.from ?? addDays(to, 1 - config.statistics.defaultRangeDays);
  assertRange(from, to);
  return { from, to };
}

/**
 * Whole minutes for one partition of the range's allocations. The target is the range's
 * own floor of the summed seconds; rows take their own floor plus the largest remainders
 * in turn, so the rows sum to the target exactly (NFR-096). A row whose seconds are whole
 * minutes keeps its floor, because rows with a remainder always rank above it.
 */
export function apportionMinutes(seconds: readonly number[], totalMinutes: number): number[] {
  const minutes = seconds.map((value) => Math.floor(value / 60));
  const deficit = totalMinutes - minutes.reduce((sum, value) => sum + value, 0);
  if (deficit <= 0) return minutes;
  const order = seconds
    .map((value, index) => ({ index, remainder: value % 60 }))
    .filter((entry) => entry.remainder > 0)
    .sort((left, right) => right.remainder - left.remainder || left.index - right.index);
  for (let i = 0; i < deficit && i < order.length; i += 1) {
    const entry = order[i];
    if (entry !== undefined) minutes[entry.index] = (minutes[entry.index] ?? 0) + 1;
  }
  return minutes;
}

/**
 * Whole percents summing to exactly 100 for the same input every time (AC-FR-083-1,
 * AC-FR-083-4). Largest remainder again, so 120/60 of 180 gives 67/33 and not 67/33 after
 * independent rounding of 66.67 and 33.33.
 */
export function percentShares(minutes: readonly number[]): number[] {
  const total = minutes.reduce((sum, value) => sum + value, 0);
  if (total <= 0) return minutes.map(() => 0);
  const shares = minutes.map((value) => Math.floor((value * 100) / total));
  const remainders = minutes.map((value, index) => ({
    index,
    remainder: (value * 100) % total,
  }));
  const deficit = 100 - shares.reduce((sum, value) => sum + value, 0);
  remainders.sort((left, right) => right.remainder - left.remainder || left.index - right.index);
  for (let i = 0; i < deficit; i += 1) {
    const entry = remainders[i];
    if (entry !== undefined) shares[entry.index] = (shares[entry.index] ?? 0) + 1;
  }
  return shares;
}

/** One day's allocation seconds, split by source; the daily view's input. */
export interface DaySecondsRow {
  date: string;
  seconds: number;
  timer_seconds: number;
  manual_seconds: number;
}

/** One subject's allocation seconds over the range; the by-subject and planned views' input. */
export interface SubjectSecondsRow {
  subject_id: string;
  name: string;
  archived: boolean;
  seconds: number;
}

/** The one aggregate every totals view reads (FR-089: `local_date` is never recomputed). */
async function readDaySeconds(
  database: Queryable,
  userId: string,
  range: StatsRange,
): Promise<{ rows: DaySecondsRow[]; totalSeconds: number }> {
  const rows = await database.query<DaySecondsRow>(
    `SELECT d.local_date::text AS date,
            sum(d.seconds)::int AS seconds,
            coalesce(sum(d.seconds) FILTER (WHERE NOT d.is_manual), 0)::int AS timer_seconds,
            coalesce(sum(d.seconds) FILTER (WHERE d.is_manual), 0)::int AS manual_seconds
     FROM study_session_days d
     WHERE d.user_id = $1 AND d.local_date >= $2 AND d.local_date <= $3
     GROUP BY d.local_date
     ORDER BY d.local_date`,
    [userId, range.from, range.to],
  );
  const totalSeconds = rows.reduce((sum, row) => sum + row.seconds, 0);
  return { rows, totalSeconds };
}

/**
 * FR-080, FR-088: minutes per local day with the manual part shown separately. Days
 * without sessions are returned with 0 (AC-FR-080-2), and a day's `minutes` is exactly
 * `timerMinutes` plus `manualMinutes` (AC-FR-088-1).
 */
export function dailyFromSeconds(
  rows: readonly DaySecondsRow[],
  range: StatsRange,
  totalSeconds: number,
): StatsDaily {
  const totalMinutes = Math.floor(totalSeconds / 60);
  const perDay = apportionMinutes(
    rows.map((row) => row.seconds),
    totalMinutes,
  );
  const byDate = new Map<LocalDate, StatsDay>();
  rows.forEach((row, index) => {
    const minutes = perDay[index] ?? 0;
    const split = apportionMinutes([row.manual_seconds, row.timer_seconds], minutes);
    byDate.set(row.date, {
      date: row.date,
      minutes,
      timerMinutes: split[1] ?? 0,
      manualMinutes: split[0] ?? 0,
    });
  });

  const days = eachDay(range.from, range.to).map(
    (date): StatsDay =>
      byDate.get(date) ?? { date, minutes: 0, timerMinutes: 0, manualMinutes: 0 },
  );
  return {
    from: range.from,
    to: range.to,
    days,
    totalMinutes: days.reduce((sum, day) => sum + day.minutes, 0),
  };
}

/** STAT-01 (FR-080, FR-088). A day with no sessions is present with 0 minutes. */
export async function getDailyTotals(
  database: Queryable,
  userId: string,
  range: StatsRange,
): Promise<StatsDaily> {
  const { rows, totalSeconds } = await readDaySeconds(database, userId, range);
  return dailyFromSeconds(rows, range, totalSeconds);
}

/**
 * FR-087: how many distinct local days carry recorded study data, capped at `limit`. The
 * statistics page shows its empty state below three, whatever range is selected, so a
 * quiet recent range cannot hide a real history.
 */
export async function getRecordedDays(
  database: Queryable,
  userId: string,
  limit: number,
): Promise<number> {
  const rows = await database.query<{ days: number }>(
    `SELECT count(*)::int AS days FROM (
       SELECT d.local_date
       FROM study_session_days d
       WHERE d.user_id = $1
       GROUP BY d.local_date
       LIMIT $2
     ) recorded`,
    [userId, limit],
  );
  return rows[0]?.days ?? 0;
}

/**
 * FR-081: minutes per Monday-start week, zero-filled, with a first or last week that
 * reaches outside the range marked partial. The rows are sums of the same day minutes the
 * daily view shows, so the two totals always agree (AC-FR-081-3, AC-FR-081-4).
 */
export function weeklyFromDays(days: readonly StatsDay[], range: StatsRange): StatsWeekly {
  const byWeek = new Map<LocalDate, number>();
  for (const day of days) {
    const key = mondayOf(day.date);
    byWeek.set(key, (byWeek.get(key) ?? 0) + day.minutes);
  }
  const weeks: StatsWeek[] = [];
  const last = mondayOf(range.to);
  for (let weekStart = mondayOf(range.from); weekStart <= last; weekStart = addDays(weekStart, 7)) {
    weeks.push({
      weekStart,
      minutes: byWeek.get(weekStart) ?? 0,
      partial: weekStart < range.from || addDays(weekStart, 6) > range.to,
    });
  }
  return {
    from: range.from,
    to: range.to,
    weeks,
    totalMinutes: weeks.reduce((sum, week) => sum + week.minutes, 0),
  };
}

/** STAT-02 (FR-081). */
export async function getWeeklyTotals(
  database: Queryable,
  userId: string,
  range: StatsRange,
): Promise<StatsWeekly> {
  const daily = await getDailyTotals(database, userId, range);
  return weeklyFromDays(daily.days, range);
}

/**
 * FR-082: minutes per calendar month, zero-filled, with the month in progress labelled
 * `current` and showing minutes to date (AC-FR-082-3). Sums the same day minutes, so the
 * months reconcile with the daily view.
 */
export function monthlyFromDays(
  days: readonly StatsDay[],
  range: StatsRange,
  currentMonth: string,
): StatsMonthly {
  const byMonth = new Map<string, number>();
  for (const day of days) {
    const key = monthOf(day.date);
    byMonth.set(key, (byMonth.get(key) ?? 0) + day.minutes);
  }
  const months: StatsMonth[] = [];
  const last = monthOf(range.to);
  for (let month = monthOf(range.from); month <= last; month = nextMonth(month)) {
    months.push({
      month,
      minutes: byMonth.get(month) ?? 0,
      current: month === currentMonth,
    });
  }
  return {
    from: range.from,
    to: range.to,
    months,
    totalMinutes: months.reduce((sum, month) => sum + month.minutes, 0),
  };
}

/** STAT-03 (FR-082). */
export async function getMonthlyTotals(
  database: Queryable,
  userId: string,
  range: StatsRange,
  context: StatsContext,
): Promise<StatsMonthly> {
  const daily = await getDailyTotals(database, userId, range);
  const today = localDateOf(context.now, context.timezone, context.rolloverHour);
  return monthlyFromDays(daily.days, range, monthOf(today));
}

async function readSubjectSeconds(
  database: Queryable,
  userId: string,
  range: StatsRange,
): Promise<SubjectSecondsRow[]> {
  return database.query<SubjectSecondsRow>(
    `SELECT d.subject_id, subj.name, (subj.archived_at IS NOT NULL) AS archived,
            sum(d.seconds)::int AS seconds
     FROM study_session_days d
     JOIN subjects subj ON subj.id = d.subject_id
     WHERE d.user_id = $1 AND d.local_date >= $2 AND d.local_date <= $3
     GROUP BY d.subject_id, subj.name, subj.archived_at
     ORDER BY sum(d.seconds) DESC, subj.name`,
    [userId, range.from, range.to],
  );
}

/**
 * FR-083: minutes per subject with a whole-percent share. Archived subjects stay in the
 * list with `archived: true`, so the UI can label them "(archived)" (AC-FR-083-2,
 * BR-029, EC-007). The share is 0 when the range has no minutes.
 */
export function subjectRowsFromSeconds(
  rows: readonly SubjectSecondsRow[],
  range: StatsRange,
): StatsBySubject {
  const totalMinutes = Math.floor(rows.reduce((sum, row) => sum + row.seconds, 0) / 60);
  const perSubject = apportionMinutes(
    rows.map((row) => row.seconds),
    totalMinutes,
  );
  const percents = percentShares(perSubject);
  const subjects = rows.map((row, index): StatsSubjectRow => ({
    subjectId: row.subject_id,
    name: row.name,
    archived: row.archived,
    minutes: perSubject[index] ?? 0,
    percent: percents[index] ?? 0,
  }));
  return { from: range.from, to: range.to, subjects, totalMinutes };
}

/** STAT-04 (FR-083). */
export async function getTotalsBySubject(
  database: Queryable,
  userId: string,
  range: StatsRange,
): Promise<StatsBySubject> {
  const rows = await readSubjectSeconds(database, userId, range);
  return subjectRowsFromSeconds(rows, range);
}

interface GoalHistoryRow {
  effective_from: string;
  target_minutes: number;
}

async function readGoalHistory(
  database: Queryable,
  userId: string,
): Promise<DailyGoal[]> {
  const rows = await database.query<GoalHistoryRow>(
    `SELECT effective_from::text, target_minutes
     FROM daily_goal_history
     WHERE user_id = $1
     ORDER BY effective_from`,
    [userId],
  );
  return rows.map((row) => ({
    effectiveFrom: row.effective_from,
    targetMinutes: row.target_minutes,
  }));
}

/**
 * FR-084: days met out of eligible days. Each day is judged against the target in force
 * on it (BR-015, AC-FR-084-2). The window starts at the registration local date and ends
 * today, so days before the account existed and days that have not happened yet are both
 * outside the denominator (AC-FR-084-3). No eligible day answers `noData`, not 0 percent
 * (AC-FR-084-4).
 */
export function goalHitRateFromDays(
  days: readonly StatsDay[],
  history: readonly DailyGoal[],
  range: StatsRange,
  today: LocalDate,
): StatsGoalHitRate {
  const registration = history.reduce<LocalDate | null>(
    (earliest, goal) =>
      earliest === null || goal.effectiveFrom < earliest ? goal.effectiveFrom : earliest,
    null,
  );
  const start = registration !== null && registration > range.from ? registration : range.from;
  const end = today < range.to ? today : range.to;
  if (start > end) return { from: range.from, to: range.to, noData: true };

  const minutesByDate = new Map<LocalDate, number>(days.map((day) => [day.date, day.minutes]));
  let daysMet = 0;
  let daysTotal = 0;
  for (let date = start; date <= end; date = addDays(date, 1)) {
    daysTotal += 1;
    const target = targetForDay(history, date).targetMinutes;
    if ((minutesByDate.get(date) ?? 0) >= target) daysMet += 1;
  }
  if (daysTotal === 0) return { from: range.from, to: range.to, noData: true };
  return {
    from: range.from,
    to: range.to,
    daysMet,
    daysTotal,
    percent: Math.round((daysMet * 100) / daysTotal),
  };
}

/** STAT-05 (FR-084). */
export async function getGoalHitRate(
  database: Queryable,
  userId: string,
  range: StatsRange,
  context: StatsContext,
): Promise<StatsGoalHitRate> {
  const [daily, history] = await Promise.all([
    getDailyTotals(database, userId, range),
    readGoalHistory(database, userId),
  ]);
  const today = localDateOf(context.now, context.timezone, context.rolloverHour);
  return goalHitRateFromDays(daily.days, history, range, today);
}

/** One plan entry in the range: its own local date and planned minutes (FR-030). */
export interface PlanRow {
  id: string;
  subject_id: string;
  date: string;
  duration_min: number;
}

/** Seconds of the linked sessions that fall inside the range, per plan entry. */
export interface EntrySecondsRow {
  plan_entry_id: string;
  seconds: number;
}

/**
 * FR-085: planned and actual side by side per day, subject and plan entry, with the signed
 * variance (BR-002, BR-004). Planned comes from the plan entries' own local dates and
 * durations, actual from the day allocations; a missed entry still counts its planned
 * minutes (AC-FR-085-4) and a session without a plan link adds actual only
 * (AC-FR-085-3). The day and subject rows use the same apportioned minutes as the other
 * statistics views, so their actual totals reconcile with STAT-01 and STAT-04.
 */
export function plannedVsActualFromRows(input: {
  range: StatsRange;
  days: readonly StatsDay[];
  plans: readonly PlanRow[];
  subjects: readonly SubjectSecondsRow[];
  entrySeconds: readonly EntrySecondsRow[];
}): StatsPlannedVsActual {
  const { range, days, plans, subjects, entrySeconds } = input;

  const plannedByDay = new Map<LocalDate, number>();
  const plannedBySubject = new Map<string, number>();
  for (const plan of plans) {
    plannedByDay.set(plan.date, (plannedByDay.get(plan.date) ?? 0) + plan.duration_min);
    plannedBySubject.set(
      plan.subject_id,
      (plannedBySubject.get(plan.subject_id) ?? 0) + plan.duration_min,
    );
  }

  const actualByDay = new Map<LocalDate, number>(days.map((day) => [day.date, day.minutes]));
  const byDay: StatsPlannedDay[] = eachDay(range.from, range.to).map((date) => {
    const plannedMin = plannedByDay.get(date) ?? 0;
    const actualMin = actualByDay.get(date) ?? 0;
    return { date, plannedMin, actualMin, varianceMin: actualMin - plannedMin };
  });

  const totalMinutes = days.reduce((sum, day) => sum + day.minutes, 0);
  const actualPerSubject = apportionMinutes(
    subjects.map((row) => row.seconds),
    totalMinutes,
  );
  const subjectIds = new Set<string>([
    ...subjects.map((row) => row.subject_id),
    ...plans.map((plan) => plan.subject_id),
  ]);
  const bySubject: StatsPlannedSubject[] = [...subjectIds].map((subjectId) => {
    const index = subjects.findIndex((row) => row.subject_id === subjectId);
    const plannedMin = plannedBySubject.get(subjectId) ?? 0;
    const actualMin = index >= 0 ? (actualPerSubject[index] ?? 0) : 0;
    return { subjectId, plannedMin, actualMin, varianceMin: actualMin - plannedMin };
  });
  bySubject.sort(
    (left, right) => right.actualMin - left.actualMin || right.plannedMin - left.plannedMin,
  );

  const entriesById = new Map<string, number>();
  for (const row of entrySeconds) {
    entriesById.set(row.plan_entry_id, Math.floor(row.seconds / 60));
  }
  const byEntry: StatsPlannedEntry[] = plans.map((plan) => {
    const actualMin = entriesById.get(plan.id) ?? 0;
    return {
      planEntryId: plan.id,
      plannedMin: plan.duration_min,
      actualMin,
      varianceMin: actualMin - plan.duration_min,
    };
  });

  return { from: range.from, to: range.to, byDay, bySubject, byEntry, hasPlan: plans.length > 0 };
}

/** STAT-06 (FR-085). */
export async function getPlannedVsActual(
  database: Queryable,
  userId: string,
  range: StatsRange,
): Promise<StatsPlannedVsActual> {
  const [daily, plans, subjects, entrySeconds] = await Promise.all([
    getDailyTotals(database, userId, range),
    database.query<PlanRow>(
      `SELECT p.id, p.subject_id, p.local_date::text AS date, p.duration_min
       FROM plan_entries p
       WHERE p.user_id = $1 AND p.local_date >= $2 AND p.local_date <= $3
       ORDER BY p.local_date, p.starts_at, p.id`,
      [userId, range.from, range.to],
    ),
    readSubjectSeconds(database, userId, range),
    database.query<EntrySecondsRow>(
      `SELECT s.plan_entry_id, sum(d.seconds)::int AS seconds
       FROM study_session_days d
       JOIN study_sessions s ON s.id = d.session_id
       WHERE d.user_id = $1 AND d.local_date >= $2 AND d.local_date <= $3
         AND s.plan_entry_id IS NOT NULL
       GROUP BY s.plan_entry_id`,
      [userId, range.from, range.to],
    ),
  ]);
  return plannedVsActualFromRows({
    range,
    days: daily.days,
    plans,
    subjects,
    entrySeconds,
  });
}