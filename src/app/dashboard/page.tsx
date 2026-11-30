import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { config } from "@/kernel/config";
import { localDateOf } from "@/kernel/time";
import { addDays, getTotalsBySubject } from "@/modules/analytics/public";
import { listExams } from "@/modules/exams/public";
import { getGoalProgress } from "@/modules/goals/public";
import { listPlanEntries } from "@/modules/plans/public";
import { getProfile, getUserClockContext } from "@/modules/profile/public";
import { listSessions } from "@/modules/sessions/public";
import { listSubjects } from "@/modules/subjects/public";
import { listTodos } from "@/modules/tasks/public";
import { getTimerState } from "@/modules/timer/public";
import { listTopics } from "@/modules/topics/public";
import { container } from "@/server/container";
import { currentSession } from "@/server/session";
import { weekDatesOf, weekDayRows } from "@/ui/forms/dashboard-format";
import { mergeDueTodos } from "@/ui/forms/dashboard-merge";
import { DashboardView } from "@/ui/forms/dashboard-view";
import { wizardPending } from "@/ui/forms/onboarding-steps";

export const metadata: Metadata = { title: "Dashboard · Lumora" };

/**
 * A-2 Dashboard (FR-020..FR-024). It composes reads only: no module of its own and no new
 * endpoint (the M13 card). A fresh account is sent on to the wizard (FR-134-1); a card
 * whose read throws renders as unavailable with its own retry, so one failure never blanks
 * the page (ERR-SECTION).
 */
export default async function DashboardPage() {
  const session = await currentSession();
  if (session === null) redirect("/login?notice=expired");

  const database = container().database;
  const clock = await getUserClockContext(database, session.userId);
  const profile = await getProfile(database, session.userId);
  if (wizardPending(profile.onboarding)) redirect("/onboarding");

  const now = new Date();
  const context = { now, ...clock };
  const today = localDateOf(now, clock.timezone, clock.rolloverHour);
  const weekFrom = addDays(today, -(config.dashboard.weekDays - 1));
  const weekDates = weekDatesOf(weekFrom, config.dashboard.weekDays);
  const planTo = addDays(today, config.plan.maxRangeDays - 1);

  const attempt = async <T,>(read: () => Promise<T>): Promise<T | null> => {
    try {
      return await read();
    } catch {
      return null;
    }
  };

  const [subjects, recent, goal, timerRead, plan, todos, exams, weekTotals] =
    await Promise.all([
      attempt(() => listSubjects(database, session.userId, true)),
      attempt(() => listSessions(database, session.userId, { limit: 5 })),
      attempt(() => getGoalProgress(database, session.userId, today, context)),
      attempt(async () => ({
        timer: await getTimerState(database, session.userId, now),
        serverTime: now.toISOString(),
      })),
      attempt(() =>
        listPlanEntries(
          database,
          session.userId,
          { from: today, to: planTo, status: "upcoming" },
          context,
        ),
      ),
      attempt(async () => {
        const [dueToday, overdue] = await Promise.all([
          listTodos(database, session.userId, { status: "open", due: "today" }, context),
          listTodos(database, session.userId, { status: "open", due: "overdue" }, context),
        ]);
        return mergeDueTodos([dueToday.data, overdue.data], config.dashboard.todos);
      }),
      attempt(() => listExams(database, session.userId, "upcoming", null, today)),
      attempt(() =>
        Promise.all(
          weekDates.map((date) =>
            getTotalsBySubject(database, session.userId, { from: date, to: date }),
          ),
        ),
      ),
    ]);

  const subjectRows = subjects ?? [];
  const nextEntries = plan === null ? null : plan.slice(0, config.dashboard.planEntries);
  const archived = new Set(
    subjectRows.filter((subject) => subject.archivedAt !== null).map((subject) => subject.id),
  );

  /** FR-021 and A-2: the start form preselects the last subject actually studied. */
  const lastSubjectId =
    recent === null
      ? null
      : (recent.data.find((row) => !archived.has(row.subjectId))?.subjectId ?? null);

  /** A-2 asks for the topic name; only the subjects on the visible entries are read. */
  const topicNames: Record<string, string> = {};
  if (nextEntries !== null) {
    const wanted = [
      ...new Set(
        nextEntries
          .map((entry) => entry.subjectId)
          .filter((subjectId) => !archived.has(subjectId)),
      ),
    ];
    const lists = await Promise.all(
      wanted.map((subjectId) =>
        attempt(() => listTopics(database, session.userId, subjectId, false)),
      ),
    );
    for (const list of lists) {
      for (const topic of list ?? []) topicNames[topic.id] = topic.name;
    }
  }

  return (
    <DashboardView
      today={today}
      timeZone={clock.timezone}
      primaryGoal={profile.primaryGoal}
      goal={goal}
      timer={timerRead}
      subjects={subjectRows.map((subject) => ({
        id: subject.id,
        name: subject.name,
        colour: subject.color,
        archived: subject.archivedAt !== null,
      }))}
      lastSubjectId={lastSubjectId}
      plan={nextEntries}
      planRange={{ from: today, to: planTo }}
      topicNames={topicNames}
      todos={todos}
      exams={exams === null ? null : exams.data.slice(0, config.dashboard.upcomingExams)}
      week={
        weekTotals === null
          ? null
          : {
              days: weekDates.map((date, index) => ({
                date,
                rows: weekDayRows(weekTotals[index]?.subjects ?? []),
              })),
            }
      }
      weekDates={weekDates}
      limits={{
        planEntries: config.dashboard.planEntries,
        upcomingExams: config.dashboard.upcomingExams,
        todos: config.dashboard.todos,
        weekDays: config.dashboard.weekDays,
      }}
      goalMin={config.goal.minMinutes}
      goalMax={config.goal.maxMinutes}
      pollSeconds={config.timer.pollSeconds}
    />
  );
}