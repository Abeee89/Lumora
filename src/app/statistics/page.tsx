import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { config } from "@/kernel/config";
import { localDateOf } from "@/kernel/time";
import {
  getDailyTotals,
  getGoalHitRate,
  getMonthlyTotals,
  getPlannedVsActual,
  getRecordedDays,
  getTotalsBySubject,
  getWeeklyTotals,
  resolveRange,
} from "@/modules/analytics/public";
import { getUserClockContext } from "@/modules/profile/public";
import { container } from "@/server/container";
import { currentSession } from "@/server/session";
import { ButtonLink, Panel } from "@/ui/control";
import { StatsView } from "@/ui/forms/stats-view";

export const metadata: Metadata = { title: "Statistics · Lumora" };

/**
 * A-14 Statistics (FR-080..FR-089). Fewer than three recorded days shows the empty state
 * instead of charts (FR-087); otherwise the six reads of the default 30-day range load on
 * the server together, so the first paint is complete and only a range change waits.
 */
export default async function StatisticsPage() {
  const session = await currentSession();
  if (session === null) redirect("/login?notice=expired");

  const database = container().database;
  const clock = await getUserClockContext(database, session.userId);
  const context = { now: new Date(), ...clock };
  const today = localDateOf(context.now, clock.timezone, clock.rolloverHour);
  const range = resolveRange({}, context);
  const recordedDays = await getRecordedDays(
    database,
    session.userId,
    config.statistics.emptyStateMinDays,
  );

  const empty = recordedDays < config.statistics.emptyStateMinDays;
  const initial = empty
    ? null
    : await Promise.all([
        getDailyTotals(database, session.userId, range),
        getWeeklyTotals(database, session.userId, range),
        getMonthlyTotals(database, session.userId, range, context),
        getTotalsBySubject(database, session.userId, range),
        getGoalHitRate(database, session.userId, range, context),
        getPlannedVsActual(database, session.userId, range),
      ]);

  return (
    <div className="mx-auto max-w-[1200px] space-y-6">
      <h1 tabIndex={-1} className="text-[28px] font-bold leading-9 text-ink outline-none">
        Statistics
      </h1>
      {initial === null ? (
        <Panel className="space-y-3">
          <h2 className="text-base font-semibold text-ink">
            Record study on 3 different days to see statistics
          </h2>
          <p className="text-sm text-ink-2">
            Charts appear once three different days carry recorded study, so a single quiet
            day never reads as a trend.
          </p>
          <ButtonLink href="/timer">Start a session</ButtonLink>
        </Panel>
      ) : (
        <StatsView
          initial={{
            range,
            daily: initial[0],
            weekly: initial[1],
            monthly: initial[2],
            subjects: initial[3],
            goalRate: initial[4],
            planned: initial[5],
          }}
          today={today}
          maxMonths={config.statistics.maxRangeMonths}
        />
      )}
    </div>
  );
}