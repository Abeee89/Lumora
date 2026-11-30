"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import { apiRequest, type ApiFailure } from "../api-client";
import { TimeZoneCombobox, browserTimeZone, timeZoneError } from "../combobox";
import {
  Button,
  ErrorPanel,
  FieldError,
  FormFields,
  Hint,
  Label,
  Panel,
  SelectInput,
  TextInput,
  TextLink,
  formId,
} from "../control";
import { clockText } from "../format";
import { SubjectDot } from "../subject-dot";
import { failureBody } from "./feedback";
import { dailyGoalError } from "./goal-fields";
import {
  onboardingStepHeadings,
  stepAfter,
  stepPosition,
  type OnboardingStepId,
} from "./onboarding-steps";

export interface OnboardingProfile {
  version: number;
  timezone: string;
  primaryGoal: string | null;
}

export interface OnboardingSubject {
  id: string;
  name: string;
  colour: string;
}

interface PaletteEntry {
  key: string;
  label: string;
}

interface GuidedRun {
  version: number;
  startedAt: string;
  /** The browser clock minus the server clock, so elapsed time never drifts (FR-021). */
  offsetMs: number;
}

const primaryGoalOptions: readonly { value: string; label: string; hint: string }[] = [
  {
    value: "exam_prep",
    label: "Exam preparation",
    hint: "We suggest adding your exam dates to the Dashboard.",
  },
  {
    value: "coursework",
    label: "Coursework",
    hint: "We suggest planning study blocks around your deadlines.",
  },
  {
    value: "self_learning",
    label: "Self-learning",
    hint: "We suggest a steady daily goal over long sessions.",
  },
];

function hoursText(minutes: number): string {
  if (minutes % 60 === 0) return `${minutes / 60} h`;
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

/**
 * A-1: "one dismissible hint line under each control". Dismissing hides the line but keeps
 * its id in the DOM, so the control's `aria-describedby` never points at nothing.
 */
function DismissibleHint({ id, children }: { id: string; children: ReactNode }) {
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return <span id={id} className="sr-only" />;
  return (
    <div className="flex items-start justify-between gap-3">
      <Hint id={id}>{children}</Hint>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        className="min-h-11 shrink-0 text-sm text-ink-2 underline hover:text-primary"
      >
        Dismiss hint
      </button>
    </div>
  );
}

/**
 * A-1 Onboarding (FR-134..FR-137). Four steps, each saved on its own so leaving half way
 * keeps what is done (FR-134). Every step can be skipped and nothing is written for a
 * skipped step (FR-135-1); "Leave setup" records the dismissal, after which the Dashboard
 * uses the defaults (AC-FR-135-2).
 */
export function OnboardingWizard({
  profile,
  subjects,
  palette,
  goal,
  startStep,
}: {
  profile: OnboardingProfile;
  subjects: readonly OnboardingSubject[];
  palette: readonly PaletteEntry[];
  goal: { defaultMinutes: number; minMinutes: number; maxMinutes: number };
  startStep: OnboardingStepId;
}) {
  const [step, setStep] = useState<OnboardingStepId>(startStep);
  const [version, setVersion] = useState(profile.version);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<ApiFailure | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");

  const [primaryGoal, setPrimaryGoal] = useState(profile.primaryGoal ?? "");
  const [subjectName, setSubjectName] = useState("");
  const [colour, setColour] = useState(palette[0]?.key ?? "teal");
  const [createdSubjects, setCreatedSubjects] = useState<readonly OnboardingSubject[]>(subjects);
  const [goalMinutes, setGoalMinutes] = useState(String(goal.defaultMinutes));
  const [zone, setZone] = useState(profile.timezone === "" ? browserTimeZone() : profile.timezone);
  const [zoneError, setZoneError] = useState<string | null>(null);

  const [run, setRun] = useState<GuidedRun | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [runSubjectId, setRunSubjectId] = useState(
    () => subjects[0]?.id ?? "",
  );
  const [outcome, setOutcome] = useState<{ saved: boolean; message: string } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  /** A-1: each step moves focus to its heading, so a screen reader starts at the step. */
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [step]);

  useEffect(() => {
    if (run === null) return;
    const tick = (): void => {
      setElapsed((Date.now() + run.offsetMs - Date.parse(run.startedAt)) / 1000);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [run]);

  const patchProfile = async (body: Record<string, unknown>): Promise<ApiFailure | null> => {
    const result = await apiRequest<{ version: number }>("/api/app/profile", {
      method: "PATCH",
      headers: { "if-match": `"${version}"` },
      body,
    });
    if (!result.ok) return result.failure;
    setVersion(result.data.version);
    return null;
  };

  const completeStep = async (id: OnboardingStepId): Promise<ApiFailure | null> => {
    const result = await apiRequest<unknown>("/api/app/profile/onboarding", {
      method: "PATCH",
      body: { action: "complete_step", step: id },
    });
    return result.ok ? null : result.failure;
  };

  /** FR-135-1: a skip shows the next step and writes nothing for this one. */
  const skip = (): void => {
    setFailure(null);
    setFieldError(null);
    const next = stepAfter(step);
    if (next === null) {
      void finish();
      return;
    }
    setStep(next);
  };

  const finish = async (): Promise<void> => {
    setPending(true);
    const result = await apiRequest<unknown>("/api/app/profile/onboarding", {
      method: "PATCH",
      body: { action: "complete" },
    });
    if (!result.ok) {
      setPending(false);
      setFailure(result.failure);
      return;
    }
    window.location.assign("/dashboard");
  };

  /** FR-135: leaving keeps the defaults and stops the wizard from opening again. */
  const leave = async (): Promise<void> => {
    setPending(true);
    const result = await apiRequest<unknown>("/api/app/profile/onboarding", {
      method: "PATCH",
      body: { action: "dismiss" },
    });
    if (!result.ok) {
      setPending(false);
      setFailure(result.failure);
      return;
    }
    window.location.assign("/dashboard");
  };

  /** A save moves on only when every write of the step succeeded (ERR-SECTION keeps values). */
  const advance = async (writes: readonly (() => Promise<ApiFailure | null>)[]): Promise<void> => {
    setPending(true);
    setFailure(null);
    for (const write of writes) {
      const problem = await write();
      if (problem !== null) {
        setPending(false);
        setFailure(problem);
        return;
      }
    }
    setPending(false);
    setAnnouncement("Saved.");
    const next = stepAfter(step);
    if (next === null) {
      await finish();
      return;
    }
    setStep(next);
  };

  const saveGoalChoice = (): Promise<void> =>
    advance([
      async () =>
        primaryGoal === "" ? null : patchProfile({ primaryGoal }),
      async () => completeStep("primary_goal"),
    ]);

  const saveSubject = (): Promise<void> => {
    const name = subjectName.trim();
    if (name === "") {
      setFieldError("Enter a subject name.");
      return Promise.resolve();
    }
    return advance([
      async () => {
        const result = await apiRequest<OnboardingSubject>("/api/app/subjects", {
          method: "POST",
          headers: { "idempotency-key": crypto.randomUUID() },
          body: { name, color: colour },
        });
        if (!result.ok) return result.failure;
        setCreatedSubjects((current) => [...current, result.data]);
        setRunSubjectId(result.data.id);
        return null;
      },
      async () => completeStep("first_subject"),
    ]);
  };

  const saveGoalAndZone = (): Promise<void> => {
    const message = dailyGoalError(goalMinutes, goal.minMinutes, goal.maxMinutes);
    const zoneMessage = timeZoneError(zone);
    setFieldError(message);
    setZoneError(zoneMessage);
    if (message !== null || zoneMessage !== null) return Promise.resolve();

    const writes: (() => Promise<ApiFailure | null>)[] = [
      async () => {
        const result = await apiRequest<unknown>("/api/app/goals/daily", {
          method: "PUT",
          body: { targetMinutes: Number(goalMinutes) },
        });
        return result.ok ? null : result.failure;
      },
    ];
    if (zone !== profile.timezone) {
      writes.push(async () => patchProfile({ timezone: zone }));
    }
    writes.push(async () => completeStep("daily_goal_timezone"));
    return advance(writes);
  };

  const startGuided = async (): Promise<void> => {
    setPending(true);
    setFailure(null);
    setOutcome(null);
    const result = await apiRequest<{
      id: string;
      version: number;
      startedAt: string;
      serverTime: string;
    }>("/api/app/timer/start", {
      method: "POST",
      headers: { "idempotency-key": crypto.randomUUID() },
      body: { mode: "stopwatch", subjectId: runSubjectId, replaceRunning: false },
    });
    setPending(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    setElapsed(0);
    setRun({
      version: result.data.version,
      startedAt: result.data.startedAt,
      offsetMs: Date.parse(result.data.serverTime) - Date.now(),
    });
    setAnnouncement("Guided session started.");
  };

  const stopGuided = async (): Promise<void> => {
    if (run === null) return;
    setPending(true);
    setFailure(null);
    const result = await apiRequest<{ outcome: string; session?: unknown; message: string }>(
      "/api/app/timer/stop",
      {
        method: "POST",
        headers: {
          "if-match": `"${run.version}"`,
          "idempotency-key": crypto.randomUUID(),
        },
        body: {},
      },
    );
    setPending(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    const saved = result.data.session !== undefined && result.data.session !== null;
    setRun(null);
    setOutcome({ saved, message: result.data.message });
    setAnnouncement(result.data.message);
  };

  const finishFirstSession = (): Promise<void> =>
    advance([
      outcome?.saved === true ? async () => completeStep("first_session") : async () => null,
    ]);

  const position = stepPosition(step);
  const stepSubjects = createdSubjects.filter((subject) => subject.name !== "");
  const startDisabled = runSubjectId === "" || stepSubjects.length === 0;

  return (
    <div className="mx-auto w-full max-w-[560px] space-y-6">
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>

      <div className="space-y-2">
        <p className="text-sm font-semibold text-ink-2">{position.label}</p>
        <div
          role="progressbar"
          aria-label="Setup progress"
          aria-valuemin={1}
          aria-valuemax={position.total}
          aria-valuenow={position.number}
          aria-valuetext={position.label}
          className="h-2 w-full overflow-hidden rounded-full bg-sunken"
        >
          <span
            className="block h-full rounded-full bg-primary"
            style={{ width: `${position.percent}%` }}
          />
        </div>
      </div>

      <h1
        ref={heading}
        tabIndex={-1}
        className="text-[28px] font-bold leading-9 text-ink outline-none"
      >
        {onboardingStepHeadings[step]}
      </h1>

      {failure !== null && (
        <ErrorPanel
          title="That step was not saved"
          body={failureBody(failure)}
          requestId={failure.requestId}
          action={
            <Button variant="secondary" onClick={() => setFailure(null)}>
              Try again
            </Button>
          }
        />
      )}

      {step === "primary_goal" && (
        <form
          className="space-y-5"
          onSubmit={(event) => {
            event.preventDefault();
            void saveGoalChoice();
          }}
        >
          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold text-ink">Primary goal</legend>
            {primaryGoalOptions.map((option) => (
              <label
                key={option.value}
                className={`flex min-h-11 flex-col justify-center gap-1 rounded-card border px-4 py-3 ${
                  primaryGoal === option.value ? "border-primary bg-primary-soft" : "border-line-strong"
                }`}
              >
                <span className="flex items-center gap-3">
                  <input
                    type="radio"
                    name="primary-goal"
                    value={option.value}
                    checked={primaryGoal === option.value}
                    onChange={() => setPrimaryGoal(option.value)}
                    className="pointer-events-none size-5 shrink-0 accent-primary"
                  />
                  <span className="text-[15px] text-ink">{option.label}</span>
                </span>
                <span className="pl-8 text-sm text-ink-2">{option.hint}</span>
              </label>
            ))}
          </fieldset>
          <StepActions
            pending={pending}
            submitLabel="Save and continue"
            onSkip={skip}
            onLeave={() => void leave()}
          />
        </form>
      )}

      {step === "first_subject" && (
        <form
          className="space-y-5"
          onSubmit={(event) => {
            event.preventDefault();
            void saveSubject();
          }}
        >
          <FormFields>
            <div className="space-y-1">
              <Label htmlFor={formId("onboardingSubject")}>Subject name</Label>
              <TextInput
                id={formId("onboardingSubject")}
                type="text"
                value={subjectName}
                onChange={(value) => {
                  setSubjectName(value);
                  setFieldError(null);
                }}
                invalid={fieldError !== null}
                describedBy={fieldError === null ? "onboarding-subject-hint" : "onboarding-subject-error"}
              />
              {fieldError === null ? (
                <Hint id="onboarding-subject-hint">
                  Anything you can study: a course, a chapter, a language.
                </Hint>
              ) : (
                <FieldError id="onboarding-subject-error">{fieldError}</FieldError>
              )}
            </div>

            <fieldset className="space-y-2">
              <legend className="text-sm font-semibold text-ink">Colour</legend>
              <div className="flex flex-wrap gap-2">
                {palette.map((entry) => (
                  <label
                    key={entry.key}
                    className={`flex min-h-11 items-center gap-2 rounded-lg border px-3 text-[15px] text-ink ${
                      colour === entry.key ? "border-primary" : "border-line-strong"
                    }`}
                  >
                    <input
                      type="radio"
                      name="onboarding-colour"
                      value={entry.key}
                      checked={colour === entry.key}
                      onChange={() => setColour(entry.key)}
                      className="pointer-events-none size-5 shrink-0 accent-primary"
                    />
                    <SubjectDot colour={entry.key} />
                    {entry.label}
                  </label>
                ))}
              </div>
            </fieldset>
          </FormFields>

          {stepSubjects.length > 0 && (
            <Panel className="space-y-1">
              <p className="text-sm font-semibold text-ink">Your subjects</p>
              <ul className="space-y-1 text-sm text-ink-2">
                {stepSubjects.map((subject) => (
                  <li key={subject.id} className="flex items-center gap-2">
                    <SubjectDot colour={subject.colour} />
                    {subject.name}
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          <StepActions
            pending={pending}
            submitLabel="Create subject and continue"
            onSkip={skip}
            onLeave={() => void leave()}
          />
        </form>
      )}

      {step === "daily_goal_timezone" && (
        <form
          className="space-y-5"
          onSubmit={(event) => {
            event.preventDefault();
            void saveGoalAndZone();
          }}
        >
          <FormFields>
            <div className="space-y-1">
              <Label htmlFor={formId("onboardingGoal")}>Minutes of study a day</Label>
              <TextInput
                id={formId("onboardingGoal")}
                type="number"
                value={goalMinutes}
                onChange={(value) => {
                  setGoalMinutes(value);
                  setFieldError(null);
                }}
                invalid={fieldError !== null}
                describedBy={
                  fieldError === null ? "onboarding-goal-hint" : "onboarding-goal-error"
                }
              />
              {fieldError === null ? (
                <Hint id="onboarding-goal-hint">
                  {`${goal.minMinutes} to ${goal.maxMinutes} minutes. The default ${goal.defaultMinutes} min is ${hoursText(goal.defaultMinutes)}.`}
                </Hint>
              ) : (
                <FieldError id="onboarding-goal-error">{fieldError}</FieldError>
              )}
            </div>

            <TimeZoneCombobox
              id={formId("onboardingZone")}
              label="Time zone"
              value={zone}
              onChange={(value) => {
                setZone(value);
                setZoneError(null);
              }}
              onBlur={() => setZoneError(timeZoneError(zone))}
              error={zoneError}
              hint="This decides which local day a session counts on."
            />
            {zone !== profile.timezone && zoneError === null && (
              <p className="text-sm text-ink-2">
                Was {profile.timezone}. Past sessions keep the day they were recorded on.
              </p>
            )}
          </FormFields>

          <StepActions
            pending={pending}
            submitLabel="Save and continue"
            onSkip={skip}
            onLeave={() => void leave()}
          />
        </form>
      )}

      {step === "first_session" && (
        <div className="space-y-5">
          {stepSubjects.length === 0 ? (
            <Panel className="space-y-3">
              <h2 className="text-base font-semibold text-ink">Add a subject to start tracking</h2>
              <p className="text-sm text-ink-2">
                A session is always recorded against a subject.
              </p>
              <TextLink href="/subjects" className="inline-flex min-h-11 items-center">
                Add subject
              </TextLink>
            </Panel>
          ) : (
            <div className="space-y-4">
              <div className="space-y-1">
                <Label htmlFor={formId("guidedSubject")}>Subject</Label>
                <SelectInput
                  id={formId("guidedSubject")}
                  value={runSubjectId}
                  onChange={setRunSubjectId}
                  options={stepSubjects.map((subject) => ({
                    value: subject.id,
                    label: subject.name,
                  }))}
                  disabled={run !== null}
                />
                <DismissibleHint id="guided-subject-hint">
                  This stops counting when you stop it. Nothing starts until you press Start.
                </DismissibleHint>
              </div>

              <Panel className="space-y-3">
                <p
                  role="timer"
                  aria-live="off"
                  className="text-center text-[48px] font-bold tabular-nums text-ink"
                >
                  {clockText(elapsed)}
                </p>
                <p role="status" className="text-center text-sm text-ink-2">
                  {run === null
                    ? outcome === null
                      ? "Ready when you are."
                      : outcome.message
                    : "Counting up."}
                </p>
                <div className="flex flex-col gap-3">
                  {run === null ? (
                    <Button
                      wide
                      pending={pending}
                      disabled={startDisabled}
                      onClick={() => void startGuided()}
                    >
                      Start session
                    </Button>
                  ) : (
                    <Button wide pending={pending} onClick={() => void stopGuided()}>
                      Stop session
                    </Button>
                  )}
                </div>
                <DismissibleHint id="guided-controls-hint">
                  A session shorter than 1 minute is not saved. You can start another one here.
                </DismissibleHint>
              </Panel>

              {outcome !== null && (
                <p role="status" className="text-sm font-semibold text-ink">
                  {outcome.saved
                    ? "Saved. Your first session is on the Dashboard."
                    : "Nothing was saved: sessions under 1 minute are discarded."}
                </p>
              )}
            </div>
          )}

          <div className="flex flex-col gap-3">
            <Button wide pending={pending} onClick={() => void finishFirstSession()}>
              {outcome?.saved === true ? "Finish setup" : "Finish without a session"}
            </Button>
            <Button variant="secondary" wide onClick={skip} disabled={run !== null}>
              Skip this step
            </Button>
            <button
              type="button"
              onClick={() => void leave()}
              className="min-h-11 text-sm text-ink-2 underline hover:text-primary"
            >
              Leave setup
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** A-1: "Skip this step" and "Leave setup" are secondary to the step's own save. */
function StepActions({
  pending,
  submitLabel,
  onSkip,
  onLeave,
}: {
  pending: boolean;
  submitLabel: string;
  onSkip: () => void;
  onLeave: () => void;
}) {
  return (
    <div className="space-y-3">
      <Button type="submit" wide pending={pending}>
        {submitLabel}
      </Button>
      <Button variant="secondary" wide onClick={onSkip} disabled={pending}>
        Skip this step
      </Button>
      <button
        type="button"
        onClick={onLeave}
        className="min-h-11 w-full text-sm text-ink-2 underline hover:text-primary"
      >
        Leave setup
      </button>
    </div>
  );
}
