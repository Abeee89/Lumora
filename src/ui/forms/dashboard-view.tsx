"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { StatsBySubject } from "@/modules/analytics/public";
import type { ExamListItem } from "@/modules/exams/public";
import type { GoalProgress } from "@/modules/goals/public";
import type { PlanEntry } from "@/modules/plans/public";
import type { Todo } from "@/modules/tasks/public";
import type { TimerState } from "@/modules/timer/public";

import { apiRequest, type ApiFailure } from "../api-client";
import { Button, ButtonLink, Hint, Label, SelectInput, TextLink, formId } from "../control";
import { clockText, timeInZone } from "../format";
import { subjectDotClass } from "../subject-dot";
import { DailyGoalDialog } from "./daily-goal-dialog";
import { CardError, CardUnavailable, DashboardCard } from "./dashboard-card";
import {
  dayLabel,
  goalArcLabel,
  timerSeconds,
  weekDayRows,
  weekSubjectTotals,
  type WeekDay,
  type WeekSubjectDay,
} from "./dashboard-format";
import { ExamCard, PlanCard, TodoCard, type DashboardSubject } from "./dashboard-lists";
import { failureBody } from "./feedback";
import { subjectName } from "./stats-format";

export interface DashboardLimits {
  planEntries: number;
  upcomingExams: number;
  todos: number;
  weekDays: number;
}

/**
 * A-2 Dashboard (FR-020..FR-024). Server-rendered, so the first paint already carries the
 * goal, the timer and the seven-day figure (NFR-001); each card keeps its own retry, so a
 * failed read leaves the other cards intact (ERR-SECTION). The card order below is A-2's
 * mobile order (timer, goal, plan, to-dos, exams, seven days); the grid restores the
 * desktop pair on the first row and the three-up row under it.
 */
export function DashboardView({
  today,
  timeZone,
  primaryGoal,
  goal: initialGoal,
  timer: initialTimer,
  subjects,
  lastSubjectId,
  plan,
  planRange,
  topicNames,
  todos,
  exams,
  week,
  weekDates,
  limits,
  goalMin,
  goalMax,
  pollSeconds,
}: {
  today: string;
  timeZone: string;
  primaryGoal: string | null;
  goal: GoalProgress | null;
  timer: { timer: TimerState | null; serverTime: string } | null;
  subjects: readonly DashboardSubject[];
  lastSubjectId: string | null;
  plan: readonly PlanEntry[] | null;
  planRange: { from: string; to: string };
  topicNames: Readonly<Record<string, string>>;
  todos: readonly Todo[] | null;
  exams: readonly ExamListItem[] | null;
  week: { days: readonly WeekDay[] } | null;
  weekDates: readonly string[];
  limits: DashboardLimits;
  goalMin: number;
  goalMax: number;
  pollSeconds: number;
}) {
  return (
    <div className="mx-auto max-w-[1200px] space-y-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 tabIndex={-1} className="text-[28px] font-bold leading-9 text-ink outline-none">
          Dashboard
        </h1>
        <p className="text-sm text-ink-2">Today at a glance.</p>
      </div>

      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-12">
        <div className="order-1 md:order-2 lg:order-2 lg:col-span-7">
          <TimerCard
            initial={initialTimer}
            subjects={subjects}
            lastSubjectId={lastSubjectId}
            timeZone={timeZone}
            pollSeconds={pollSeconds}
          />
        </div>
        <div className="order-2 md:order-1 lg:order-1 lg:col-span-5">
          <GoalCard initial={initialGoal} goalMin={goalMin} goalMax={goalMax} />
        </div>
        <div className="order-3 md:order-3 md:col-span-2 lg:order-3 lg:col-span-4">
          <PlanCard
            initial={plan}
            subjects={subjects}
            topicNames={topicNames}
            today={today}
            timeZone={timeZone}
            range={planRange}
            limit={limits.planEntries}
          />
        </div>
        <div className="order-4 md:order-4 md:col-span-2 lg:order-4 lg:col-span-4">
          <TodoCard initial={todos} subjects={subjects} limit={limits.todos} />
        </div>
        <div className="order-5 md:order-5 md:col-span-2 lg:order-5 lg:col-span-4">
          <ExamCard
            initial={exams}
            subjects={subjects}
            primaryGoal={primaryGoal}
            limit={limits.upcomingExams}
          />
        </div>
        <div className="order-6 md:order-6 md:col-span-2 lg:order-6 lg:col-span-12">
          <WeekCard
            initial={week}
            dates={weekDates}
            weekDays={limits.weekDays}
            subjects={subjects}
          />
        </div>
      </div>
    </div>
  );
}

/** FR-020 and A-2: the arc, the figure as text, the met chip and the goal dialog. */
function GoalCard({
  initial,
  goalMin,
  goalMax,
}: {
  initial: GoalProgress | null;
  goalMin: number;
  goalMax: number;
}) {
  const [goal, setGoal] = useState(initial);
  const [failure, setFailure] = useState<ApiFailure | null>(null);
  const [failed, setFailed] = useState(initial === null);
  const [dialogOpen, setDialogOpen] = useState(false);

  /** A-3 "Goal edit": the change is announced, not only drawn. */
  const [announcement, setAnnouncement] = useState("");

  const load = async (): Promise<void> => {
    setFailure(null);
    const result = await apiRequest<GoalProgress>("/api/app/goals/progress", { method: "GET" });
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    setFailed(false);
    setGoal(result.data);
  };

  const saveGoal = async (targetMinutes: number): Promise<ApiFailure | null> => {
    const result = await apiRequest<unknown>("/api/app/goals/daily", {
      method: "PUT",
      body: { targetMinutes },
    });
    if (!result.ok) return result.failure;
    setDialogOpen(false);
    setAnnouncement(`Daily goal set to ${targetMinutes} minutes`);
    await load();
    return null;
  };

  return (
    <DashboardCard
      id="dashboard-goal"
      title="Today's goal"
      action={
        goal === null ? undefined : (
          <Button variant="secondary" onClick={() => setDialogOpen(true)}>
            Edit goal
          </Button>
        )
      }
    >
      {failure !== null ? (
        <CardError
          title="Today's figure could not load"
          failure={failure}
          onRetry={() => void load()}
        />
      ) : failed || goal === null ? (
        <CardUnavailable title="Today's figure could not load" onRetry={() => void load()} />
      ) : (
        <div className="flex flex-wrap items-center gap-5">
          <GoalArc progress={goal} />
          <div className="space-y-1">
            <p className="text-lg font-semibold text-ink">
              {goal.minutes} of {goal.targetMinutes} min
            </p>
            <p className="text-sm text-ink-2">{goal.percent} percent</p>
            {goal.goalMet ? (
              <p className="inline-flex items-center gap-2 rounded border border-line-strong bg-primary-soft px-2 py-0.5 text-sm font-semibold text-on-primary-soft">
                <span aria-hidden="true">✓</span> Goal met
              </p>
            ) : (
              <p className="text-sm text-ink-2">
                {goal.minutes === 0
                  ? "No study recorded today."
                  : `${Math.max(0, goal.targetMinutes - goal.minutes)} min to go.`}
              </p>
            )}
            {goal.minutes === 0 && (
              <p>
                <TextLink href="/timer" className="inline-flex min-h-11 items-center">
                  Start session
                </TextLink>
              </p>
            )}
          </div>
        </div>
      )}
      <p role="status" className="sr-only">
        {announcement}
      </p>
      {dialogOpen && goal !== null && (
        <DailyGoalDialog
          current={goal.targetMinutes}
          min={goalMin}
          max={goalMax}
          onClose={() => setDialogOpen(false)}
          onSave={saveGoal}
        />
      )}
    </DashboardCard>
  );
}

/** A-2: the arc is `role="img"` with a runtime label; the met state is also written out. */
function GoalArc({ progress }: { progress: GoalProgress }) {
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const filled = Math.min(1, progress.minutes / progress.targetMinutes);
  return (
    <svg
      viewBox="0 0 128 128"
      role="img"
      aria-label={goalArcLabel(progress)}
      className="size-[128px] shrink-0"
    >
      <circle cx="64" cy="64" r={radius} fill="none" stroke="var(--color-line)" strokeWidth="10" />
      <circle
        cx="64"
        cy="64"
        r={radius}
        fill="none"
        stroke="var(--color-primary)"
        strokeWidth="10"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={circumference * (1 - filled)}
        transform="rotate(-90 64 64)"
      />
      <text x="64" y="62" textAnchor="middle" className="fill-ink text-[24px] font-bold">
        {progress.minutes}
      </text>
      <text x="64" y="82" textAnchor="middle" className="fill-ink-2 text-[12px]">
        of {progress.targetMinutes} min
      </text>
    </svg>
  );
}

/** FR-021: idle offers a start form; a run shows subject, state, elapsed and Pause/Resume. */
function TimerCard({
  initial,
  subjects,
  lastSubjectId,
  timeZone,
  pollSeconds,
}: {
  initial: { timer: TimerState | null; serverTime: string } | null;
  subjects: readonly DashboardSubject[];
  lastSubjectId: string | null;
  timeZone: string;
  pollSeconds: number;
}) {
  const choosable = subjects.filter((subject) => !subject.archived);
  const [timer, setTimer] = useState(initial?.timer ?? null);
  const [failure, setFailure] = useState<ApiFailure | null>(null);
  const [failed, setFailed] = useState(initial === null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pending, setPending] = useState<"start" | "pause" | "resume" | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [subjectId, setSubjectId] = useState(() => {
    const last = choosable.find((subject) => subject.id === lastSubjectId);
    return last?.id ?? choosable[0]?.id ?? "";
  });
  const [mode, setMode] = useState<"pomodoro" | "stopwatch">("pomodoro");
  /** A-2: a run that starts or ends elsewhere is announced once, not on every poll. */
  const [announcement, setAnnouncement] = useState("");
  const announcedRunId = useRef<string | null>(initial?.timer?.id ?? null);

  const load = useCallback(async (): Promise<void> => {
    const result = await apiRequest<{ timer: TimerState | null; serverTime: string }>(
      "/api/app/timer",
      { method: "GET" },
    );
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    setFailure(null);
    setFailed(false);
    setTimer(result.data.timer);
  }, []);

  /** AC-FR-021-2: a run started on another device shows here within the poll interval. */
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, pollSeconds * 1000);
    return () => window.clearInterval(id);
  }, [load, pollSeconds]);

  useEffect(() => {
    const runId = timer?.id ?? null;
    if (runId === announcedRunId.current) return;
    announcedRunId.current = runId;
    if (timer === null) {
      setAnnouncement("Session stopped");
      return;
    }
    const name = subjects.find((subject) => subject.id === timer.subjectId)?.name;
    setAnnouncement(name === undefined ? "Session running" : `Session running: ${name}`);
  }, [subjects, timer]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const start = async (): Promise<void> => {
    setPending("start");
    setActionError(null);
    const result = await apiRequest<TimerState>("/api/app/timer/start", {
      method: "POST",
      headers: { "idempotency-key": crypto.randomUUID() },
      body: { mode, subjectId, replaceRunning: false },
    });
    setPending(null);
    if (result.ok) {
      setTimer(result.data);
      return;
    }
    if (result.failure.code === "timer_already_running") {
      setActionError(
        "A session is already running. It is shown here; open the timer to pause or stop it.",
      );
      await load();
      return;
    }
    setActionError(`The session did not start. ${failureBody(result.failure)}`);
  };

  const sendClock = async (verb: "pause" | "resume"): Promise<void> => {
    if (timer === null) return;
    setPending(verb);
    setActionError(null);
    const result = await apiRequest<TimerState>(`/api/app/timer/${verb}`, {
      method: "POST",
      headers: { "if-match": `"${timer.version}"` },
    });
    setPending(null);
    if (result.ok) {
      setTimer(result.data);
      return;
    }
    await load();
    setActionError(
      `${verb === "pause" ? "Pause" : "Resume"} was not saved. ${failureBody(result.failure)}`,
    );
  };

  const subject = timer === null ? undefined : subjects.find((row) => row.id === timer.subjectId);
  const seconds = timer === null ? 0 : timerSeconds(timer, nowMs);
  const stateChip =
    timer === null
      ? ""
      : timer.state === "paused"
        ? "Paused"
        : timer.mode === "pomodoro"
          ? timer.phase === "focus"
            ? "Focus"
            : "Break"
          : "Running";

  return (
    <DashboardCard
      id="dashboard-timer"
      title="Timer"
      action={
        <TextLink href="/timer" className="inline-flex min-h-11 items-center">
          Open timer
        </TextLink>
      }
    >
      {failure !== null && timer === null ? (
        <CardError
          title="The timer state could not load"
          failure={failure}
          onRetry={() => void load()}
        />
      ) : failed ? (
        <CardUnavailable title="The timer state could not load" onRetry={() => void load()} />
      ) : timer === null ? (
        choosable.length === 0 ? (
          <div className="space-y-2">
            <p className="text-sm text-ink-2">Add a subject to start tracking.</p>
            <TextLink href="/subjects" className="inline-flex min-h-11 items-center">
              Add subject
            </TextLink>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor={formId("dashboard-subject")}>Subject</Label>
              <SelectInput
                id={formId("dashboard-subject")}
                value={subjectId}
                onChange={setSubjectId}
                options={choosable.map((row) => ({ value: row.id, label: row.name }))}
              />
            </div>
            <div className="space-y-1">
              <span id={formId("dashboard-mode")} className="block text-sm font-semibold text-ink">
                Mode
              </span>
              <div role="group" aria-labelledby={formId("dashboard-mode")} className="flex gap-2">
                {(["pomodoro", "stopwatch"] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={mode === option}
                    onClick={() => setMode(option)}
                    className={`min-h-11 flex-1 rounded-lg border px-3 text-[15px] font-semibold ${
                      mode === option
                        ? "border-line-strong bg-primary-soft text-on-primary-soft"
                        : "border-line-strong bg-surface text-ink-2"
                    }`}
                  >
                    {option === "pomodoro" ? "Pomodoro" : "Stopwatch"}
                  </button>
                ))}
              </div>
            </div>
            <Button wide pending={pending === "start"} onClick={() => void start()}>
              Start session
            </Button>
            <Hint id="dashboard-timer-hint">
              Elapsed time comes from the server, so it stays right after a refresh.
            </Hint>
          </div>
        )
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-lg font-semibold text-ink">{subject?.name ?? "A subject"}</p>
            {stateChip !== "" && (
              <span className="rounded border border-line-strong px-2 py-0.5 text-xs font-semibold text-ink-2">
                {stateChip}
              </span>
            )}
          </div>
          <p
            role="timer"
            aria-live="off"
            className="text-[40px] font-bold leading-none tabular-nums text-ink"
          >
            {clockText(seconds)}
          </p>
          <p className="text-sm text-ink-2">
            Started {timeInZone(timer.startedAt, timeZone)}
            {timer.mode === "pomodoro" ? ` · Focus ${timer.focusMin} min` : " · Stopwatch"}
          </p>
          <div className="flex flex-wrap gap-2">
            {timer.state === "paused" ? (
              <Button pending={pending === "resume"} onClick={() => void sendClock("resume")}>
                Resume
              </Button>
            ) : (
              <Button pending={pending === "pause"} onClick={() => void sendClock("pause")}>
                Pause
              </Button>
            )}
            <ButtonLink href="/timer" variant="secondary">
              Open timer
            </ButtonLink>
          </div>
        </div>
      )}
      <p role="status" className="sr-only">
        {announcement}
      </p>
      {actionError !== null && (
        <p role="alert" className="text-sm text-error">
          {actionError}
        </p>
      )}
    </DashboardCard>
  );
}

/** FR-024: per-subject minutes over the last seven local days, stacked bars with their table. */
function WeekCard({
  initial,
  dates,
  weekDays,
  subjects,
}: {
  initial: { days: readonly WeekDay[] } | null;
  dates: readonly string[];
  weekDays: number;
  subjects: readonly DashboardSubject[];
}) {
  const [data, setData] = useState(initial);
  const [failure, setFailure] = useState<ApiFailure | null>(null);
  const [failed, setFailed] = useState(initial === null);

  const load = async (): Promise<void> => {
    setFailure(null);
    const reads = await Promise.all(
      dates.map((date) =>
        apiRequest<StatsBySubject>(`/api/app/stats/by-subject?from=${date}&to=${date}`, {
          method: "GET",
        }),
      ),
    );
    const bad = reads.find((read) => !read.ok);
    if (bad !== undefined && !bad.ok) {
      setFailure(bad.failure);
      return;
    }
    setFailed(false);
    setData({
      days: dates.map((date, index) => {
        const read = reads[index];
        return {
          date,
          rows: read !== undefined && read.ok ? weekDayRows(read.data.subjects) : [],
        };
      }),
    });
  };

  const totals = data === null ? [] : weekSubjectTotals(data.days);
  const totalMinutes = totals.reduce((sum, subject) => sum + subject.minutes, 0);
  const colours = new Map(subjects.map((subject) => [subject.id, subject.colour]));

  return (
    <DashboardCard
      id="dashboard-week"
      title={`Last ${weekDays} days by subject`}
      action={
        <TextLink href="/statistics" className="inline-flex min-h-11 items-center">
          Statistics
        </TextLink>
      }
    >
      {failure !== null ? (
        <CardError
          title="The last seven days could not load"
          failure={failure}
          onRetry={() => void load()}
        />
      ) : failed || data === null ? (
        <CardUnavailable
          title="The last seven days could not load"
          onRetry={() => void load()}
        />
      ) : totalMinutes === 0 ? (
        <div className="space-y-2">
          <p className="text-sm text-ink-2">
            {subjects.length > 0 ? "No study in the last 7 days." : "Add your first subject."}
          </p>
          <TextLink
            href={subjects.length > 0 ? "/timer" : "/subjects"}
            className="inline-flex min-h-11 items-center"
          >
            {subjects.length > 0 ? "Start a session" : "Add subject"}
          </TextLink>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <WeekChart
              days={data.days}
              totals={totals}
              totalMinutes={totalMinutes}
              colours={colours}
            />
            <ul className="space-y-3">
              {totals.map((subject) => (
                <li key={subject.subjectId} className="flex items-baseline gap-2 text-sm">
                  <span
                    aria-hidden="true"
                    className={`inline-block size-3 shrink-0 rounded-full ${subjectDotClass(
                      colours.get(subject.subjectId) ?? "",
                    )}`}
                  />
                  <span className="flex-1 text-ink">{subjectName(subject.name, subject.archived)}</span>
                  <span className="tabular-nums text-ink-2">{subject.minutes} min</span>
                </li>
              ))}
            </ul>
          </div>
          <WeekTable days={data.days} totals={totals} />
        </div>
      )}
    </DashboardCard>
  );
}

/** A-2: seven stacked columns by subject, every segment titled with its day, subject and minutes. */
function WeekChart({
  days,
  totals,
  totalMinutes,
  colours,
}: {
  days: readonly WeekDay[];
  totals: readonly WeekSubjectDay[];
  totalMinutes: number;
  colours: ReadonlyMap<string, string>;
}) {
  const max = Math.max(
    1,
    ...days.map((day) => day.rows.reduce((sum, row) => sum + row.minutes, 0)),
  );
  return (
    <figure className="space-y-2">
      <div className="flex h-40 items-end gap-1.5">
        {days.map((day) => {
          const minutesOf = new Map(day.rows.map((row) => [row.subjectId, row.minutes]));
          return (
            <div
              key={day.date}
              className="flex h-full flex-1 flex-col justify-end overflow-hidden rounded-t bg-sunken"
            >
              {totals.map((subject) => {
                const minutes = minutesOf.get(subject.subjectId) ?? 0;
                if (minutes === 0) return null;
                return (
                  <span
                    key={subject.subjectId}
                    title={`${dayLabel(day.date)} ${subjectName(subject.name, subject.archived)}: ${minutes} min`}
                    className={`block w-full ${subjectDotClass(colours.get(subject.subjectId) ?? "")}`}
                    style={{ height: `${(minutes / max) * 100}%` }}
                  />
                );
              })}
            </div>
          );
        })}
      </div>
      <div className="flex gap-1.5 text-xs text-ink-2">
        {days.map((day) => (
          <span key={day.date} className="flex-1 text-center">
            {dayLabel(day.date)}
          </span>
        ))}
      </div>
      <figcaption className="text-sm text-ink-2">
        {totalMinutes} min across {days.length} days.
      </figcaption>
    </figure>
  );
}

/**
 * A-2 pairs the chart with its numeric table (NFR-043). Below 768 the same numbers read as one
 * block per day, so no cell is dropped on a phone.
 */
function WeekTable({
  days,
  totals,
}: {
  days: readonly WeekDay[];
  totals: readonly WeekSubjectDay[];
}) {
  return (
    <>
      <div
        className="hidden overflow-x-auto rounded-card border border-line md:block"
        tabIndex={0}
        role="region"
        aria-label="Minutes by subject and day"
      >
        <table className="w-full text-sm">
          <caption className="sr-only">Minutes by subject for the last seven local days</caption>
          <thead>
            <tr className="border-b border-line text-left text-ink-2">
              <th scope="col" className="px-3 py-2 font-medium">
                Subject
              </th>
              {days.map((day) => (
                <th key={day.date} scope="col" className="px-2 py-2 text-right font-medium">
                  {dayLabel(day.date)}
                </th>
              ))}
              <th scope="col" className="px-3 py-2 text-right font-medium">
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            {totals.map((subject) => (
              <tr key={subject.subjectId} className="border-b border-line last:border-0">
                <th scope="row" className="px-3 py-2 text-left font-normal text-ink">
                  {subjectName(subject.name, subject.archived)}
                </th>
                {days.map((day) => (
                  <td key={day.date} className="px-2 py-2 text-right tabular-nums text-ink-2">
                    {day.rows.find((row) => row.subjectId === subject.subjectId)?.minutes ?? 0}
                  </td>
                ))}
                <td className="px-3 py-2 text-right font-semibold tabular-nums text-ink">
                  {subject.minutes}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="space-y-3 md:hidden">
        {days.map((day) => (
          <li key={day.date}>
            <p className="text-sm font-medium text-ink">
              {dayLabel(day.date)}: {day.rows.reduce((sum, row) => sum + row.minutes, 0)} min
            </p>
            <ul className="mt-1 space-y-0.5 text-sm text-ink-2">
              {day.rows.length === 0 ? (
                <li>No study</li>
              ) : (
                day.rows.map((row) => (
                  <li key={row.subjectId}>
                    {subjectName(row.name, row.archived)}: {row.minutes} min
                  </li>
                ))
              )}
            </ul>
          </li>
        ))}
      </ul>
    </>
  );
}