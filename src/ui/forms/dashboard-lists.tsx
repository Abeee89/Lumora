"use client";

import { useState } from "react";

import type { ExamListItem } from "@/modules/exams/public";
import type { PlanEntry } from "@/modules/plans/public";
import type { Todo } from "@/modules/tasks/public";

import { apiRequest, type ApiFailure } from "../api-client";
import { Checkbox, TextLink } from "../control";
import { formatLocalDate, timeInZone } from "../format";
import { SubjectDot } from "../subject-dot";
import { CardError, CardUnavailable, DashboardCard } from "./dashboard-card";
import { countdownText } from "./dashboard-format";
import { mergeDueTodos } from "./dashboard-merge";
import { failureBody } from "./feedback";
import { prefersExamSuggestion } from "./onboarding-steps";

export interface DashboardSubject {
  id: string;
  name: string;
  colour: string;
  archived: boolean;
}

function EmptyLine({
  children,
  action,
}: {
  children: string;
  action: { href: string; label: string };
}) {
  return (
    <div className="space-y-2">
      <p className="text-sm text-ink-2">{children}</p>
      <TextLink href={action.href} className="inline-flex min-h-11 items-center">
        {action.label}
      </TextLink>
    </div>
  );
}

/**
 * FR-022: the next three upcoming plan entries, earliest first. A row opens the Plan list,
 * which is where an entry is selected and edited (A-6); that list takes no per-entry deep
 * link yet, recorded as a limitation of this milestone.
 */
export function PlanCard({
  initial,
  subjects,
  topicNames,
  today,
  timeZone,
  range,
  limit,
}: {
  initial: readonly PlanEntry[] | null;
  subjects: readonly DashboardSubject[];
  topicNames: Readonly<Record<string, string>>;
  today: string;
  timeZone: string;
  range: { from: string; to: string };
  limit: number;
}) {
  const [entries, setEntries] = useState(initial);
  const [failure, setFailure] = useState<ApiFailure | null>(null);
  const [failed, setFailed] = useState(initial === null);
  const byId = new Map(subjects.map((subject) => [subject.id, subject]));

  const load = async (): Promise<void> => {
    setFailure(null);
    const result = await apiRequest<{ data: PlanEntry[] }>(
      `/api/app/plan-entries?from=${range.from}&to=${range.to}&status=upcoming`,
      { method: "GET" },
    );
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    setFailed(false);
    setEntries(result.data.data.slice(0, limit));
  };

  return (
    <DashboardCard
      id="dashboard-plan"
      title="Next planned sessions"
      action={
        <TextLink href="/plan" className="inline-flex min-h-11 items-center">
          Plan
        </TextLink>
      }
    >
      {failure !== null ? (
        <CardError
          title="The planned sessions could not load"
          failure={failure}
          onRetry={() => void load()}
        />
      ) : failed || entries === null ? (
        <CardUnavailable
          title="The planned sessions could not load"
          onRetry={() => void load()}
        />
      ) : entries.length === 0 ? (
        <EmptyLine action={{ href: "/plan", label: "Add plan entry" }}>
          No planned sessions.
        </EmptyLine>
      ) : (
        <ul className="divide-y divide-line">
          {entries.slice(0, limit).map((entry) => {
            const subject = byId.get(entry.subjectId);
            const topic = entry.topicId === null ? undefined : topicNames[entry.topicId];
            return (
              <li key={entry.id}>
                <a
                  href="/plan"
                  className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm text-ink hover:text-primary"
                >
                  <SubjectDot colour={subject?.colour ?? "slate"} />
                  <span className="font-semibold">{subject?.name ?? "A subject"}</span>
                  {topic !== undefined && <span className="text-ink-2">{topic}</span>}
                  <span className="ml-auto text-ink-2">
                    {entry.localDate === today
                      ? "Today"
                      : formatLocalDate(entry.localDate, {
                          weekday: "short",
                          day: "numeric",
                          month: "short",
                        })}
                    , {timeInZone(entry.startsAt, timeZone)} · {entry.durationMin} min
                  </span>
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </DashboardCard>
  );
}

/**
 * FR-023: open to-dos due today or overdue, highest priority first, with a text "Overdue"
 * chip. Ticking one done removes it at once; a failed tick keeps it listed and says why.
 */
export function TodoCard({
  initial,
  subjects,
  limit,
}: {
  initial: readonly Todo[] | null;
  subjects: readonly DashboardSubject[];
  limit: number;
}) {
  const [todos, setTodos] = useState(initial);
  const [failure, setFailure] = useState<ApiFailure | null>(null);
  const [failed, setFailed] = useState(initial === null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  /** A-2: the row disappears, so the change is also written into the polite region. */
  const [announcement, setAnnouncement] = useState("");
  const byId = new Map(subjects.map((subject) => [subject.id, subject]));

  const load = async (): Promise<void> => {
    setFailure(null);
    const [today, overdue] = await Promise.all([
      apiRequest<{ data: Todo[] }>("/api/app/todos?status=open&due=today", { method: "GET" }),
      apiRequest<{ data: Todo[] }>("/api/app/todos?status=open&due=overdue", { method: "GET" }),
    ]);
    if (!today.ok) {
      setFailure(today.failure);
      return;
    }
    if (!overdue.ok) {
      setFailure(overdue.failure);
      return;
    }
    setFailed(false);
    setTodos(mergeDueTodos([today.data.data, overdue.data.data], limit));
  };

  const complete = async (todo: Todo): Promise<void> => {
    setBusyId(todo.id);
    setActionError(null);
    const result = await apiRequest<Todo>(`/api/app/todos/${todo.id}/completion`, {
      method: "PUT",
      body: { done: true },
    });
    setBusyId(null);
    if (!result.ok) {
      setActionError(`The to-do was not updated. ${failureBody(result.failure)}`);
      return;
    }
    setTodos((current) =>
      current === null ? current : current.filter((row) => row.id !== todo.id),
    );
    setAnnouncement("Task marked done");
  };

  return (
    <DashboardCard
      id="dashboard-todos"
      title="Due and overdue to-dos"
      action={
        <TextLink href="/todos" className="inline-flex min-h-11 items-center">
          To-dos
        </TextLink>
      }
    >
      {failure !== null ? (
        <CardError
          title="The to-dos could not load"
          failure={failure}
          onRetry={() => void load()}
        />
      ) : failed || todos === null ? (
        <CardUnavailable title="The to-dos could not load" onRetry={() => void load()} />
      ) : todos.length === 0 ? (
        <EmptyLine action={{ href: "/todos", label: "Add task" }}>Nothing due today.</EmptyLine>
      ) : (
        <ul className="divide-y divide-line">
          {todos.map((todo) => {
            const subject = todo.subjectId === null ? undefined : byId.get(todo.subjectId);
            return (
              <li key={todo.id} className="py-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Checkbox
                    id={`dashboard-todo-${todo.id}`}
                    checked={false}
                    onChange={() => void complete(todo)}
                  >
                    <span className="font-semibold">{todo.title}</span>
                  </Checkbox>
                  <span className="rounded border border-line-strong px-2 py-0.5 text-xs text-ink-2">
                    {todo.priority === "high"
                      ? "High"
                      : todo.priority === "medium"
                        ? "Medium"
                        : "Low"}
                  </span>
                  {todo.overdue && (
                    <span className="rounded border border-error px-2 py-0.5 text-xs font-semibold text-error">
                      Overdue
                    </span>
                  )}
                </div>
                {subject !== undefined && (
                  <p className="flex items-center gap-2 pl-9 text-xs text-ink-2">
                    <SubjectDot colour={subject.colour} />
                    {subject.name}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {busyId !== null && <p className="sr-only">Saving the to-do.</p>}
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

/**
 * A-2 exam strip and FR-137: the countdown reads "N days", and the primary goal tailors
 * only this suggestion. Phase 2 exam behavior stays absent.
 */
export function ExamCard({
  initial,
  subjects,
  primaryGoal,
  limit,
}: {
  initial: readonly ExamListItem[] | null;
  subjects: readonly DashboardSubject[];
  primaryGoal: string | null;
  limit: number;
}) {
  const [exams, setExams] = useState(initial);
  const [failure, setFailure] = useState<ApiFailure | null>(null);
  const [failed, setFailed] = useState(initial === null);
  const byId = new Map(subjects.map((subject) => [subject.id, subject]));

  const load = async (): Promise<void> => {
    setFailure(null);
    const result = await apiRequest<{ data: ExamListItem[] }>("/api/app/exams", { method: "GET" });
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    setFailed(false);
    setExams(result.data.data.slice(0, limit));
  };

  return (
    <DashboardCard
      id="dashboard-exams"
      title="Upcoming exams"
      action={
        <TextLink href="/exams" className="inline-flex min-h-11 items-center">
          Exams
        </TextLink>
      }
    >
      {failure !== null ? (
        <CardError
          title="The exams could not load"
          failure={failure}
          onRetry={() => void load()}
        />
      ) : failed || exams === null ? (
        <CardUnavailable title="The exams could not load" onRetry={() => void load()} />
      ) : exams.length === 0 ? (
        <div className="space-y-2">
          {prefersExamSuggestion(primaryGoal) && (
            <p className="text-sm text-ink-2">
              You are preparing for an exam. Add its date to see a countdown here.
            </p>
          )}
          <EmptyLine action={{ href: "/exams", label: "Add exam" }}>No upcoming exams.</EmptyLine>
        </div>
      ) : (
        <ul className="divide-y divide-line">
          {exams.slice(0, limit).map((exam) => {
            const subject = byId.get(exam.subjectId);
            return (
              <li key={exam.id}>
                <a
                  href="/exams"
                  className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm text-ink hover:text-primary"
                >
                  <SubjectDot colour={subject?.colour ?? "slate"} />
                  <span className="font-semibold">{exam.title}</span>
                  <span className="text-ink-2">
                    {formatLocalDate(exam.examDate, { day: "numeric", month: "short" })}
                  </span>
                  <span className="ml-auto font-semibold text-ink">
                    {exam.countdown === null ? "" : countdownText(exam.countdown)}
                  </span>
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </DashboardCard>
  );
}