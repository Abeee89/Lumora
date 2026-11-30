import type { ExamCountdown } from "@/modules/exams/public";
import type { GoalProgress } from "@/modules/goals/public";
import type { TimerState } from "@/modules/timer/public";

/**
 * A-2 has no module of its own: every figure comes from a module read, and only the wire
 * shape needs turning into copy. These helpers are pure so the text and window rules are
 * unit-tested without a browser. The open to-do merge lives in dashboard-merge.ts because
 * the card refresh sorts in the browser as well as on the server.
 */

/** A-2: the arc is `role="img"`; its label carries the figure and the met state as text. */
export function goalArcLabel(progress: GoalProgress): string {
  const base = `Daily goal: ${progress.minutes} of ${progress.targetMinutes} minutes, ${progress.percent} percent`;
  return progress.goalMet ? `${base}, goal met` : base;
}

/**
 * FR-021: the card reads the same server-authoritative clock as A-3. A stopwatch counts the
 * measured focus up; a Pomodoro counts the current phase down.
 */
export function timerSeconds(timer: TimerState, nowMs: number): number {
  if (timer.mode === "stopwatch") {
    const live =
      timer.state === "paused" ? 0 : Math.max(0, (nowMs - Date.parse(timer.serverTime)) / 1000);
    return timer.segments.focusSeconds + live;
  }
  const anchor = timer.state === "paused" ? Date.parse(timer.serverTime) : nowMs;
  return Math.max(0, (Date.parse(timer.phaseEndsAt ?? timer.serverTime) - anchor) / 1000);
}

/** A-2 exam strip: "12 days", "1 day" on the eve, "Today" on the day. */
export function countdownText(countdown: ExamCountdown): string {
  if (countdown.isToday) return "Today";
  const days = countdown.daysRemaining;
  return `${days} ${days === 1 ? "day" : "days"}`;
}

/** A-2 last seven days: one day's stacked segments, already filtered to subjects with minutes. */
export interface WeekSubjectDay {
  subjectId: string;
  name: string;
  archived: boolean;
  minutes: number;
}

export interface WeekDay {
  date: string;
  rows: readonly WeekSubjectDay[];
}

/** The seven local dates A-2 charts, oldest first, from the same range the reads use. */
export function weekDatesOf(from: string, count: number): string[] {
  const start = Date.parse(`${from}T00:00:00Z`);
  const dates: string[] = [];
  for (let index = 0; index < count; index += 1) {
    dates.push(new Date(start + index * 86_400_000).toISOString().slice(0, 10));
  }
  return dates;
}

/** STAT-04 for one day answers every subject with minutes; the chart only draws the non-zero. */
export function weekDayRows(subjects: readonly WeekSubjectDay[]): WeekSubjectDay[] {
  return subjects
    .filter((row) => row.minutes > 0)
    .map((row) => ({
      subjectId: row.subjectId,
      name: row.name,
      archived: row.archived,
      minutes: row.minutes,
    }));
}

/** A-2 table and legend order: the week's minutes per subject, largest first, name as the tie-break. */
export function weekSubjectTotals(days: readonly WeekDay[]): WeekSubjectDay[] {
  const totals = new Map<string, WeekSubjectDay>();
  for (const day of days) {
    for (const row of day.rows) {
      const current = totals.get(row.subjectId);
      if (current === undefined) totals.set(row.subjectId, { ...row });
      else current.minutes += row.minutes;
    }
  }
  return [...totals.values()].sort((left, right) => {
    if (left.minutes !== right.minutes) return right.minutes - left.minutes;
    return left.name < right.name ? -1 : left.name > right.name ? 1 : 0;
  });
}

/** A-2 chart labels: "Mon 24" over a column and in the table head. */
export function dayLabel(date: string): string {
  const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
  const day = weekdays[new Date(`${date}T00:00:00Z`).getUTCDay()] ?? "";
  return `${day} ${Number(date.slice(8, 10))}`;
}