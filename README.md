# Lumora

Study planning, a server-authoritative timer, and planned-versus-actual tracking.
The product, architecture, database, UI and API contracts live in [`docs/`](docs/README.md);
[`docs/DOCUMENTATION-INDEX.md`](docs/DOCUMENTATION-INDEX.md) is the entry list.

## Build state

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
The navigation carries the shipped pages only: Calendar, Exams, Subjects, Sessions, Timer, To-dos,
Notes, Statistics and Settings ([NAVIGATION-STRUCTURE](docs/05-ui-ux/NAVIGATION-STRUCTURE.md) rule 2,
OD-M36).
Evidence and the open rows are in [M12-EVIDENCE](docs/08-build/M12-EVIDENCE.md) and
[M12-COMPLETION-REPORT](docs/08-build/M12-COMPLETION-REPORT.md).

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