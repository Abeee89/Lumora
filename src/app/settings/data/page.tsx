import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { getProfile, listExports } from "@/modules/profile/public";
import { container } from "@/server/container";
import { currentSession } from "@/server/session";
import { ButtonLink, Panel } from "@/ui/control";
import { DataExport } from "@/ui/forms/data-export";
import { DeleteAccount } from "@/ui/forms/delete-account";

export const metadata: Metadata = { title: "Data · Lumora" };

/** A-15 Data section (FR-130..132, FR-007): exports, the setup guide and the Danger area. */
export default async function DataSettingsPage() {
  const session = await currentSession();
  if (session === null) redirect("/login?notice=expired");

  const c = container();
  const [profile, exports] = await Promise.all([
    getProfile(c.database, session.userId),
    listExports(c.database, session.userId),
  ]);

  return (
    <div className="space-y-6">
      <h1 tabIndex={-1} className="text-[28px] font-bold leading-9 text-ink outline-none">
        Data
      </h1>

      <Panel className="space-y-3">
        <h2 className="text-base font-semibold text-ink">Export your data</h2>
        <DataExport initial={exports} />
      </Panel>

      <Panel className="space-y-3">
        <h2 className="text-base font-semibold text-ink">Setup guide</h2>
        <p className="text-sm text-ink-2">
          Walk through the guided setup again to change your starting choices.
        </p>
        <ButtonLink href="/onboarding?restart=1" variant="secondary">
          Open setup guide
        </ButtonLink>
      </Panel>

      <DeleteAccount
        hasPassword={profile.hasPassword}
        googleClientId={c.google?.clientId ?? null}
        accountEmail={profile.email}
      />
    </div>
  );
}