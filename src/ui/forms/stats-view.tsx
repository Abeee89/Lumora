"use client";

/**
 * A-14 Statistics. One range control drives six independent reads (STAT-01..06); the view
 * tabs switch the totals chart between the daily, weekly and monthly shapes. Each section
 * keeps its own failure panel and its own chart skeleton, so one slow read never blanks the
 * page (ERR-SECTION, LOAD-CARD). Charts are lazily loaded; the numeric table under each one
 * is the authoritative reading (NFR-043).
 */
import dynamic from "next/dynamic";
import { useState } from "react";

import type {
  StatsBySubject,
  StatsDaily,
  StatsGoalHitRate,
  StatsMonthly,
  StatsPlannedVsActual,
  StatsWeekly,
} from "@/modules/analytics/public";

import { apiRequest, type ApiFailure, type ApiResult } from "../api-client";
import { Button, ErrorPanel, Label, Panel, SelectInput, TextInput } from "../control";
import { formatLocalDate } from "../format";
import { failureBody } from "./feedback";
import { formatMinutes, goalHitText, signedMinutes, subjectName } from "./stats-format";

const DailyTotalsChart = dynamic(() => import("./stats-charts").then((mod) => mod.DailyTotalsChart), {
  ssr: false,
  loading: () => <ChartSkeleton label="Loading the daily chart" />,
});
const WeeklyTotalsChart = dynamic(
  () => import("./stats-charts").then((mod) => mod.WeeklyTotalsChart),
  { ssr: false, loading: () => <ChartSkeleton label="Loading the weekly chart" /> },
);
const MonthlyTotalsChart = dynamic(
  () => import("./stats-charts").then((mod) => mod.MonthlyTotalsChart),
  { ssr: false, loading: () => <ChartSkeleton label="Loading the monthly chart" /> },
);
const PlannedChart = dynamic(() => import("./stats-charts").then((mod) => mod.PlannedChart), {
  ssr: false,
  loading: () => <ChartSkeleton label="Loading the planned chart" />,
});

export interface StatsRangeValues {
  from: string;
  to: string;
}

export interface StatsBundle {
  range: StatsRangeValues;
  daily: StatsDaily;
  weekly: StatsWeekly;
  monthly: StatsMonthly;
  subjects: StatsBySubject;
  goalRate: StatsGoalHitRate;
  planned: StatsPlannedVsActual;
}

type Preset = "7d" | "30d" | "thisMonth" | "3m" | "custom";
type View = "daily" | "weekly" | "monthly";

const PRESETS: readonly { value: Preset; label: string }[] = [
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "thisMonth", label: "This month" },
  { value: "3m", label: "Last 3 months" },
  { value: "custom", label: "Custom range" },
];

const VIEWS: readonly { value: View; label: string }[] = [
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
];

/** Plain UTC calendar arithmetic: the browser bundle never carries the zone library. */
function addDaysUtc(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  const moved = new Date(Date.UTC(year, month - 1, day + days));
  return moved.toISOString().slice(0, 10);
}

function addMonthsUtc(date: string, months: number): string {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), Math.min(day, lastDay)),
  )
    .toISOString()
    .slice(0, 10);
}

/** FR-086: stated as the limit or as the start-after-end rule, whichever failed. */
function rangeProblem(from: string, to: string, maxMonths: number): string | null {
  if (from === "" || to === "") return "Choose both a start and an end date.";
  if (from > to) return "Choose a start date on or before the end date.";
  if (to > addMonthsUtc(from, maxMonths)) {
    return `A range can span at most ${maxMonths} months. Choose a shorter range.`;
  }
  return null;
}

function presetRange(preset: Exclude<Preset, "custom">, today: string): StatsRangeValues {
  switch (preset) {
    case "7d":
      return { from: addDaysUtc(today, -6), to: today };
    case "thisMonth":
      return { from: `${today.slice(0, 7)}-01`, to: today };
    case "3m":
      return { from: addDaysUtc(addMonthsUtc(today, -3), 1), to: today };
    default:
      return { from: addDaysUtc(today, -29), to: today };
  }
}

function queryFor(range: StatsRangeValues): string {
  return `?from=${range.from}&to=${range.to}`;
}

interface Results {
  daily: ApiResult<StatsDaily>;
  weekly: ApiResult<StatsWeekly>;
  monthly: ApiResult<StatsMonthly>;
  subjects: ApiResult<StatsBySubject>;
  goalRate: ApiResult<StatsGoalHitRate>;
  planned: ApiResult<StatsPlannedVsActual>;
}

function ChartSkeleton({ label }: { label: string }) {
  return (
    <div aria-busy="true" className="space-y-2">
      <p role="status" className="sr-only">
        {label}
      </p>
      <div className="flex gap-2">
        <div aria-hidden="true" className="w-14 shrink-0" />
        <div aria-hidden="true" className="h-[240px] flex-1 rounded-card border border-line bg-sunken md:h-[320px]" />
      </div>
    </div>
  );
}

function SectionError({ failure, onRetry }: { failure: ApiFailure; onRetry: () => void }) {
  return (
    <ErrorPanel
      title="Statistics could not load"
      body={failureBody(failure)}
      requestId={failure.requestId}
      action={
        <Button variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      }
    />
  );
}

/**
 * A-14 numbers table. From 768 px it is a real table with a row header; below that each
 * row stacks as a definition pair, so no column is dropped or scrolled off screen.
 */
function NumbersTable({
  caption,
  columns,
  rows,
}: {
  caption: string;
  columns: readonly string[];
  rows: readonly { key: string; cells: readonly React.ReactNode[] }[];
}) {
  if (rows.length === 0) return <p className="text-sm text-ink-2">No rows in this range.</p>;
  return (
    <div tabIndex={0} role="group" aria-label={caption} className="max-h-[480px] overflow-auto rounded-card border border-line">
      <ul className="divide-y divide-line md:hidden">
        {rows.map((row) => (
          <li key={row.key} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-3 py-2 text-sm">
            <span className="font-medium text-ink">{row.cells[0]}</span>
            <span className="text-ink-2">
              {row.cells.slice(1).map((cell, index) => (
                <span key={index} className="ml-3 inline-block">
                  <span className="text-muted">{columns[index + 1]}: </span>
                  {cell}
                </span>
              ))}
            </span>
          </li>
        ))}
      </ul>
      <table className="hidden w-full text-sm md:table">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="bg-sunken text-left">
            {columns.map((column) => (
              <th key={column} scope="col" className="px-3 py-2 font-semibold text-ink-2">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className="border-t border-line">
              {row.cells.map((cell, index) =>
                index === 0 ? (
                  <th key={index} scope="row" className="px-3 py-2 text-left font-medium text-ink">
                    {cell}
                  </th>
                ) : (
                  <td key={index} className="px-3 py-2 text-right text-ink-2">
                    {cell}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function StatsView({
  initial,
  today,
  maxMonths,
}: {
  initial: StatsBundle;
  today: string;
  maxMonths: number;
}) {
  const [preset, setPreset] = useState<Preset>("30d");
  const [range, setRange] = useState<StatsRangeValues>(initial.range);
  const [customFrom, setCustomFrom] = useState(initial.range.from);
  const [customTo, setCustomTo] = useState(initial.range.to);
  const [rangeError, setRangeError] = useState<string | null>(null);
  const [view, setView] = useState<View>("daily");
  const [results, setResults] = useState<Results>({
    daily: { ok: true, data: initial.daily },
    weekly: { ok: true, data: initial.weekly },
    monthly: { ok: true, data: initial.monthly },
    subjects: { ok: true, data: initial.subjects },
    goalRate: { ok: true, data: initial.goalRate },
    planned: { ok: true, data: initial.planned },
  });
  const [loading, setLoading] = useState(false);

  const load = async (next: StatsRangeValues): Promise<void> => {
    setLoading(true);
    const query = queryFor(next);
    const [daily, weekly, monthly, subjects, goalRate, planned] = await Promise.all([
      apiRequest<StatsDaily>(`/api/app/stats/daily${query}`, { method: "GET" }),
      apiRequest<StatsWeekly>(`/api/app/stats/weekly${query}`, { method: "GET" }),
      apiRequest<StatsMonthly>(`/api/app/stats/monthly${query}`, { method: "GET" }),
      apiRequest<StatsBySubject>(`/api/app/stats/by-subject${query}`, { method: "GET" }),
      apiRequest<StatsGoalHitRate>(`/api/app/stats/goal-hit-rate${query}`, { method: "GET" }),
      apiRequest<StatsPlannedVsActual>(`/api/app/stats/planned-vs-actual${query}`, {
        method: "GET",
      }),
    ]);
    setResults({ daily, weekly, monthly, subjects, goalRate, planned });
    setRange(next);
    setLoading(false);
  };

  const choosePreset = (value: string): void => {
    const next = value as Preset;
    setPreset(next);
    setRangeError(null);
    if (next === "custom") {
      setCustomFrom(range.from);
      setCustomTo(range.to);
      return;
    }
    void load(presetRange(next, today));
  };

  const applyCustom = (): void => {
    const problem = rangeProblem(customFrom, customTo, maxMonths);
    setRangeError(problem);
    if (problem === null) void load({ from: customFrom, to: customTo });
  };

  const retry = (): void => void load(range);
  const showing = `Showing ${formatLocalDate(range.from)} to ${formatLocalDate(range.to)}`;

  return (
    <div className="space-y-6">
      <Panel className="space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <Label htmlFor="stats-preset">Range</Label>
            <SelectInput
              id="stats-preset"
              value={preset}
              onChange={choosePreset}
              options={PRESETS}
              invalid={rangeError !== null}
              describedBy={rangeError === null ? undefined : "stats-range-error"}
            />
          </div>
          {preset === "custom" && (
            <>
              <div className="space-y-1">
                <Label htmlFor="stats-from">From</Label>
                <TextInput
                  id="stats-from"
                  type="date"
                  value={customFrom}
                  onChange={setCustomFrom}
                  invalid={rangeError !== null}
                  describedBy={rangeError === null ? undefined : "stats-range-error"}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="stats-to">To</Label>
                <TextInput
                  id="stats-to"
                  type="date"
                  value={customTo}
                  onChange={setCustomTo}
                  invalid={rangeError !== null}
                  describedBy={rangeError === null ? undefined : "stats-range-error"}
                />
              </div>
              <Button variant="secondary" onClick={applyCustom}>
                Apply range
              </Button>
            </>
          )}
          <p className="text-sm text-ink-2">{showing}</p>
        </div>
        {rangeError !== null && (
          <p id="stats-range-error" role="alert" className="text-sm font-semibold text-error">
            {rangeError}
          </p>
        )}
        <p role="status" className="sr-only">
          {loading ? "Loading statistics" : showing}
        </p>
      </Panel>

      <section aria-labelledby="stats-totals" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="stats-totals" className="text-lg font-semibold text-ink">
            Study time
          </h2>
          <div role="group" aria-label="Totals view" className="flex gap-1">
            {VIEWS.map((option) => (
              <Button
                key={option.value}
                variant="secondary"
                pressed={view === option.value}
                onClick={() => setView(option.value)}
              >
                {option.label}
              </Button>
            ))}
          </div>
        </div>
        {loading ? (
          <ChartSkeleton label="Loading the totals chart" />
        ) : view === "daily" ? (
          results.daily.ok ? (
            <div className="space-y-3">
              <DailyTotalsChart
                days={results.daily.data.days}
                totalMinutes={results.daily.data.totalMinutes}
              />
              <NumbersTable
                caption="Minutes per day"
                columns={["Day", "Total", "Timer", "Manual"]}
                rows={results.daily.data.days.map((day) => ({
                  key: day.date,
                  cells: [
                    formatLocalDate(day.date),
                    formatMinutes(day.minutes),
                    formatMinutes(day.timerMinutes),
                    formatMinutes(day.manualMinutes),
                  ],
                }))}
              />
            </div>
          ) : (
            <SectionError failure={results.daily.failure} onRetry={retry} />
          )
        ) : view === "weekly" ? (
          results.weekly.ok ? (
            <div className="space-y-3">
              <WeeklyTotalsChart
                weeks={results.weekly.data.weeks}
                totalMinutes={results.weekly.data.totalMinutes}
              />
              <NumbersTable
                caption="Minutes per week"
                columns={["Week of", "Minutes", "Range"]}
                rows={results.weekly.data.weeks.map((week) => ({
                  key: week.weekStart,
                  cells: [
                    formatLocalDate(week.weekStart),
                    formatMinutes(week.minutes),
                    week.partial ? "partial week" : "full week",
                  ],
                }))}
              />
            </div>
          ) : (
            <SectionError failure={results.weekly.failure} onRetry={retry} />
          )
        ) : results.monthly.ok ? (
          <div className="space-y-3">
            <MonthlyTotalsChart
              months={results.monthly.data.months}
              totalMinutes={results.monthly.data.totalMinutes}
            />
            <NumbersTable
              caption="Minutes per month"
              columns={["Month", "Minutes", "Status"]}
              rows={results.monthly.data.months.map((month) => ({
                key: month.month,
                cells: [
                  formatLocalDate(`${month.month}-01`, { month: "long", year: "numeric" }),
                  formatMinutes(month.minutes),
                  month.current ? "current month" : "complete month",
                ],
              }))}
            />
          </div>
        ) : (
          <SectionError failure={results.monthly.failure} onRetry={retry} />
        )}
      </section>

      <section aria-labelledby="stats-subjects" className="space-y-3">
        <h2 id="stats-subjects" className="text-lg font-semibold text-ink">
          Time by subject
        </h2>
        {loading ? (
          <ChartSkeleton label="Loading the subject totals" />
        ) : !results.subjects.ok ? (
          <SectionError failure={results.subjects.failure} onRetry={retry} />
        ) : results.subjects.data.subjects.length === 0 ? (
          <p className="text-sm text-ink-2">No study time is recorded in this range.</p>
        ) : (
          <>
            <ul className="space-y-2">
              {results.subjects.data.subjects.map((subject) => (
                <li key={subject.subjectId} className="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-3 text-sm">
                  <span className="truncate text-ink">{subjectName(subject.name, subject.archived)}</span>
                  <span
                    aria-hidden="true"
                    className="h-3 rounded-sm bg-primary"
                    style={{ width: `${subject.percent}%` }}
                  />
                  <span className="text-ink-2">{subject.percent} percent</span>
                </li>
              ))}
            </ul>
            <NumbersTable
              caption="Minutes by subject"
              columns={["Subject", "Minutes", "Share"]}
              rows={results.subjects.data.subjects.map((subject) => ({
                key: subject.subjectId,
                cells: [
                  subjectName(subject.name, subject.archived),
                  formatMinutes(subject.minutes),
                  `${subject.percent} percent`,
                ],
              }))}
            />
          </>
        )}
      </section>

      <section aria-labelledby="stats-goal" className="space-y-2">
        <h2 id="stats-goal" className="text-lg font-semibold text-ink">
          Goal hit rate
        </h2>
        {loading ? (
          <p className="text-sm text-ink-2">Loading the goal hit rate...</p>
        ) : !results.goalRate.ok ? (
          <SectionError failure={results.goalRate.failure} onRetry={retry} />
        ) : "noData" in results.goalRate.data ? (
          <p className="text-sm text-ink-2">
            There is not yet enough data in this range. Days with study data and a goal in
            force are counted here.
          </p>
        ) : (
          <p className="text-sm text-ink-2">
            {goalHitText(
              results.goalRate.data.daysMet,
              results.goalRate.data.daysTotal,
              results.goalRate.data.percent,
            )}
          </p>
        )}
      </section>

      <section aria-labelledby="stats-planned" className="space-y-3">
        <h2 id="stats-planned" className="text-lg font-semibold text-ink">
          Planned versus actual
        </h2>
        {loading ? (
          <ChartSkeleton label="Loading the planned comparison" />
        ) : !results.planned.ok ? (
          <SectionError failure={results.planned.failure} onRetry={retry} />
        ) : !results.planned.data.hasPlan ? (
          <div className="space-y-3">
            <p className="text-sm text-ink-2">No planned time is recorded in this range.</p>
            <NumbersTable
              caption="Actual minutes per day"
              columns={["Day", "Actual"]}
              rows={results.planned.data.byDay
                .filter((day) => day.actualMin > 0)
                .map((day) => ({
                  key: day.date,
                  cells: [formatLocalDate(day.date), formatMinutes(day.actualMin)],
                }))}
            />
          </div>
        ) : (
          <div className="space-y-3">
            <PlannedChart byDay={results.planned.data.byDay} />
            <NumbersTable
              caption="Planned and actual minutes per day"
              columns={["Day", "Planned", "Actual", "Variance"]}
              rows={results.planned.data.byDay
                .filter((day) => day.plannedMin > 0 || day.actualMin > 0)
                .map((day) => ({
                  key: day.date,
                  cells: [
                    formatLocalDate(day.date),
                    formatMinutes(day.plannedMin),
                    formatMinutes(day.actualMin),
                    signedMinutes(day.varianceMin),
                  ],
                }))}
            />
            <NumbersTable
              caption="Planned and actual minutes per subject"
              columns={["Subject", "Planned", "Actual", "Variance"]}
              rows={results.planned.data.bySubject.map((row) => {
                const subject = results.subjects.ok
                  ? results.subjects.data.subjects.find((item) => item.subjectId === row.subjectId)
                  : undefined;
                return {
                  key: row.subjectId,
                  cells: [
                    subject === undefined ? "Subject" : subjectName(subject.name, subject.archived),
                    formatMinutes(row.plannedMin),
                    formatMinutes(row.actualMin),
                    signedMinutes(row.varianceMin),
                  ],
                };
              })}
            />
          </div>
        )}
      </section>
    </div>
  );
}