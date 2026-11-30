import type { ExamCountdown } from "@/modules/exams/public";
import type { GoalProgress } from "@/modules/goals/public";
import { sortKey, type Todo } from "@/modules/tasks/public";
import type { TimerState } from "@/modules/timer/public";

/**
 * A-2 has no module of its own: every figure comes from a module read, and only the wire
 * shape needs turning into copy. These helpers are pure so the ordering and text rules are
 * unit-tested without a browser.
 */

/**
 * FR-023: open to-dos due today and overdue share one card, highest priority first and the
 * earliest due date first within a priority. The two filters arrive as separate reads, so
 * the merge keeps the FR-095 key and drops a to-do that is in both groups once.
 */
export function mergeDueTodos(groups: readonly (readonly Todo[])[], limit: number): Todo[] {
  const byId = new Map<string, Todo>();
  for (const group of groups) {
    for (const todo of group) {
      if (!todo.done) byId.set(todo.id, todo);
    }
  }
  return [...byId.values()]
    .sort((left, right) => (sortKey(left) < sortKey(right) ? -1 : sortKey(left) > sortKey(right) ? 1 : 0))
    .slice(0, limit);
}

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

/** `12:30`, or `1:02:30` once the run passes an hour. */
export function clockText(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const rest = safe % 60;
  const pad = (value: number): string => String(value).padStart(2, "0");
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(rest)}` : `${minutes}:${pad(rest)}`;
}

/** A-2 exam strip: "12 days", "1 day" on the eve, "Today" on the day. */
export function countdownText(countdown: ExamCountdown): string {
  if (countdown.isToday) return "Today";
  const days = countdown.daysRemaining;
  return `${days} ${days === 1 ? "day" : "days"}`;
}