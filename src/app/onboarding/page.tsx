import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { config } from "@/kernel/config";
import { getProfile } from "@/modules/profile/public";
import { listSubjects } from "@/modules/subjects/public";
import { container } from "@/server/container";
import { currentSession } from "@/server/session";
import { OnboardingWizard } from "@/ui/forms/onboarding-wizard";
import { resumeStep } from "@/ui/forms/onboarding-steps";

export const metadata: Metadata = { title: "Setup guide · Lumora" };

/**
 * A-1 Onboarding (FR-134..FR-137). Full screen without app navigation (`Shell` drops its
 * header here). A wizard left half way resumes at the first step the profile does not
 * record, so no completed step is asked for twice (FR-134), and every step is re-runnable
 * because reopening it is the same page (FR-135).
 */
export default async function OnboardingPage() {
  const session = await currentSession();
  if (session === null) redirect("/login?notice=expired");

  const database = container().database;
  const profile = await getProfile(database, session.userId);
  const subjects = await listSubjects(database, session.userId, false);

  return (
    <OnboardingWizard
      profile={{
        version: profile.version,
        timezone: profile.timezone,
        primaryGoal: profile.primaryGoal,
      }}
      subjects={subjects.map((subject) => ({
        id: subject.id,
        name: subject.name,
        colour: subject.color,
      }))}
      palette={config.subjects.palette}
      goal={{
        defaultMinutes: config.goal.defaultMinutes,
        minMinutes: config.goal.minMinutes,
        maxMinutes: config.goal.maxMinutes,
      }}
      startStep={resumeStep(profile.onboarding.steps)}
    />
  );
}
