/**
 * A-1 step model, shared by the wizard (client) and the Dashboard redirect (server).
 *
 * The four ids are exactly the strings PROF-03 stores in `user_profiles.onboarding_steps`,
 * so the wizard can skip a step the profile already records and never write it twice.
 */
export const onboardingStepIds = [
  "primary_goal",
  "first_subject",
  "daily_goal_timezone",
  "first_session",
] as const;

export type OnboardingStepId = (typeof onboardingStepIds)[number];

export const onboardingStepCount: number = onboardingStepIds.length;

/** A-1 headings: the step's h1, which takes focus when the step opens. */
export const onboardingStepHeadings: Readonly<Record<OnboardingStepId, string>> = {
  primary_goal: "What are you studying for?",
  first_subject: "Create your first subject",
  daily_goal_timezone: "Set your daily goal and time zone",
  first_session: "Start your first session",
};

/** "Step 2 of 4" and the progress bar's value text and fill (A-1). */
export function stepPosition(step: OnboardingStepId): {
  number: number;
  total: number;
  label: string;
  percent: number;
} {
  const total = onboardingStepCount;
  const number = onboardingStepIds.indexOf(step) + 1;
  return { number, total, label: `Step ${number} of ${total}`, percent: (number / total) * 100 };
}

/** The step a skip or a save moves to; `null` finishes the wizard (FR-135-1). */
export function stepAfter(step: OnboardingStepId): OnboardingStepId | null {
  return onboardingStepIds[onboardingStepIds.indexOf(step) + 1] ?? null;
}

/**
 * FR-134-1 and AC-FR-135-2: a signed-in user who has neither finished nor left the wizard
 * lands on step 1 instead of the Dashboard, and one who left it keeps the defaults.
 */
export function wizardPending(onboarding: {
  completedAt: string | null;
  dismissedAt: string | null;
}): boolean {
  return onboarding.completedAt === null && onboarding.dismissedAt === null;
}

/**
 * FR-137-2 and FR-137-3: the primary goal tailors the Dashboard suggestion only. Exam
 * preparation points at the exam countdown; every other answer, and a skipped step, points
 * at the generic planning suggestion.
 */
export function prefersExamSuggestion(primaryGoal: string | null): boolean {
  return primaryGoal === "exam_prep";
}

/**
 * FR-134: the wizard resumes at the first step the profile does not record, so no completed
 * step is asked for twice. AC-FR-135-3: Settings offers the guide again, which asks for every
 * step from the first one.
 */
export function resumeStep(
  completed: Readonly<Record<string, string>>,
  restart = false,
): OnboardingStepId {
  if (restart) return onboardingStepIds[0];
  for (const step of onboardingStepIds) {
    if (completed[step] === undefined) return step;
  }
  return "first_session";
}
