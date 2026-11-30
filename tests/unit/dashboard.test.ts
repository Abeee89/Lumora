import { describe, expect, it } from "vitest";

import type { GoalProgress } from "@/modules/goals/public";
import type { Todo } from "@/modules/tasks/public";
import type { TimerState } from "@/modules/timer/public";
import { countdownText, goalArcLabel, mergeDueTodos, timerSeconds } from "@/ui/forms/dashboard-format";

/**
 * MILESTONES M13 acceptance for the A-2 composition: FR-020 (the goal figure and its
 * label), FR-021 (elapsed time from the server clock), FR-023 (the to-do merge) and
 * FR-024's countdown text. The cards render these helpers; the endpoints behind them are
 * covered in tests/integration/dashboard.test.ts.
 */

function todo(overrides: Partial<Todo> & { id: string }): Todo {
  return {
    title: overrides.id,
    subjectId: null,
    topicId: null,
    dueDate: null,
    priority: "medium",
    done: false,
    completedAt: null,
    overdue: false,
    version: 1,
    createdAt: "2026-11-01T09:00:00.000Z",
    updatedAt: "2026-11-01T09:00:00.000Z",
    ...overrides,
  };
}

function timer(overrides: Partial<TimerState> = {}): TimerState {
  return {
    id: "run-1",
    state: "running",
    mode: "stopwatch",
    subjectId: "subject-1",
    topicId: null,
    planEntryId: null,
    phase: null,
    phaseEndsAt: null,
    cycleIndex: 0,
    pomodorosCompleted: 0,
    focusMin: 25,
    breakMin: 5,
    longBreakMin: 15,
    cyclesBeforeLongBreak: 4,
    startedAt: "2026-11-30T10:00:00.000Z",
    segments: { count: 1, openSegmentStartedAt: "2026-11-30T10:00:00.000Z", focusSeconds: 0 },
    lastHeartbeatAt: "2026-11-30T10:00:00.000Z",
    serverTime: "2026-11-30T10:00:00.000Z",
    version: 1,
    ...overrides,
  };
}

function progress(overrides: Partial<GoalProgress> = {}): GoalProgress {
  return {
    date: "2026-11-30",
    minutes: 45,
    targetMinutes: 120,
    percent: 38,
    goalMet: false,
    subjects: [],
    ...overrides,
  };
}

describe("mergeDueTodos (FR-023)", () => {
  it("keeps the FR-095 order: priority first, then the earliest due date", () => {
    const merged = mergeDueTodos(
      [
        [
          todo({ id: "medium", priority: "medium", dueDate: "2026-11-30" }),
          todo({ id: "high", priority: "high", dueDate: "2026-11-30" }),
        ],
        [
          todo({ id: "overdue-low", priority: "low", dueDate: "2026-11-20", overdue: true }),
          todo({ id: "overdue-high", priority: "high", dueDate: "2026-11-25", overdue: true }),
        ],
      ],
      20,
    );
    expect(merged.map((row) => row.id)).toEqual(["overdue-high", "high", "medium", "overdue-low"]);
    expect(merged[0]?.overdue).toBe(true);
  });

  it("keeps a to-do that both queries returned once", () => {
    const shared = todo({ id: "shared", priority: "high", overdue: true });
    const merged = mergeDueTodos([[shared], [shared, todo({ id: "other" })]], 20);
    expect(merged.map((row) => row.id)).toEqual(["shared", "other"]);
  });

  it("drops a to-do completed after the read and honours the row limit", () => {
    const merged = mergeDueTodos(
      [
        [
          todo({ id: "done", done: true, completedAt: "2026-11-30T10:00:00.000Z" }),
          todo({ id: "a", priority: "high" }),
          todo({ id: "b" }),
          todo({ id: "c", priority: "low" }),
        ],
      ],
      2,
    );
    expect(merged.map((row) => row.id)).toEqual(["a", "b"]);
  });
});

describe("goalArcLabel (FR-020)", () => {
  it("states the figure and says when the goal is met", () => {
    expect(goalArcLabel(progress())).toBe("Daily goal: 45 of 120 minutes, 38 percent");
    expect(goalArcLabel(progress({ minutes: 120, percent: 100, goalMet: true }))).toBe(
      "Daily goal: 120 of 120 minutes, 100 percent, goal met",
    );
  });
});

describe("timerSeconds (FR-021)", () => {
  const now = Date.parse("2026-11-30T10:10:00.000Z");

  it("counts a running stopwatch up from the measured focus", () => {
    expect(timerSeconds(timer(), now)).toBe(600);
    expect(timerSeconds(timer({ segments: { count: 2, openSegmentStartedAt: null, focusSeconds: 300 } }), now)).toBe(
      900,
    );
  });

  it("freezes a paused stopwatch at the pause instant", () => {
    const paused = timer({
      state: "paused",
      segments: { count: 1, openSegmentStartedAt: null, focusSeconds: 120 },
      serverTime: "2026-11-30T10:05:00.000Z",
    });
    expect(timerSeconds(paused, now)).toBe(120);
  });

  it("counts a Pomodoro phase down and never below zero", () => {
    const focus = timer({ mode: "pomodoro", phase: "focus", phaseEndsAt: "2026-11-30T10:25:00.000Z" });
    expect(timerSeconds(focus, now)).toBe(900);

    const behind = timer({ mode: "pomodoro", phase: "focus", phaseEndsAt: "2026-11-30T10:05:00.000Z" });
    expect(timerSeconds(behind, now)).toBe(0);

    const pausedBreak = timer({
      state: "paused",
      mode: "pomodoro",
      phase: "break",
      phaseEndsAt: "2026-11-30T10:20:00.000Z",
      serverTime: "2026-11-30T10:14:00.000Z",
    });
    expect(timerSeconds(pausedBreak, now)).toBe(360);
  });
});

describe("countdownText (A-2 exam strip)", () => {
  it("reads Today on the day and N days otherwise", () => {
    expect(countdownText({ daysRemaining: 0, isToday: true })).toBe("Today");
    expect(countdownText({ daysRemaining: 1, isToday: false })).toBe("1 day");
    expect(countdownText({ daysRemaining: 12, isToday: false })).toBe("12 days");
  });
});
