import { describe, expect, it } from "vitest";

import {
  onboardingStepCount,
  onboardingStepHeadings,
  onboardingStepIds,
  prefersExamSuggestion,
  resumeStep,
  stepAfter,
  stepPosition,
  wizardPending,
} from "@/ui/forms/onboarding-steps";

/** MILESTONES M13: the A-1 step model, FR-134-1, FR-135-1, FR-137-2 and FR-137-3. */
describe("onboarding step model (A-1)", () => {
  it("numbers the four steps and fills the progress bar in quarters", () => {
    expect(onboardingStepCount).toBe(4);
    expect(stepPosition("primary_goal")).toEqual({
      number: 1,
      total: 4,
      label: "Step 1 of 4",
      percent: 25,
    });
    expect(stepPosition("first_session").label).toBe("Step 4 of 4");
    expect(stepPosition("first_session").percent).toBe(100);
  });

  it("moves to the next step and finishes after the last one", () => {
    expect(stepAfter("primary_goal")).toBe("first_subject");
    expect(stepAfter("first_subject")).toBe("daily_goal_timezone");
    expect(stepAfter("daily_goal_timezone")).toBe("first_session");
    expect(stepAfter("first_session")).toBeNull();
  });

  it("gives every step a heading for its focused h1", () => {
    for (const step of onboardingStepIds) {
      expect(onboardingStepHeadings[step].length).toBeGreaterThan(0);
    }
  });

  it("keeps a user who has neither finished nor left on the wizard (FR-134-1)", () => {
    expect(wizardPending({ completedAt: null, dismissedAt: null })).toBe(true);
    expect(wizardPending({ completedAt: "2026-11-30T10:00:00.000Z", dismissedAt: null })).toBe(
      false,
    );
    expect(wizardPending({ completedAt: null, dismissedAt: "2026-11-30T10:00:00.000Z" })).toBe(
      false,
    );
    expect(
      wizardPending({ completedAt: "2026-11-30T10:00:00.000Z", dismissedAt: "2026-11-30T10:00:00.000Z" }),
    ).toBe(false);
  });

  it("resumes at the first step the profile does not record", () => {
    expect(resumeStep({})).toBe("primary_goal");
    expect(resumeStep({ primary_goal: "2026-11-30T10:00:00.000Z" })).toBe("first_subject");
    expect(
      resumeStep({
        primary_goal: "2026-11-30T10:00:00.000Z",
        first_subject: "2026-11-30T10:01:00.000Z",
        daily_goal_timezone: "2026-11-30T10:02:00.000Z",
      }),
    ).toBe("first_session");
    expect(
      resumeStep({
        primary_goal: "2026-11-30T10:00:00.000Z",
        first_subject: "2026-11-30T10:01:00.000Z",
        daily_goal_timezone: "2026-11-30T10:02:00.000Z",
        first_session: "2026-11-30T10:03:00.000Z",
      }),
    ).toBe("first_session");
  });

  it("asks for every step again when Settings restarts the guide (AC-FR-135-3)", () => {
    const all = {
      primary_goal: "2026-11-30T10:00:00.000Z",
      first_subject: "2026-11-30T10:01:00.000Z",
      daily_goal_timezone: "2026-11-30T10:02:00.000Z",
      first_session: "2026-11-30T10:03:00.000Z",
    };
    expect(resumeStep(all, true)).toBe("primary_goal");
    expect(resumeStep({ first_subject: all.first_subject }, true)).toBe("primary_goal");
    expect(resumeStep({}, false)).toBe("primary_goal");
  });

  it("tailors the exam suggestion to the exam goal only (FR-137)", () => {
    expect(prefersExamSuggestion("exam_prep")).toBe(true);
    expect(prefersExamSuggestion("coursework")).toBe(false);
    expect(prefersExamSuggestion("self_learning")).toBe(false);
    expect(prefersExamSuggestion(null)).toBe(false);
  });
});
