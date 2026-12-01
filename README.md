# Lumora

Study planning, a server-authoritative timer, and planned-versus-actual tracking.
The product, architecture, database, UI and API contracts live in [`docs/`](docs/README.md);
[`docs/DOCUMENTATION-INDEX.md`](docs/DOCUMENTATION-INDEX.md) is the entry list.

## Build state

M14 (data export and account deletion) closes the portability pair the earlier milestones deferred: `/settings/data` asks for a CSV archive or a JSON file (FR-130, FR-131), shows the running export's progress and then offers the file for download for 48 hours (FR-132), and its danger zone deletes the account after a typed `DELETE` and exactly one proof, the password or a fresh Google re-authentication (FR-007). The archive is generated in the worker from the contributors every module registered: nine section files in the ZIP for CSV, one object keyed by section for JSON, built without a new dependency, with the CSV cells quoted per RFC 4180 and a formula character prefixed so a note cannot execute in a spreadsheet. Deletion sets the intent, revokes every session and discards the timer in one transaction, enqueues an immediate purge, and the daily sweep plus the manual backup re-purge cover the work the event can miss (NFR-031, NFR-104). Exports live on the server's disk, are streamed only to their owner through PROF-08, and the files of a deleted account are removed with its rows. Evidence of the 10,000-session export, the reconciliation with statistics and the four-width pass is in [M14-EVIDENCE](docs/08-build/M14-EVIDENCE.md).

M13 (dashboard and onboarding) composes what the earlier milestones write and adds no table and no module: `/dashboard` is the home page, built from PROF-01, GOAL-05, TIM-01, PLAN-01, TODO-01, EXAM-02 and STAT-04, and `/onboarding` is a four-step wizard over PROF-03. The dashboard holds six cards: the timer with the server's elapsed time and a three-second poll that adopts a run started elsewhere (FR-021), today's goal as an arc with its numeric label and a goal-met state that is never colour alone (FR-020), the next three plan entries (FR-022), the due and overdue to-dos ordered High, Medium, Low with an Overdue text label (FR-023), the seven-day minutes by subject as seven stacked columns beside the table that carries the same numbers (FR-024, NFR-043), and the countdown of the next exams. Every card has its own loading, error and empty state, a failed refresh keeps the last data rather than blanking, and the goal, timer and to-do changes are announced through polite live regions (A-2). The wizard asks for the primary goal, the first subject, the daily goal with the time zone and a guided first session of at least one minute, each step skippable, each hint line dismissible, and `Leave setup` dismissing the guide so the defaults apply (FR-134 to FR-137); an unfinished and undismissed wizard is what the dashboard redirects to, and the Setup guide panel on `/settings/profile` reopens it at step 1 through `/onboarding?restart=1` (AC-FR-135-3). `/onboarding` is a bare route without the app chrome, the four landings point at `/dashboard`, and the timed end-to-end run of AC-E2E-01 measured 69.5 seconds of user time including a 66-second session, against the 3-minute bound.

M12 (statistics) is built on the sessions of M06, the plans of M05 and the goals of M08 and adds no table of its own: `/statistics` shows the daily, weekly and monthly totals, the time by subject, the goal-hit rate and planned versus actual over a range of up to 24 months, with the days of the range zero-filled, the timer minutes split from the manual ones (FR-088), every chart paired with the numbers that carry it (NFR-043) and every table stacked into label and value pairs below 768 px. The six reads are STAT-01 to STAT-06 and they sum the frozen day allocations of M06 rather than recomputing a local date, so a profile timezone change never moves history (FR-089). Rollup tables stay deferred (ADR-005) because the measured p95 on a 10,000-session account is 33 to 45 ms against the one-second budget.

M11 (notes) is built on the subjects and topics of M03 and needs nothing newer: `/notes` lists the
notes under their subject with a preview and the subject and topic filters, and `/notes/[noteId]`
edits markdown with a 5-second autosave, a sanitized preview, an unsaved-text copy that survives a
reload, an offline state that retries on reconnect and the three-way conflict choice (FR-103). The
renderer is the ADR-007 pipeline, `remark-parse` into `remark-rehype` into `rehype-sanitize` into
`rehype-stringify`, run at render time only, so the stored markdown is never rewritten. Stopping a
study session of a minute or more offers a topic status and a note and writes both on one Save
(FR-049).

M10 (tasks and priorities) is built on the subjects and topics of M03 and needs nothing newer: the
A-9 list at `/todos` creates, edits, deletes and completes to-dos, filters by status, subject,
priority and due state with AND, and orders by priority rank, then due date with null last, then age
(FR-095). Completion is idempotent and only the false-to-true transition publishes `TodoCompleted`.
The calendar at `/calendar` is the M09 month heatmap over the frozen day allocations of the M06
sessions, which stores no rows of its own: each local date sums into one of four intensity buckets
with the minute figure printed in every non-zero cell, so the fill is never the only carrier
(NFR-043), and the day panel answers the sessions and the planned entries of a day. Underneath sit
the daily and subject goals of M08, the timer of M07, the sessions of M06, the plans and warnings of
M05, the exams, checklists and the derived archive rule of M04, the subjects, topics and bulk paste
of M03, the accounts, sign-in, profile and appearance work of M02, and the shell, the shared kernel,
the boundary checker, the outbox relay and the three scheduled jobs of M01. Readiness scoring is
Phase 2 and is not in this build. Google sign-in needs an OAuth client (U-5) and the reset email
needs a provider (U-A2); no staging host exists (U-A1).
The navigation carries the shipped pages only: Dashboard, Timer, Calendar, Exams, Subjects, Sessions,
To-dos, Notes, Statistics and Settings
([NAVIGATION-STRUCTURE](docs/05-ui-ux/NAVIGATION-STRUCTURE.md) rule 2, OD-M36).
Evidence and the open rows are in [M14-EVIDENCE](docs/08-build/M14-EVIDENCE.md) and
[M14-COMPLETION-REPORT](docs/08-build/M14-COMPLETION-REPORT.md).

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Next.js development server |
| `npm run build` | Production build of the single image |
| `npm run typecheck` | Stage 1, strict TypeScript |
| `npm run lint` | Stage 2, ESLint |
| `npm run boundaries` | Stage 2, module rank and public-interface check |
| `npm test` | Stage 3, unit tests |
| `npm run test:integration` | Stage 4, PostgreSQL integration tests (embedded server unless `DATABASE_URL` is set) |
| `npm run worker` | Outbox relay worker; needs `DATABASE_URL` |
| `npm run verify` | Everything above, in CI order |

## Environment

Copy [`.env.example`](.env.example) to `.env.local`. Numeric product defaults are not
environment variables: they live in [`src/kernel/config.ts`](src/kernel/config.ts) (NFR-062).