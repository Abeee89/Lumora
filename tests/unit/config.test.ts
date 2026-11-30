import { describe, expect, it } from "vitest";

import { config } from "@/kernel/config";

describe("config (NFR-062)", () => {
  it("holds the documented defaults", () => {
    expect(config.goal.defaultMinutes).toBe(120); // BR-013
    expect(config.session.minimumMinutes).toBe(1); // BR-008
    expect(config.timer.focusMinutes).toBe(25); // BR-009
    expect(config.timer.breakMinutes).toBe(5);
    expect(config.timer.longBreakMinutes).toBe(15);
    expect(config.timer.cyclesBeforeLongBreak).toBe(4);
    expect(config.timer.idleCloseMinutes).toBe(30); // BR-006
    expect(config.auth.passwordMinLength).toBe(10); // NFR-011
    expect(config.auth.lockoutFailureThreshold).toBe(5); // NFR-012
    expect(config.auth.sessionLifetimeDays).toBe(30); // NFR-013
    expect(config.notes.titleMaxLength).toBe(200); // AC-FR-100-2
    expect(config.notes.bodyMaxLength).toBe(100_000); // AC-FR-100-4
    expect(config.notes.pageSize).toBeLessThanOrEqual(config.notes.maxPageSize); // NOTE-01
    expect(config.statistics.maxRangeMonths).toBe(24); // FR-086
    expect(config.statistics.defaultRangeDays).toBe(30); // STAT-01
    expect(config.statistics.emptyStateMinDays).toBe(3); // FR-087
    expect(config.statistics.performanceBudgetMs).toBeLessThanOrEqual(1000); // NFR-072
    expect(config.dashboard.planEntries).toBe(3); // FR-022
    expect(config.dashboard.upcomingExams).toBe(3); // FR-022
    expect(config.dashboard.todos).toBe(20); // FR-023
    expect(config.dashboard.weekDays).toBe(7); // FR-024
  });

  it("keeps every range ordered", () => {
    expect(config.goal.minMinutes).toBeLessThan(config.goal.defaultMinutes);
    expect(config.goal.defaultMinutes).toBeLessThan(config.goal.maxMinutes);
    expect(config.plan.minDurationMinutes).toBeLessThan(config.plan.maxDurationMinutes);
    expect(config.session.manualMinMinutes).toBeLessThan(config.session.manualMaxMinutes);
  });
});