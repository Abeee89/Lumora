import { describe, expect, it } from "vitest";

import {
  addDays,
  addMonths,
  apportionMinutes,
  assertRange,
  dailyFromSeconds,
  eachDay,
  goalHitRateFromDays,
  mondayOf,
  monthlyFromDays,
  percentShares,
  plannedVsActualFromRows,
  resolveRange,
  subjectRowsFromSeconds,
  weeklyFromDays,
  type DaySecondsRow,
  type StatsContext,
  type StatsDay,
} from "@/modules/analytics/public";
import { AppError } from "@/kernel/errors";

/**
 * The pure reads of the Statistics module, pinned without a database: the 24-month range
 * rule (FR-086), Monday weeks and zero-filled months (FR-081, FR-082), the manual split
 * (FR-088), whole percents that sum to 100 (AC-FR-083-4), the goal-hit window (FR-084) and
 * the signed planned-versus-actual variance (FR-085).
 */

const context = (iso: string): StatsContext => ({
  now: new Date(iso),
  timezone: "UTC",
  rolloverHour: 0,
});

const day = (date: string, minutes: number): StatsDay => ({
  date,
  minutes,
  timerMinutes: minutes,
  manualMinutes: 0,
});

const secondsRow = (input: Partial<DaySecondsRow> & { date: string }): DaySecondsRow => ({
  seconds: 0,
  timer_seconds: 0,
  manual_seconds: 0,
  ...input,
});

describe("range arithmetic (FR-086)", () => {
  it("adds days across a month and a year boundary", () => {
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-11-01", -1)).toBe("2026-10-31");
    expect(addDays("2024-02-28", 1)).toBe("2024-02-29");
  });

  it("clamps the day when the target month is shorter", () => {
    expect(addMonths("2024-01-31", 1)).toBe("2024-02-29");
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2024-02-29", 24)).toBe("2026-02-28");
    expect(addMonths("2026-11-29", -3)).toBe("2026-08-29");
  });

  it("builds each day of a leap-February range inclusively", () => {
    expect(eachDay("2024-02-01", "2024-02-29")).toHaveLength(29);
    expect(eachDay("2026-03-01", "2026-03-01")).toEqual(["2026-03-01"]);
  });

  it("accepts exactly 24 months and rejects one day more (AC-FR-086-2, AC-FR-086-3)", () => {
    expect(() => assertRange("2024-01-01", "2026-01-01")).not.toThrow();
    expect(() => assertRange("2024-01-01", "2026-01-02")).toThrow(AppError);
    expect(() => assertRange("2024-02-29", "2026-02-28")).not.toThrow();
    expect(() => assertRange("2024-02-29", "2026-03-01")).toThrow(AppError);
  });

  it("names the failed rule in the error details", () => {
    try {
      assertRange("2026-01-02", "2026-01-01");
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe("invalid_date_range");
      expect((error as AppError).details).toEqual({ reason: "order" });
    }
    try {
      assertRange("2024-01-01", "2026-01-02");
      expect.unreachable();
    } catch (error) {
      expect((error as AppError).details).toEqual({ reason: "span", maxMonths: 24 });
    }
  });

  it("defaults to the last 30 local days ending today", () => {
    const range = resolveRange({}, context("2026-11-29T12:00:00.000Z"));
    expect(range).toEqual({ from: "2026-10-31", to: "2026-11-29" });
    expect(eachDay(range.from, range.to)).toHaveLength(30);
  });

  it("honours an explicit to and derives from from it", () => {
    const range = resolveRange({ to: "2026-06-15" }, context("2026-11-29T12:00:00.000Z"));
    expect(range).toEqual({ from: "2026-05-17", to: "2026-06-15" });
  });

  it("uses the profile zone for today, not UTC", () => {
    const range = resolveRange(
      {},
      { now: new Date("2026-11-29T23:30:00.000Z"), timezone: "Pacific/Auckland", rolloverHour: 0 },
    );
    expect(range.to).toBe("2026-11-30");
  });
});

describe("week and month buckets (FR-081, FR-082)", () => {
  it("puts Sunday in the Monday-start week that began six days earlier", () => {
    expect(mondayOf("2026-11-15")).toBe("2026-11-09");
    expect(mondayOf("2026-11-09")).toBe("2026-11-09");
    expect(mondayOf("2026-11-01")).toBe("2026-10-26");
  });

  it("sums Monday and Sunday of one week into that week (AC-FR-081-1)", () => {
    const weekly = weeklyFromDays([day("2026-11-09", 60), day("2026-11-15", 30)], {
      from: "2026-11-09",
      to: "2026-11-15",
    });
    expect(weekly.weeks).toEqual([{ weekStart: "2026-11-09", minutes: 90, partial: false }]);
    expect(weekly.totalMinutes).toBe(90);
  });

  it("marks the first and last week partial when the range cuts them (AC-FR-081-2)", () => {
    const weekly = weeklyFromDays([day("2026-11-04", 20), day("2026-11-17", 40)], {
      from: "2026-11-04",
      to: "2026-11-17",
    });
    expect(weekly.weeks.map((week) => [week.weekStart, week.partial])).toEqual([
      ["2026-11-02", true],
      ["2026-11-09", false],
      ["2026-11-16", true],
    ]);
    expect(weekly.totalMinutes).toBe(60);
  });

  it("zero-fills every month of a 24-month range with 24 rows (AC-FR-082-4)", () => {
    const monthly = monthlyFromDays([day("2024-03-10", 1200)], {
      from: "2024-01-01",
      to: "2025-12-31",
    }, "2026-11");
    expect(monthly.months).toHaveLength(24);
    expect(monthly.months[0]).toEqual({ month: "2024-01", minutes: 0, current: false });
    expect(monthly.months[2]).toEqual({ month: "2024-03", minutes: 1200, current: false });
    expect(monthly.totalMinutes).toBe(1200);
  });

  it("marks only the month in progress as current (AC-FR-082-3)", () => {
    const monthly = monthlyFromDays([day("2026-11-10", 90)], {
      from: "2026-10-01",
      to: "2026-12-31",
    }, "2026-11");
    expect(monthly.months.map((month) => month.current)).toEqual([false, true, false]);
  });
});

describe("whole minutes and shares", () => {
  it("sums a partition to the range total even when seconds leave remainders", () => {
    expect(apportionMinutes([2400, 2100], 75)).toEqual([40, 35]);
    expect(apportionMinutes([90, 90], 3)).toEqual([2, 1]);
    expect(apportionMinutes([600, 90], 11)).toEqual([10, 1]);
    expect(apportionMinutes([], 0)).toEqual([]);
  });

  it("keeps whole minutes exact and above every remainder", () => {
    // 60 minutes of whole minutes plus one 30-second row: the remainder row gains nothing.
    expect(apportionMinutes([3600, 30], 60)).toEqual([60, 0]);
    expect(apportionMinutes([3600, 3600, 30], 120)).toEqual([60, 60, 0]);
  });

  it("gives whole percents that sum to exactly 100 (AC-FR-083-1, AC-FR-083-4)", () => {
    expect(percentShares([120, 60])).toEqual([67, 33]);
    expect(percentShares([1, 1, 1])).toEqual([34, 33, 33]);
    expect(percentShares([60])).toEqual([100]);
    expect(percentShares([0, 0])).toEqual([0, 0]);
    const shares = percentShares([137, 88, 41, 9]);
    expect(shares.reduce((sum, value) => sum + value, 0)).toBe(100);
  });
});

describe("daily totals (FR-080, FR-088)", () => {
  it("zero-fills the range and splits manual from timer (AC-FR-080-2, AC-FR-088-1)", () => {
    const daily = dailyFromSeconds(
      [
        secondsRow({ date: "2026-11-01", seconds: 5400, timer_seconds: 3600, manual_seconds: 1800 }),
        secondsRow({ date: "2026-11-03", seconds: 600, manual_seconds: 600 }),
      ],
      { from: "2026-11-01", to: "2026-11-03" },
      6000,
    );
    expect(daily.days).toEqual([
      { date: "2026-11-01", minutes: 90, timerMinutes: 60, manualMinutes: 30 },
      { date: "2026-11-02", minutes: 0, timerMinutes: 0, manualMinutes: 0 },
      { date: "2026-11-03", minutes: 10, timerMinutes: 0, manualMinutes: 10 },
    ]);
    expect(daily.totalMinutes).toBe(100);
    expect(daily.days.every((entry) => entry.timerMinutes + entry.manualMinutes === entry.minutes)).toBe(true);
  });

  it("keeps a 40 and a 35 minute session on one day at 75 minutes (AC-FR-080-1)", () => {
    const daily = dailyFromSeconds(
      [secondsRow({ date: "2026-11-01", seconds: 4500, timer_seconds: 4500 })],
      { from: "2026-11-01", to: "2026-11-01" },
      4500,
    );
    expect(daily.days[0]?.minutes).toBe(75);
    expect(daily.totalMinutes).toBe(75);
  });
});

describe("subject shares (FR-083)", () => {
  it("labels archived subjects and sums the rows to the total (AC-FR-083-2, AC-FR-083-4)", () => {
    const bySubject = subjectRowsFromSeconds(
      [
        { subject_id: "s1", name: "Maths", archived: false, seconds: 7200 },
        { subject_id: "s2", name: "History", archived: true, seconds: 3600 },
      ],
      { from: "2026-11-01", to: "2026-11-30" },
    );
    expect(bySubject.subjects).toEqual([
      { subjectId: "s1", name: "Maths", archived: false, minutes: 120, percent: 67 },
      { subjectId: "s2", name: "History", archived: true, minutes: 60, percent: 33 },
    ]);
    expect(bySubject.totalMinutes).toBe(180);
  });
});

describe("goal hit rate (FR-084)", () => {
  const history = [{ effectiveFrom: "2026-01-01", targetMinutes: 120 }];
  const metDays = (dates: readonly string[], target: number): StatsDay[] =>
    dates.map((date) => day(date, target));

  it("counts 5 of 7 days as 71 percent (AC-FR-084-1)", () => {
    const days = metDays(
      ["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05"],
      120,
    );
    const rate = goalHitRateFromDays(days, history, { from: "2026-11-01", to: "2026-11-07" }, "2026-11-07");
    expect(rate).toMatchObject({ daysMet: 5, daysTotal: 7, percent: 71 });
  });

  it("judges each day against the target in force on it (AC-FR-084-2)", () => {
    const changed = [
      { effectiveFrom: "2026-01-01", targetMinutes: 120 },
      { effectiveFrom: "2026-11-04", targetMinutes: 60 },
    ];
    const days = [
      day("2026-11-01", 100),
      day("2026-11-02", 100),
      day("2026-11-03", 119),
      day("2026-11-04", 70),
      day("2026-11-05", 60),
      day("2026-11-06", 59),
      day("2026-11-07", 61),
    ];
    const rate = goalHitRateFromDays(days, changed, { from: "2026-11-01", to: "2026-11-07" }, "2026-11-07");
    // Days 1 to 3 are under 120; days 4, 5 and 7 reach the new 60.
    expect(rate).toMatchObject({ daysMet: 3, daysTotal: 7, percent: 43 });
  });

  it("excludes days before the account existed (AC-FR-084-3)", () => {
    const late = [{ effectiveFrom: "2026-11-05", targetMinutes: 120 }];
    const rate = goalHitRateFromDays([], late, { from: "2026-11-01", to: "2026-11-06" }, "2026-11-06");
    expect(rate).toMatchObject({ daysMet: 0, daysTotal: 2 });
  });

  it("excludes days that have not happened yet", () => {
    const rate = goalHitRateFromDays([], history, { from: "2026-11-01", to: "2026-11-30" }, "2026-11-03");
    expect(rate).toMatchObject({ daysMet: 0, daysTotal: 3 });
  });

  it("answers noData instead of 0 percent with no eligible day (AC-FR-084-4)", () => {
    const late = [{ effectiveFrom: "2026-12-01", targetMinutes: 120 }];
    expect(goalHitRateFromDays([], late, { from: "2026-11-01", to: "2026-11-30" }, "2026-11-30")).toEqual({
      from: "2026-11-01",
      to: "2026-11-30",
      noData: true,
    });
  });

  it("counts a missed eligible day in the denominator without a penalty (EC-004)", () => {
    const rate = goalHitRateFromDays([day("2026-11-01", 119)], history, {
      from: "2026-11-01",
      to: "2026-11-02",
    }, "2026-11-02");
    expect(rate).toMatchObject({ daysMet: 0, daysTotal: 2, percent: 0 });
  });
});

describe("planned versus actual (FR-085)", () => {
  const input = {
    range: { from: "2026-11-01", to: "2026-11-02" },
    days: [day("2026-11-01", 170), day("2026-11-02", 0)],
    plans: [
      { id: "p1", subject_id: "s1", date: "2026-11-01", duration_min: 120 },
      { id: "p2", subject_id: "s2", date: "2026-11-01", duration_min: 60 },
    ],
    subjects: [
      { subject_id: "s1", name: "Maths", archived: false, seconds: 5400 },
      { subject_id: "s2", name: "History", archived: false, seconds: 4800 },
    ],
    entrySeconds: [{ plan_entry_id: "p1", seconds: 5400 }],
  };

  it("shows the signed variance per day and per subject (AC-FR-085-1, AC-FR-085-2)", () => {
    const comparison = plannedVsActualFromRows(input);
    expect(comparison.byDay).toEqual([
      { date: "2026-11-01", plannedMin: 180, actualMin: 170, varianceMin: -10 },
      { date: "2026-11-02", plannedMin: 0, actualMin: 0, varianceMin: 0 },
    ]);
    expect(comparison.bySubject).toEqual([
      { subjectId: "s1", plannedMin: 120, actualMin: 90, varianceMin: -30 },
      { subjectId: "s2", plannedMin: 60, actualMin: 80, varianceMin: 20 },
    ]);
    expect(comparison.hasPlan).toBe(true);
  });

  it("counts an entry's own minutes and a session without a link (AC-FR-085-3, AC-FR-085-4)", () => {
    const comparison = plannedVsActualFromRows(input);
    expect(comparison.byEntry).toEqual([
      { planEntryId: "p1", plannedMin: 120, actualMin: 90, varianceMin: -30 },
      { planEntryId: "p2", plannedMin: 60, actualMin: 0, varianceMin: -60 },
    ]);
  });

  it("reports hasPlan false and keeps actual only when the range holds no plan", () => {
    const comparison = plannedVsActualFromRows({ ...input, plans: [], entrySeconds: [] });
    expect(comparison.hasPlan).toBe(false);
    expect(comparison.byEntry).toEqual([]);
    expect(comparison.bySubject).toEqual([
      { subjectId: "s1", plannedMin: 0, actualMin: 90, varianceMin: 90 },
      { subjectId: "s2", plannedMin: 0, actualMin: 80, varianceMin: 80 },
    ]);
    expect(comparison.byDay[0]?.actualMin).toBe(170);
  });
});