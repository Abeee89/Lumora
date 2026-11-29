"use client";

/**
 * A-14 chart components, lazily loaded by the statistics view. Each one is a `figure` with
 * a `figcaption` summary and a plot whose marks carry a native `title`; the numeric table
 * under it stays the authoritative reading, so no value is carried by colour or pattern
 * alone (NFR-043). Hatch and outlines are plain CSS: no chart library is loaded.
 */
import type {
  StatsDay,
  StatsMonth,
  StatsPlannedDay,
  StatsWeek,
} from "@/modules/analytics/public";

import { formatLocalDate } from "../format";
import { axisMinutes, formatMinutes } from "./stats-format";

const HATCH =
  "[background-image:repeating-linear-gradient(45deg,var(--color-primary)_0_1px,transparent_1px_4px)]";
const HATCH_LINE = `border border-line-strong bg-surface ${HATCH}`;

function shortDate(date: string): string {
  return formatLocalDate(date, { day: "numeric", month: "short" });
}

/** Three x labels at most: the ends and the middle, so narrow widths never collide. */
function dateTicks(dates: readonly string[]): { left: string; middle: string; right: string } {
  const first = dates[0];
  const last = dates[dates.length - 1];
  const middleDate = dates[Math.floor((dates.length - 1) / 2)] ?? first ?? "";
  const left = first === undefined ? "" : shortDate(first);
  const right = last === undefined ? "" : shortDate(last);
  const middle = shortDate(middleDate);
  return { left, middle: middle === left || middle === right ? "" : middle, right };
}

function Plot({ max, children }: { max: number; children: React.ReactNode }) {
  return (
    <div className="flex gap-2">
      <div
        aria-hidden="true"
        className="flex w-14 shrink-0 flex-col justify-between text-right text-xs text-muted"
      >
        <span>{axisMinutes(max)}</span>
        <span>{axisMinutes(Math.round(max / 2))}</span>
        <span>0 min</span>
      </div>
      <div className="relative h-[240px] flex-1 border-b border-line md:h-[320px]">
        <div aria-hidden="true" className="absolute inset-x-0 top-0 border-t border-line/50" />
        <div aria-hidden="true" className="absolute inset-x-0 top-1/2 border-t border-line/50" />
        <div className="absolute inset-0 flex items-end gap-px">{children}</div>
      </div>
    </div>
  );
}

function Ticks({ left, middle, right }: { left: string; middle: string; right: string }) {
  return (
    <div className="flex gap-2 text-xs text-muted">
      <div className="w-14 shrink-0" />
      <div className="flex flex-1 justify-between">
        <span>{left}</span>
        <span className="hidden sm:inline">{middle}</span>
        <span>{right}</span>
      </div>
    </div>
  );
}

function Bar({ height, className }: { height: number; className: string }) {
  if (height <= 0) return null;
  return <div className={`w-full ${className}`} style={{ height: `${Math.max(height, 1)}%` }} />;
}

/** STAT-01 marks: the timer part solid, the manual part hatched above it (FR-088). */
export function DailyTotalsChart({
  days,
  totalMinutes,
}: {
  days: readonly StatsDay[];
  totalMinutes: number;
}) {
  const max = Math.max(...days.map((day) => day.minutes), 1);
  const manualMinutes = days.reduce((sum, day) => sum + day.manualMinutes, 0);
  const peak = days.reduce<StatsDay | null>(
    (best, day) => (best === null || day.minutes > best.minutes ? day : best),
    null,
  );
  const caption =
    `Total ${formatMinutes(totalMinutes)} across ${days.length} ${days.length === 1 ? "day" : "days"}` +
    (peak !== null && peak.minutes > 0
      ? `, the best day ${formatMinutes(peak.minutes)} on ${shortDate(peak.date)}.`
      : ".");

  return (
    <figure className="space-y-2">
      <Plot max={max}>
        {days.map((day) => (
          <div
            key={day.date}
            className="flex h-full flex-1 items-end"
            title={`${shortDate(day.date)}: ${formatMinutes(day.minutes)}, manual ${formatMinutes(day.manualMinutes)}`}
          >
            <div className="flex w-full flex-col justify-end">
              <Bar height={(day.timerMinutes / max) * 100} className="bg-primary" />
              <Bar
                height={(day.manualMinutes / max) * 100}
                className={`bg-primary-soft ${HATCH}`}
              />
            </div>
          </div>
        ))}
      </Plot>
      <Ticks {...dateTicks(days.map((day) => day.date))} />
      <figcaption className="text-sm text-ink-2">{caption}</figcaption>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-2">
        <span className="inline-flex items-center gap-2">
          <span aria-hidden="true" className="inline-block h-3 w-3 rounded-sm bg-primary" />
          Timer {formatMinutes(totalMinutes - manualMinutes)}
        </span>
        <span className="inline-flex items-center gap-2">
          <span
            aria-hidden="true"
            className={`inline-block h-3 w-3 rounded-sm bg-primary-soft ${HATCH}`}
          />
          Manual {formatMinutes(manualMinutes)}
        </span>
      </div>
    </figure>
  );
}

/** STAT-02 marks: one bar per Monday-start week, partial weeks outlined. */
export function WeeklyTotalsChart({
  weeks,
  totalMinutes,
}: {
  weeks: readonly StatsWeek[];
  totalMinutes: number;
}) {
  const max = Math.max(...weeks.map((week) => week.minutes), 1);
  const caption = `Total ${formatMinutes(totalMinutes)} across ${weeks.length} ${weeks.length === 1 ? "week" : "weeks"}; outlined weeks reach outside the range.`;

  return (
    <figure className="space-y-2">
      <Plot max={max}>
        {weeks.map((week) => (
          <div
            key={week.weekStart}
            className="flex h-full flex-1 items-end"
            title={`Week of ${shortDate(week.weekStart)}: ${formatMinutes(week.minutes)}${week.partial ? ", partial" : ""}`}
          >
            <Bar
              height={(week.minutes / max) * 100}
              className={
                week.partial
                  ? "bg-primary-soft border border-dashed border-primary"
                  : "bg-primary"
              }
            />
          </div>
        ))}
      </Plot>
      <Ticks {...dateTicks(weeks.map((week) => week.weekStart))} />
      <figcaption className="text-sm text-ink-2">{caption}</figcaption>
    </figure>
  );
}

/** STAT-03 marks: one bar per calendar month, the month in progress outlined. */
export function MonthlyTotalsChart({
  months,
  totalMinutes,
}: {
  months: readonly StatsMonth[];
  totalMinutes: number;
}) {
  const max = Math.max(...months.map((month) => month.minutes), 1);
  const monthLabel = (month: string): string =>
    formatLocalDate(`${month}-01`, { month: "short", year: "numeric" });
  const first = months[0]?.month;
  const middle = months[Math.floor((months.length - 1) / 2)]?.month;
  const last = months[months.length - 1]?.month;
  const firstLabel = first === undefined ? "" : monthLabel(first);
  const middleLabel = middle === undefined ? "" : monthLabel(middle);
  const lastLabel = last === undefined ? "" : monthLabel(last);
  const caption = `Total ${formatMinutes(totalMinutes)} across ${months.length} ${months.length === 1 ? "month" : "months"}; the outlined month is still in progress.`;

  return (
    <figure className="space-y-2">
      <Plot max={max}>
        {months.map((month) => (
          <div
            key={month.month}
            className="flex h-full flex-1 items-end"
            title={`${monthLabel(month.month)}: ${formatMinutes(month.minutes)}${month.current ? ", current" : ""}`}
          >
            <Bar
              height={(month.minutes / max) * 100}
              className={
                month.current
                  ? "bg-primary-soft border border-dashed border-primary"
                  : "bg-primary"
              }
            />
          </div>
        ))}
      </Plot>
      <Ticks
        left={firstLabel}
        middle={middleLabel === firstLabel || middleLabel === lastLabel ? "" : middleLabel}
        right={lastLabel}
      />
      <figcaption className="text-sm text-ink-2">{caption}</figcaption>
    </figure>
  );
}

/**
 * STAT-06 marks: planned outlined with a diagonal hatch, actual solid, side by side per
 * day (BR-002: never merged). The signed variance sits in the table below.
 */
export function PlannedChart({ byDay }: { byDay: readonly StatsPlannedDay[] }) {
  const max = Math.max(...byDay.flatMap((day) => [day.plannedMin, day.actualMin]), 1);
  const planned = byDay.reduce((sum, day) => sum + day.plannedMin, 0);
  const actual = byDay.reduce((sum, day) => sum + day.actualMin, 0);
  const caption = `Planned ${formatMinutes(planned)} and actual ${formatMinutes(actual)} over ${byDay.length} ${byDay.length === 1 ? "day" : "days"}.`;

  return (
    <figure className="space-y-2">
      <Plot max={max}>
        {byDay.map((day) => (
          <div
            key={day.date}
            className="flex h-full flex-1 items-end gap-px"
            title={`${shortDate(day.date)}: planned ${formatMinutes(day.plannedMin)}, actual ${formatMinutes(day.actualMin)}`}
          >
            <Bar height={(day.plannedMin / max) * 100} className={HATCH_LINE} />
            <Bar height={(day.actualMin / max) * 100} className="bg-primary" />
          </div>
        ))}
      </Plot>
      <Ticks {...dateTicks(byDay.map((day) => day.date))} />
      <figcaption className="text-sm text-ink-2">{caption}</figcaption>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-2">
        <span className="inline-flex items-center gap-2">
          <span aria-hidden="true" className={`inline-block h-3 w-3 rounded-sm ${HATCH_LINE}`} />
          Planned
        </span>
        <span className="inline-flex items-center gap-2">
          <span aria-hidden="true" className="inline-block h-3 w-3 rounded-sm bg-primary" />
          Actual
        </span>
      </div>
    </figure>
  );
}