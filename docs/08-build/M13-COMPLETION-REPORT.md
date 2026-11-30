# M13 Completion Report

> Status: M13 execution record, 2026-11-30, awaiting the owner's approval and tag. Commands, raw output, the browser measurements and the defects found are in [M13-EVIDENCE.md](M13-EVIDENCE.md). M13 is built and verified; its DoD row stays partial because the by-layer coverage floors the document names are still not enforced, the overall coverage figures also fall below M12's because the milestone's client code has no DOM test runner, axe cannot run in this tree, no screen reader was driven, and the tag is the owner's step. No ADR is Accepted, no vendor is selected, no OD row is closed, and nothing is committed, staged or tagged by me.

M13 is the first milestone that composes instead of adding. It has no module, no table and no migration: the dashboard is an adapter-layer composition of the reads PROF-01, GOAL-05, TIM-01, PLAN-01, TODO-01, EXAM-02, STAT-04, SUBJ-01 and SESS-01 already expose, and the wizard is a small pure step model over the onboarding fields that M02 already put on `user_profiles`.

`/dashboard` is now the home page and every landing redirects to it. Six cards, each with its own loading, error and empty state: the timer with the server's elapsed time and a three-second poll that adopts a run started on another device (FR-021), today's goal as an arc with its numeric label and a `✓ Goal met` state that is never colour alone (FR-020), the next three plan entries (FR-022), the due and overdue to-dos ordered High, Medium, Low with an `Overdue` text label (FR-023), the next exams, and the last seven local days by subject as seven stacked columns beside the table that carries the same numbers (FR-024, NFR-043). A failed refresh keeps the last data instead of blanking the card, and every change the user makes in a card is announced through a polite live region, which is what A-2 asks for.

`/onboarding` runs the four steps of FR-134 to FR-137 over PROF-03 without a migration: the primary goal, the first subject, the daily goal with the time zone, and a guided first session whose two hint lines can each be dismissed. Every step is skippable, `Leave setup` dismisses the guide and the defaults apply, and an unfinished, undismissed guide is what the dashboard redirects to. Resume and restart are kept apart: reopening the wizard resumes after the last saved step, while the Setup guide panel on `/settings/profile` links to `/onboarding?restart=1`, which starts at step 1 and changes nothing already saved (AC-FR-135-3).

Two properties drove the implementation. The first is that the dashboard is not a second source of truth: minutes come from the frozen day allocations through STAT-04, the goal from GOAL-05, the timer from TIM-01, and the to-do order from the rule the Tasks module already owns, which is why the order key lives in a client-safe file pinned to the module's `sortKey` by a test. The second is that the client bundle must never reach a module barrel: the first version imported `sortKey` from `@/modules/tasks/public` into a client file and the browser threw `TypeError: Unknown encoding: base64url` at module load, which Next turned into the whole-route error page.

Everything M13 claims is proven by a command run in this repository: typecheck, lint, the boundary check, 217 unit tests, 219 integration tests against PostgreSQL 18.6, a production build with 84 route rows, a coverage run at 45.38 statements over 436 tests, a timed AC-E2E-01 at 69.5 seconds against the 3-minute bound, and browser checks at four widths against the production build.

## 2. Scope and authorization

| Item | Record |
|---|---|
| Milestone | M13 Dashboard and onboarding ([MILESTONES.md](../07-roadmap/MILESTONES.md)) |
| Authorization | Owner instruction "started" in the build session, recorded in [OPEN-DECISIONS.md](../OPEN-DECISIONS.md) section G, 2026-11-30 |
| Repository | `D:/Portofolio/Lumora`, branch `main`; no commit, stage or tag was made by me |
| In scope | A-1 at `/onboarding` and A-2 at `/dashboard`; FR-020 to FR-024, FR-134 to FR-137; the defaults behind FR-135 and the skip behaviour of FR-137; NFR-043 (a chart always paired with numbers), NFR-044 (one polite region for announcements), NFR-087 (44 px targets), NFR-021 to NFR-024 (the shell rule that `/onboarding` renders without chrome) |
| Out of scope | Any new module, table, column, index or migration; any new API endpoint; any dashboard card beyond the six specified; streak, XP, leaderboard or readiness widgets, which are Phase 2 and unreachable; any change to the statistics page; a `/settings/data` page, which does not exist, so the setup-guide entry lives on `/settings/profile` |
| Build Mode rules | No invented specification: every card, label, message and state traces to FR-020 to FR-024, FR-134 to FR-137, A-1, A-2 or a named document section. No open decision was resolved silently: the two deviations the milestone had to make are in section 4 and in the record, and M13 closes none |

## 3. Functionality delivered

| Area | What exists now | Proof |
|---|---|---|
| Today's goal (FR-020) | minutes, target and progress from GOAL-05, an arc with an `aria-label` carrying the same three numbers, a text line `45 of 120 min`, the percentage, `N min to go.` and `✓ Goal met` at the target; the edit dialog is a native `<dialog>` with a number field, the 5 to 1440 range and the shared out-of-range message | `tests/unit/dashboard.test.ts`, `tests/integration/dashboard.test.ts`, browser check in E06 |
| Timer card (FR-021) | the server's state, subject, mode and elapsed time; `Start session` with Pomodoro or Stopwatch; Pause and Resume; a three-second poll that adopts a run started elsewhere, skipped while the tab is hidden; a 37 ms acknowledgement measured in the page | `tests/unit/dashboard.test.ts`, `tests/integration/dashboard.test.ts`, browser check in E06 |
| Next planned sessions (FR-022) | exactly three entries, earliest first, each with subject, topic, local start and duration; a fourth entry seeded ten days out stays off the card; the empty state links to `/plan` | `tests/unit/dashboard.test.ts`, browser check in E06 |
| Due and overdue to-dos (FR-023) | open to-dos due today plus overdue ones, in the FR-095 order (priority rank, due date null last, age), at most twenty (one list page), each with its priority chip, an `Overdue` text label and its subject dot; ticking one completes it through TODO-05 and the row leaves at once | `tests/unit/dashboard.test.ts` (the pin test compares the local order key with the module's `sortKey`), `tests/integration/dashboard.test.ts`, browser check in E06 |
| Seven days by subject (FR-024) | STAT-04 read once per local day, drawn as seven stacked columns with a `title` per segment, the legend with each subject's total, an archived subject labelled `Old course (archived)`, and the seven-day table; below 768 the same numbers read as one block per day | `tests/unit/dashboard.test.ts`, `tests/integration/dashboard.test.ts`, browser check in E06 |
| Upcoming exams | the next exams with their countdown in days, tailoring the goal sentence to the primary goal; the empty state links to `/exams` | browser check in E06 |
| Live regions (A-2, NFR-044) | `Daily goal set to N minutes`, `Session running: <subject>`, `Session stopped` and `Task marked done`, each announced once, inside a polite region per card | browser check in E06 |
| Wizard steps (FR-134, FR-137) | four steps with the progress text `Step N of 4`, a named progress bar, the `h1` focused on every step, one primary-goal option carrying its suggestion, and a skip button per step that advances without saving | `tests/unit/onboarding.test.ts`, `tests/integration/dashboard.test.ts`, browser check in E06 |
| Guided first session (FR-136) | the subject preselected, the timer faces, `Start session`, two hint lines each with its own `Dismiss hint`, `Finish without a session`, and a session under a minute discarded with its message | `tests/unit/onboarding.test.ts`, `tests/integration/dashboard.test.ts`, browser check in E06 |
| Leave setup and resume (FR-135) | `Leave setup` writes the dismissal so the dashboard renders with the defaults; reopening resumes after the last saved step; the Setup guide panel restarts at step 1 through `/onboarding?restart=1` | `tests/unit/onboarding.test.ts`, `tests/integration/dashboard.test.ts`, browser check in E06 |
| Shell and navigation | Dashboard is the first nav entry, `/onboarding` renders without the header, the nav or the tab bar, and the four landings plus the unauthenticated redirect point at `/dashboard` | `tests/unit/nav.test.ts`, browser check in E06 |
| Config | `config.dashboard` carries `planEntries: 3`, `upcomingExams: 3`, `todos: 20` and `weekDays: 7`; the card's poll reads the existing `config.timer.pollSeconds` (3) | `tests/unit/config.test.ts` |

## 4. Files

New:

| Path | Role |
|---|---|
| `src/ui/forms/dashboard-card.tsx` | `DashboardCard`, `CardError` and `CardUnavailable`: the frame every card shares, with its `id` anchor, its action link and its retry |
| `src/ui/forms/dashboard-view.tsx` | the timer card and its poll, the goal card and its dialog and arc, the exam card and the week card with its chart and table |
| `src/ui/forms/dashboard-lists.tsx` | the plan card, the to-do card and its `EmptyLine` |
| `src/ui/forms/dashboard-format.ts` | the pure formatters and their wire types: `goalArcLabel`, `timerSeconds`, `countdownText`, `weekDatesOf`, `weekDayRows`, `weekSubjectTotals`, `dayLabel` |
| `src/ui/forms/dashboard-merge.ts` | `todoOrderKey` and `mergeDueTodos`, client-safe, pinned to the Tasks module's `sortKey` by a unit test |
| `src/ui/forms/onboarding-steps.ts` | `onboardingStepIds`, `onboardingStepCount`, `onboardingStepHeadings`, `stepPosition`, `stepAfter`, `wizardPending`, `prefersExamSuggestion` and `resumeStep` |
| `src/ui/forms/onboarding-wizard.tsx` | the A-1 client: the four steps, the progress bar, the skip and leave actions, the subject create, the guided session and the dismissible hints |
| `src/app/dashboard/page.tsx` | A-2, server component with the session guard, the eight parallel reads behind the cards and the redirect to the wizard |
| `src/app/onboarding/page.tsx` | A-1, server component with the session guard, the `restart` search parameter and the resume decision |
| `tests/unit/dashboard.test.ts` | 13 pure-function cases, including the order-key pin |
| `tests/unit/onboarding.test.ts` | 7 cases over the step model, the resume rule and the restart rule |
| `tests/integration/dashboard.test.ts` | the dashboard reads against real rows plus the onboarding write path |
| `docs/08-build/M13-EVIDENCE.md` | the checkpoint record: E01 to E07 with the commands and the observed output |
| `docs/08-build/M13-COMPLETION-REPORT.md` | this record |

Changed:

| Path | Change |
|---|---|
| `src/ui/nav.ts` | the `Dashboard` entry |
| `src/ui/shell.tsx` | `bareRoutes = ["/onboarding"]`, so the wizard renders without chrome |
| `src/app/settings/profile/page.tsx` | the Setup guide panel and its `/onboarding?restart=1` link |
| `src/ui/format.ts` | `clockText` |
| `src/kernel/config.ts` | the `dashboard` block |
| the four landing routes | redirect to `/dashboard` |
| `tests/integration/plans.test.ts` | the entry-window case no longer depends on the UTC hour |

## 5. Database changes

None. M13 adds no migration, no table, no column and no index. It reads `user_profiles` (PROF-01), the goal views of GOAL-05, `timer_runs` with its segments through TIM-01, `plan_entries` through PLAN-01, the to-dos through TODO-01, the exam views through EXAM-02, `study_session_days` through STAT-04, subjects through SUBJ-01 and the session list through SESS-01. It writes only through the endpoints those milestones own: GOAL-02 for the day's target from the card, PROF-03 for the wizard state, TIM-01 for the timer, TODO-05 for the completion, and SUBJ-02 for the wizard's subject.

Two decisions the milestone had to make, both recorded because they change what a reader of the specification sees:

- **The setup guide lives on `/settings/profile`.** A-1 names Settings > Data & privacy as one of its entry points, and no `/settings/data` page exists in this build. The panel sits on the profile page instead, with the copy and the label the page specification gives it, and the record states the deviation rather than inventing a settings page.
- **Skip and resume are different rules.** A skipped step saves nothing, so the resume rule (the step after the last saved one) starts the wizard at step 1 after a reload, while within the session the skip simply advances. The alternative, writing a "skipped" marker per step, would have changed the PROF-03 contract and the meaning of `onboarding.steps`, which the endpoints already define as saved completions.

## 6. Tests executed and results

| Command | Result |
|---|---|
| `npm run verify` | exit 0 in 664.85 s. `tsc --noEmit` clean; `eslint .` clean once the throwaway browser scripts left `.artifacts`; "Boundary check passed"; unit 28 files / 217 tests passed; integration 17 files / 219 tests passed |
| `npx vitest run --project unit tests/unit/dashboard.test.ts` | 13 tests passed |
| `npx vitest run --project unit tests/unit/onboarding.test.ts` | 7 tests passed |
| `npx next build` | exit 0, compiled successfully, 59 static pages generated, 84 route rows of which two are new in M13 (`/dashboard` and `/onboarding`) |
| `npm run test:coverage` | exit 0 in 640.74 s, 45 files / 436 tests. Overall 45.38 statements, 35.59 branches, 42.67 functions and 46.15 lines; every module floor the earlier milestones set still passes. The four overall figures are lower than M12's 47.99 / 37.45 / 46.12 / 48.90, which the record states as a regression against the M13 row's "not lower than before" clause |
| Timed AC-E2E-01 | 69,538 ms from the first render of step 1 to the settled dashboard, including a 66-second session, against the 180,000 ms bound; per-step timings in E06 |
| Browser checks | every check in E06 passed: the six cards at 360, 768, 1280 and 2560 with no horizontal scroll, the six empty states, the goal dialog and the goal-met state, the timer poll and its announcements, the to-do tick, the four wizard steps, skip, leave, resume, restart, the 44 px targets and the abandoned account |

The first full run of the gate ended with `EBUSY: resource busy or locked, rmdir` while the embedded PostgreSQL tore down its temporary directory on Windows. All 219 cases had passed in that run; `npm run test:integration` alone then exited 0 with the same counts, and the repeat of the full gate above also exited 0. The condition is a Windows file-lock race in the harness, not a test result, and `tests/integration/support/database.ts` is unchanged.

Full commands, raw output and the measurement tables are in [M13-EVIDENCE.md](M13-EVIDENCE.md).

## 7. Technical findings and defects fixed

Eight defects were found and fixed in this pass, plus the harness flake above.

| Defect | Cause | Fix and the check that covers it |
|---|---|---|
| The whole `/dashboard` route answered `Something went wrong · Lumora` | a client file imported `sortKey` as a value from the Tasks barrel, which pulls node-only code into the browser bundle | `dashboard-merge.ts` holds the merge and the order key, and a unit test pins it to the module's `sortKey` |
| The wizard's subject step always failed | the create sent no `idempotency-key` and SUBJ-01 requires one | the wizard sends one; E06 creates a subject and advances |
| The week card had no numeric table | it had been written against the daily totals chart | seven stacked columns plus the seven-day table (NFR-043) |
| Settings reopened the guide mid-wizard | the restart link was wired to the resume helper | `resumeStep(completed, restart)` and `?restart=1` |
| Three cards were silent to assistive technology | no live region existed | polite regions with one announcement per change |
| The progress bar had no accessible name | only `aria-valuetext` was set | `aria-label` `Setup progress` |
| The dashboard's card links were 24 px high | a bare `TextLink` carries no minimum height | `inline-flex min-h-11 items-center` on every link M13 adds |
| `tests/integration/plans.test.ts` depended on the UTC hour | the window began at the current local midnight | the window begins one day earlier |

Findings worth carrying forward:

1. **A client bundle must not reach a module barrel, and type imports hide the problem until runtime.** `import type` is safe, `import` is not, and the failure mode is a whole-route error page rather than a missing value. The pin test is the guard that keeps the mirror honest.
2. **The wizard reuses PROF-03 and needs no migration.** `user_profiles.onboarding_steps` already stores one timestamp per saved step, and `completedAt` and `dismissedAt` already separate the two endings, which is why FR-135 needed no schema work.
3. **Resume and restart are two rules and need two inputs.** One helper with a flag, and one query parameter, keep FR-134 and AC-FR-135-3 from overwriting each other.
4. **The poll must be visibility-gated.** The interval skips a hidden document, so a background tab does no work and a visible tab still adopts a run within one interval.
5. **A card that fails a refresh keeps its last data.** Only a first read that fails leaves the card unavailable, which is what stops a transient error from blanking a page the user is reading.
6. **The page composes its reads in parallel.** After the session, the clock and the profile, the eight remaining reads go out in one `Promise.all`, so the dashboard's time to first byte stays close to the slowest single read rather than their sum; the seven week days are seven `getTotalsBySubject` calls inside it. A read that throws leaves its card unavailable and does not fail the page.

## 8. Known limitations

1. **The by-layer coverage floors remain unmet, and M13 lowers the overall figures** (OD-M31). M13 adds no module, so it adds no floor and every module floor still passes; the overall figures are 45.38 statements, 35.59 branches, 42.67 functions and 46.15 lines against M12's 47.99 / 37.45 / 46.12 / 48.90, so the milestone fails the "not lower than before" clause of its own Definition of Done row. The cause is structural: about 2,000 statements of client and page code enter the report at 0% because this tree has no DOM test runner, and the uncovered remainder is the UI layer.
2. **axe and a screen reader are not available.** E06 checks DOM order, the accessible names, the live regions, `aria-invalid`, the 44 px targets and the absence of horizontal scroll, but the automated accessibility half of the Definition of Done stays unevaluated.
3. **Sub-44 px targets remain outside this milestone.** `Timer durations`, `Enable alerts` and `All sessions` on `/timer`, `More fields` and the small checkbox boxes on `/todos`, and the `Open …` and `Go to Dashboard` links on the exam, note and subject detail pages are under the NFR-087 bound. They predate M13 and one bulk pass should fix them; fixing them here would have spread the milestone across five pages it does not own.
4. **The setup guide entry is on `/settings/profile`, not `/settings/data`.** A-1 names Settings > Data & privacy and no such page exists in this build.
5. **The dashboard's plan and to-do rows are not editable in place.** A row opens its list page, which is where the entry is selected and edited; PLAN and TODO own those dialogs.
6. **The week chart is a stack of seven columns without zoom or per-day focus.** Every segment carries a `title` and the table carries the same numbers, which is what NFR-043 asks, and no other chart behaviour is specified.
7. **The goal dialog's out-of-range copy is the shared message.** It reads `Choose a whole number of minutes from 5 to 1440.` while `INTERACTION-SPECIFICATIONS.md` shows `Enter a goal between 5 and 1440 minutes.`; the shared `messageFor("goal_out_of_range")` is used everywhere else, so unifying the two is a copy change across the message table.
8. **A dismissed hint line returns after a reload.** FR-136 asks for a dismissible hint and says nothing about persistence; the dismissal lives in component state.

## 9. Remaining tasks

1. The owner's approval of this record and the `m13-done` tag.
2. The by-layer coverage floors of OD-M31 and the automated accessibility half of the Definition of Done, both open since M01 and neither specific to M13.
3. If the owner wants the goal-range copy unified, the message table and A-1 change together.
4. A later pass over the pre-existing sub-44 px targets named in section 8.

## 10. Documents updated

| Document | Change |
|---|---|
| [08-build/M13-EVIDENCE.md](M13-EVIDENCE.md) | new: E01 to E07 with the commands and the observed output |
| [08-build/M13-COMPLETION-REPORT.md](M13-COMPLETION-REPORT.md) | new: this record |
| [07-roadmap/MILESTONES.md](../07-roadmap/MILESTONES.md) | the M13 card: three rows checked, the Definition of Done row left unchecked, and the "As built" note |
| [IMPLEMENTATION-READINESS.md](../IMPLEMENTATION-READINESS.md) | section 6 gains the M13 paragraph; section 7 authorizes through M13 and names M14 next |
| [OPEN-DECISIONS.md](../OPEN-DECISIONS.md) | section G gains the 2026-11-30 M13 execution row |
| [DOCUMENTATION-INDEX.md](../DOCUMENTATION-INDEX.md) | the two new build records and the inventory at 109 documents and 29 build records |
| [docs/README.md](../README.md) | the status line, the reading order and the key numbers |
| [README.md](../../README.md) | the build state leads with M13 and the navigation line lists Dashboard |
| [CHANGELOG.md](../CHANGELOG.md) | the 2026-11-30 M13 section |

No change was needed in [API-ENDPOINTS.md](../06-api-integrations/API-ENDPOINTS.md), which already specifies PROF-01 to PROF-03 and the reads the dashboard uses, in [PAGE-SPECIFICATIONS.md](../05-ui-ux/PAGE-SPECIFICATIONS.md), which already specifies A-1, A-2 and A-3, or in [DATA-DICTIONARY.md](../04-database/DATA-DICTIONARY.md), because M13 adds no table.

## 11. Definition of Done level

PARTIAL. The same three rows M01 to M12 record stay open, and the coverage row also fails a clause M13 made worse:

- The by-layer coverage floors of OD-M31 are neither enforced nor met, and M13 adds no module floor of its own. The overall figures also fall below M12's, which breaks the "not lower than before" clause of the same row; E05 gives the four figures and the cause.
- axe cannot run in this tree and no screen reader was driven, so the automated half of the accessibility row is unevaluated; the manual half is in E06.
- The `m13-done` tag is the owner's step, and no milestone-done tag exists.

Everything else is checked: every FR in scope has behavior with no stub or placeholder, the earlier milestones show no regression in their tests, typecheck, lint and the boundary check are clean, 217 unit and 219 integration tests pass, AC-E2E-01 is measured at 69.5 seconds against a 3-minute bound, no secret or personal data is in the repository, and the affected documents are updated. The coverage row is the one row where M13 itself moved backwards: its four overall figures are 1.86 to 3.45 points below M12's, which E05 attributes to the 2,000 client statements that no test runner executes.

## 12. Recommended next milestone

M14 Data export and account deletion. It depends on M13, M10 and M11, all delivered, and the roadmap places it last among the MVP milestones because every module has to have registered its purge handler and export contributor before it runs; the modules that own tables already register both in `src/server/container.ts`, and M13 added no table that would need one. M05 through M13 stay open on their Definition of Done rows until the coverage, screen-reader and axe gaps are closed and the owner has tagged each one.