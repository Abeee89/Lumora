# Changelog

Documentation changes and build evidence. M01 application code is tracked from 2026-11-19, M02 from 2026-11-20, M03 and M04 from 2026-11-21, M05 from 2026-11-22, M06 from 2026-11-23, M07 and M08 from 2026-11-25, M09 and M10 from 2026-11-27, M11 from 2026-11-28, M12 from 2026-11-29, M13 from 2026-11-30 and M14 from 2026-12-01.

## 2026-12-01, M14 data export and account deletion

### Added
- [08-build/M14-EVIDENCE.md](08-build/M14-EVIDENCE.md): environment and versions, one section per checkpoint with the command and the observed output, per-row checklist status, the twelve unit and twelve integration cases by name, the coverage measurement, the browser pass at four widths with the export lifecycle, the archive contents, the quota message, the danger-zone dialog and the deletion, and the Definition of Done check.
- [08-build/M14-COMPLETION-REPORT.md](08-build/M14-COMPLETION-REPORT.md): functionality, files, database changes, tests executed, technical findings, known limitations, remaining tasks, documents updated, Definition of Done level and recommended next milestone.
- [OPEN-DECISIONS.md](OPEN-DECISIONS.md) section G: the 2026-12-01 M14 execution row, limited to M14 records and stating that M14 stays open.
- Application and tooling: `db/migrations/0011_profile_data.sql` with `data_exports` (the partial unique index that allows one running export per user, and the check that `file_key` exists exactly when the row is completed) and `account_deletion_log` (no foreign key, so the register outlives the `users` row); `src/modules/profile/exports.ts` (the CSV writer with its formula guard, the hand-rolled ZIP container, the JSON manifest, the local file store, the generation and expiry jobs) and `src/modules/profile/deletion.ts` (the deletion request, the ordered purge walk, the retry job and `runBackupRepurge`); the four routes `src/app/api/app/exports/route.ts`, `src/app/api/app/exports/[exportId]/route.ts`, `src/app/api/app/exports/[exportId]/download/route.ts` and `src/app/api/app/account/deletion/route.ts` covering PROF-04 to PROF-08; `src/app/settings/data/page.tsx` (A-15) with `src/ui/forms/data-export.tsx`, `delete-account.tsx` and `google-reauth.ts`; the `Data` settings sub-nav entry; the `export` block in `src/kernel/config.ts`; `EXPORT_DIR` in `src/kernel/env.ts` and `.env.example`; the `export_limit_reached` and `export_not_ready` codes; the twelve purge handlers and ten export contributors in `src/server/container.ts`; the export and deletion request schemas in `src/server/request-context.ts`; and the `?notice=deleted` line in `src/ui/messages.ts`.
- Tests: `tests/unit/profile-data.test.ts` (10 cases), `tests/unit/purge-coverage.test.ts` (2 cases, reading the migrations so a new user-owned table without a purge handler fails the suite), `tests/integration/profile-data.test.ts` (12 cases over real rows and real files) and the export, deletion and purge helpers in `tests/integration/support/api.ts`, taking the unit tier to 30 files and 229 tests and the integration tier to 18 files and 231 tests.
- Coverage: `npm run test:coverage` exits 0 with 48 files and 460 tests and every module floor passing, including a new `src/modules/profile/**` floor in `vitest.config.ts` at the same 80 statements and lines and 70 branches and functions as the eight modules before it. The overall figures are 46.12 statements, 36.55 branches, 43.36 functions and 46.97 lines against M13's 45.38 / 35.59 / 42.67 / 46.15, so the "not lower than before" clause returns after M13 broke it; all four stay below the 80% targets and below M12's peak, so the Definition of Done row stays unchecked.

### Changed
- `src/kernel/outbox.ts`: the `./config.js` specifier is now `./config`, which is the form Turbopack resolves with `moduleResolution: "bundler"`. The `.js` form failed the whole production build with `Module not found: Can't resolve './config.js'`.
- `src/worker/index.ts`: the worker calls `registerContributions(jobs)` before its queues start. The registries are per process, so without the call the worker wrote a 22-byte archive with no entries and marked the row completed, and it would have purged the rows while leaving the export files on disk.
- `src/modules/profile/exports.ts`: `generateExport` throws `internal_error` when no export contributor is registered, so a misconfigured process fails the row through `failExport` instead of shipping an empty archive.
- `src/modules/profile/exports.ts`, `src/modules/timer/service.ts`: the timer section carries the runs and one `timer_settings` row discriminated by `kind`, because `purgeTimer` deletes the settings table and NFR-032 forbids dropping user-owned data from the export.
- `src/modules/profile/service.ts`: `exportProfile` reads the account row through `LEFT JOIN users`, so the profile section carries the email, the verification flag and the age confirmation (closes OD-M25).
- `src/ui/forms/data-export.tsx`: the completed row's `Download` control is `inline-flex min-h-11 items-center`, taking it from 19 px to the 44 px the touch-target requirement asks for.
- `tests/integration/profile.test.ts`: the purge-order contract names `exports` before `auth`, with the reason in a comment, because the auth handler deletes the `users` row and the export file keys have to be read before that cascade.
- `tests/integration/analytics.test.ts`: the STAT-06 plan entries no longer start at the fixed `2026-12-01T10:00:00Z` and `2026-12-02T10:00:00Z` instants M12 chose for them. The clock passed the first during this pass, so PLAN-02's future rule refused the case with `validation_failed` `{path: "startsAt", rule: "future"}` and the coverage run that contains it failed with it; the three creation instants are now fixed in 2031 and the entries are backdated before they assert.
- `tests/integration/dashboard.test.ts`: the `study` helper ages each run by two seconds more than its length. It aged by exactly the length, and the run start is written from the database's `now()` while the stop measures against the application's clock, so a sub-second disagreement made a 60-second run 59 seconds and the stop discarded it; the helper still asserts at least `minutes * 60`.
- `vitest.config.ts`: a `src/modules/profile/**` coverage floor at 80 statements and lines and 70 branches and functions, the same shape as the eight module globs above it, because M14 is the milestone that puts logic in that module.
- [07-roadmap/MILESTONES.md](07-roadmap/MILESTONES.md): four M14 rows checked, the Definition of Done row left unchecked, an "As built" note and a correction note recording what the browser pass changed.
- [IMPLEMENTATION-READINESS.md](IMPLEMENTATION-READINESS.md) sections 6 and 7: the M14 execution paragraph and the authorization sentence naming M15 as the next step.
- [README.md](../README.md), [docs/README.md](README.md), [DOCUMENTATION-INDEX.md](DOCUMENTATION-INDEX.md): build state, the M14 execution row and the inventory.

## 2026-11-30, M13 dashboard and onboarding

### Added
- [08-build/M13-EVIDENCE.md](08-build/M13-EVIDENCE.md): environment and versions, one section per checkpoint with the command and raw output, per-row checklist status, the unit and integration cases by area, the coverage measurement, the browser measurements at four widths with the six-card reading at each, the timed AC-E2E-01 run and the Definition of Done check.
- [08-build/M13-COMPLETION-REPORT.md](08-build/M13-COMPLETION-REPORT.md): functionality, files, database changes (none), tests executed, technical findings, known limitations, remaining tasks, documents updated, Definition of Done level and recommended next milestone.
- [OPEN-DECISIONS.md](OPEN-DECISIONS.md) section G: the 2026-11-30 M13 execution row, limited to M13 records and stating that M13 stays open.
- Application: `src/app/dashboard/page.tsx` with `src/ui/forms/dashboard-card.tsx`, `dashboard-lists.tsx`, `dashboard-view.tsx`, `dashboard-format.ts` and `dashboard-merge.ts`, composing PROF-01, GOAL-05, TIM-01, PLAN-01, TODO-01, EXAM-02 and STAT-04 into six cards; `src/app/onboarding/page.tsx` with `src/ui/forms/onboarding-steps.ts` and `onboarding-wizard.tsx`, the four-step wizard over PROF-03 including the guided first session and the dismissible hint lines; `src/ui/format.ts` `clockText`; the `dashboard` block in `src/kernel/config.ts`.
- Tests: `tests/unit/dashboard.test.ts` (13 cases), `tests/unit/onboarding.test.ts` (7 cases) and `tests/integration/dashboard.test.ts` with the onboarding cases, the setup-guide restart case and the skip cases, taking the unit tier to 28 files and 217 tests and the integration tier to 17 files and 219 tests.
- Coverage: `npm run test:coverage` exits 0 with 45 files and 436 tests and every module floor passing, and the overall figures are 45.38 statements, 35.59 branches, 42.67 functions and 46.15 lines against M12's 47.99 / 37.45 / 46.12 / 48.90. The records carry the drop rather than the floors alone: about 2,000 statements of client and page code enter the report at 0% because the tree has no DOM test runner, so the "not lower than before" clause of the DoD row fails and the row stays unchecked.

### Changed
- `src/ui/nav.ts` and `src/ui/shell.tsx`: Dashboard is a nav entry and `/onboarding` is a bare route that renders without the app chrome; the four landings and the unauthenticated redirect point at `/dashboard`.
- `src/app/settings/profile/page.tsx`: the Setup guide panel with its 44 px `Open setup guide` link to `/onboarding?restart=1` (AC-FR-135-3), which restarts at step 1 instead of resuming.
- `src/ui/forms/dashboard-view.tsx`, `dashboard-lists.tsx` and `onboarding-wizard.tsx`: polite live regions for the goal edit, the timer start and stop and the to-do tick (A-2), the progress bar's accessible name, and the 44 px minimum height on every link the milestone adds (NFR-087).
- `src/ui/forms/onboarding-wizard.tsx`: the subject step sends an `idempotency-key`, so creating the first subject no longer reports "That step was not saved".
- `src/ui/forms/dashboard-merge.ts`: the due-to-do merge and the FR-095 order key live in a client-safe file, pinned to the Tasks module key by a unit test, so no client bundle imports the Tasks barrel.
- `src/ui/forms/dashboard-view.tsx`: the week card draws seven stacked columns of per-subject minutes with a numeric table beside them (NFR-043) instead of the daily-totals chart.
- `tests/integration/plans.test.ts`: the entry-window case no longer depends on the UTC hour.
- [07-roadmap/MILESTONES.md](07-roadmap/MILESTONES.md): three M13 rows checked, the Definition of Done row left unchecked, and an "As built" note recording what shipped.
- [IMPLEMENTATION-READINESS.md](IMPLEMENTATION-READINESS.md) sections 6 and 7: the M13 execution paragraph and the authorization sentence naming M14 as the next step.
- [README.md](../README.md), [docs/README.md](README.md), [DOCUMENTATION-INDEX.md](DOCUMENTATION-INDEX.md): build state, the M13 execution row and the inventory at 109 documents (29 build records).

## 2026-11-29, M12 statistics

### Added
- [08-build/M12-EVIDENCE.md](08-build/M12-EVIDENCE.md): environment and versions, one section per checkpoint with the command and raw output, per-row checklist status, the 28 unit and 20 integration cases by area, the performance probe with its two EXPLAIN plans, the browser measurements at four widths, the coverage measurement and the Definition of Done check.
- [08-build/M12-COMPLETION-REPORT.md](08-build/M12-COMPLETION-REPORT.md): functionality, files, database changes (none), tests executed, technical findings, known limitations, remaining tasks, documents updated, Definition of Done level and recommended next milestone.
- [OPEN-DECISIONS.md](OPEN-DECISIONS.md) section G: the 2026-11-29 M12 execution row, limited to M12 records and stating that M12 stays open.
- Application and tooling: `src/modules/analytics/**` (service and public) with `getDailyTotals`, `getWeeklyTotals`, `getMonthlyTotals`, `getTotalsBySubject`, `getGoalHitRate`, `getPlannedVsActual`, `getRecordedDays` and the pure helpers behind them (`resolveRange` with the 24-month cap, `apportionMinutes` and `percentShares` for largest-remainder reconciliation, the day, week and month bucketing and the goal-hit window); the six route files under `src/app/api/app/stats` covering STAT-01 to STAT-06; `src/app/statistics/page.tsx` (A-14) with `src/ui/forms/stats-view.tsx` and `src/ui/forms/stats-charts.tsx`, the four CSS bar charts that replace a chart library; `src/ui/forms/stats-format.ts`; the Statistics nav entry; the `statistics` block in `src/kernel/config.ts`; `statsRangeQuery` and `statsRequest` in `src/server/request-context.ts`.
- Tests: `tests/unit/analytics.test.ts` (28 cases) and `tests/integration/analytics.test.ts` (20 cases), taking the unit tier to 25 files and 193 tests and the integration tier to 16 files and 212 tests, plus the six stats routes and wire schemas in `tests/integration/support/api.ts`, the `config.statistics` pins in `tests/unit/config.test.ts` and the `src/modules/analytics/**` coverage floor in `vitest.config.ts`.

### Changed
- [07-roadmap/MILESTONES.md](07-roadmap/MILESTONES.md): three M12 rows checked, the Definition of Done row left unchecked, and an "As built" note recording what shipped.
- [IMPLEMENTATION-READINESS.md](IMPLEMENTATION-READINESS.md) sections 6 and 7: the M12 execution paragraph and the authorization sentence naming M13 as the next step.
- [OPEN-DECISIONS.md](OPEN-DECISIONS.md), [README.md](../README.md), [docs/README.md](README.md), [DOCUMENTATION-INDEX.md](DOCUMENTATION-INDEX.md): build state, the M12 execution row and the inventory at 107 documents (27 build records).
- `src/ui/forms/stats-charts.tsx`: the tick formatter takes a first, middle and last label and blanks the middle one when it repeats either end, so the monthly axis reads `Oct 2026`, a blank and `Nov 2026` instead of printing the first month twice.
- `src/modules/analytics/service.ts` and `src/modules/analytics/public.ts`: the unused `monthStart` helper is removed.

## 2026-11-29, M11 notes

### Added
- [08-build/M11-EVIDENCE.md](08-build/M11-EVIDENCE.md): environment and versions, one section per checkpoint with the command and raw output, per-row checklist status, the 14 unit and 23 integration cases by area, the coverage measurement, the browser measurements at four widths, the registry keys and the Definition of Done check.
- [08-build/M11-COMPLETION-REPORT.md](08-build/M11-COMPLETION-REPORT.md): functionality, files, database changes, tests executed, technical findings, known limitations, remaining tasks, documents updated, Definition of Done level and recommended next milestone.
- [OPEN-DECISIONS.md](OPEN-DECISIONS.md) section G: the 2026-11-29 M11 execution row, limited to M11 records and stating that M11 stays open.
- Application and tooling: `db/migrations/0010_notes.sql`; `src/modules/notes/**` (service, render, public) with the ADR-007 pipeline (`remark-parse`, `remark-rehype`, `rehype-sanitize`, `rehype-stringify`), the microsecond keyset cursor and the purge and export hooks; `src/app/api/app/notes/route.ts`, `src/app/api/app/notes/[noteId]/route.ts` and `src/app/api/app/notes/[noteId]/render/route.ts` covering NOTE-01 to NOTE-06; `src/app/notes/page.tsx` (A-10) and `src/app/notes/[noteId]/page.tsx` (A-11); `src/ui/forms/note-list.tsx` and `src/ui/forms/note-editor.tsx`; the Notes nav entry; the `notes` block in `src/kernel/config.ts`; the note request schemas in `src/server/request-context.ts`; the `notes` purge handler and export contributor in `src/server/container.ts`.
- Tests: `tests/integration/notes.test.ts` (23 cases) and `tests/unit/notes.test.ts` (14 cases), taking the unit tier to 24 files and 165 tests and the integration tier to 15 files and 192 tests, plus the note routes and wire schemas in `tests/integration/support/api.ts`, the `notes` registry keys in `tests/integration/profile.test.ts` and the `config.notes` pins in `tests/unit/config.test.ts`.
- Dependencies: `unified`, `remark-parse`, `remark-rehype`, `rehype-sanitize` and `rehype-stringify`.

### Changed
- [07-roadmap/MILESTONES.md](07-roadmap/MILESTONES.md): four M11 rows checked, the Definition of Done row left unchecked, and an "As built" note recording what shipped.
- [IMPLEMENTATION-READINESS.md](IMPLEMENTATION-READINESS.md) sections 6 and 7: the M11 execution paragraph and the authorization sentence naming M12 as the next step.
- [OPEN-DECISIONS.md](OPEN-DECISIONS.md), [README.md](../README.md), [docs/README.md](README.md), [DOCUMENTATION-INDEX.md](DOCUMENTATION-INDEX.md): build state, the M11 execution row and the inventory at 105 documents (25 build records).
- `src/ui/forms/timer-screen.tsx` and `src/app/timer/page.tsx`: the post-session panel gains the topic status and the note field, and one Save writes both through PATCH and NOTE-02 under one reused key (FR-049).
- `src/ui/control.tsx` (`Button.pressed` renders `aria-pressed`, `Textarea` accepts `className`), `src/ui/dialog.tsx` (the `wide` size), `src/ui/format.ts` (`formatEditedAt`) and `src/ui/forms/feedback.ts` (the `characters` unit of the `input_too_large` detail).
- `vitest.config.ts`: the `src/modules/notes/**` coverage floor.

### Fixed
- A dead `_character` loop variable failed `eslint .`; the character counter reads `charCodeAt` and binds nothing, so it still counts characters rather than UTF-16 units.
- The sanitize allowlist carried `del`, which `remark-parse` without GFM never emits; the entry left the allowlist and the unit case that renders every construct the help lists still passes.
- A refused URL scheme was reported as clean because `rehype-sanitize` drops a `javascript:` link silently; `schemeOf` and `schemeAllowed` inspect links and images before sanitizing and set `blocked`.
- The preview never caught up with the autosave: the effect depended on the edited body; it now depends on `[allowImages, note.id, saved.body]` with a 300 ms delay, so it renders stored text after a save.
- The draft was deleted before the restore effect could read it, because the write effect runs first and clears the key when `dirty` is false; a `draftFirstPass` ref makes its first pass a no-op, and the browser pass reads the restore notice and the text after a reload.
- A-10 announced nothing after a delete; it now reads `?deleted=1` and announces "Note deleted" once through a polite live region.
- The delete confirm used a generic title; it is now `Delete note "<title>"?`.
- The status had no offline state; it now reads "Offline. Changes are kept on this device." and keeps the Retry path for the failed save.

## 2026-11-27, M10 tasks and priorities

### Added
- [08-build/M10-EVIDENCE.md](08-build/M10-EVIDENCE.md): environment and versions, one section per checkpoint with the command and raw output, per-row checklist status, the 8 unit and 26 integration cases by area, the coverage measurement, the browser measurements at four widths, the registry keys and the Definition of Done check.
- [08-build/M10-COMPLETION-REPORT.md](08-build/M10-COMPLETION-REPORT.md): functionality, files, database changes, tests executed, technical findings, known limitations, remaining tasks, documents updated, Definition of Done level and recommended next milestone.
- [OPEN-DECISIONS.md](OPEN-DECISIONS.md) section G: the 2026-11-27 M10 execution row, limited to M10 records and stating that M10 stays open.
- Application and tooling: `db/migrations/0009_todos.sql`; `src/modules/tasks/**` (service, events, public) with the priority helpers, the keyset cursor and the purge and export hooks; `src/app/api/app/todos/route.ts`, `src/app/api/app/todos/[todoId]/route.ts` and `src/app/api/app/todos/[todoId]/completion/route.ts` covering TODO-01 to TODO-06; `src/app/todos/page.tsx` (A-9); `src/ui/forms/todo-list.tsx`; the To-dos nav entry; the `todos` block in `src/kernel/config.ts`; the to-do request schemas in `src/server/request-context.ts`; the `tasks` purge handler and export contributor in `src/server/container.ts`.
- Tests: `tests/integration/tasks.test.ts` (26 cases) and `tests/unit/tasks.test.ts` (8 cases), taking the unit tier to 23 files and 151 tests and the integration tier to 14 files and 169 tests, plus the to-do routes in `tests/integration/support/api.ts` and the `tasks` registry keys in `tests/integration/profile.test.ts`.

### Changed
- [07-roadmap/MILESTONES.md](07-roadmap/MILESTONES.md): the two M10 functional rows checked, the Definition of Done row left unchecked, and an "As built" note recording what shipped.
- [IMPLEMENTATION-READINESS.md](IMPLEMENTATION-READINESS.md) sections 6 and 7: the M10 execution paragraph and the authorization sentence naming M11 as the next step.
- [OPEN-DECISIONS.md](OPEN-DECISIONS.md), [README.md](../README.md), [docs/README.md](README.md), [DOCUMENTATION-INDEX.md](DOCUMENTATION-INDEX.md): build state, the M10 execution row and the inventory at 103 documents (23 build records).
- `vitest.config.ts`: the `src/modules/tasks/**` coverage floor.
- `src/ui/control.tsx`: `TextInput` forwards a `ref` to the underlying `<input>` so the quick-add title can take the focus back after a submit.

### Fixed
- A due date read back one day early under a positive-offset process: `due_date` is a `DATE` that node-postgres parses into a local-midnight `Date`, and `present` formatted it with `toISOString`, so a UTC+07 process shifted every date back a day. The select casts `t.due_date::text`, `TodoRow.due_date` is a string, and the cursor carries the date string; the integration case reads `medium-may3` back as `2026-05-03`.
- The quick-add title never regained focus: `titleRef` was never bound to an input and `TextInput` did not accept a `ref`, so both `focus()` calls were no-ops; `TextInput` forwards the ref and the title passes it, and the browser pass reads `document.activeElement` on the title input after an empty submit and after a successful add.
- The keyset dropped rows on every page: the row comparison returned NULL for a dateless to-do and a NULL predicate drops the row; both keysets compare `COALESCE(t.due_date, 'infinity')` in the predicate and the ORDER BY.
- The first page of a list was empty: it used `infinity` as the due sentinel, so `(0, realDate, ...) > (0, infinity, ...)` excluded every real-dated row; the first page now uses `-infinity`.
- `created_at` in the keyset repeated the cursor row: Postgres timestamps hold microseconds and a JS `Date` holds milliseconds, so the cursor never matched; `created_at` left both keysets and the UUIDv7 `id` stands in for it.
- The list route answered the bare page object, which the wire schema rejected with "invalid_type path: page"; the GET wraps it as `{ data, page: { nextCursor, hasMore } }`.
- A unit cursor case passed a `Date` after `encodeCursor` was retyped to a date string; the case now passes `2026-05-01` and the round-trip assertion is unchanged.

## 2026-11-27, M09 calendar

### Added
- [08-build/M09-EVIDENCE.md](08-build/M09-EVIDENCE.md): environment and versions, one section per checkpoint with the command and raw output, per-row checklist status, the browser measurements at four widths, the unchanged registry keys, the coverage measurement and the Definition of Done check.
- [08-build/M09-COMPLETION-REPORT.md](08-build/M09-COMPLETION-REPORT.md): functionality, files, database changes (none), tests executed, technical findings, known limitations, remaining tasks, documents updated, Definition of Done level and recommended next milestone.
- [OPEN-DECISIONS.md](OPEN-DECISIONS.md) section G: the 2026-11-27 M09 execution row, limited to M09 records and stating that M09 stays open.
- Application and tooling: `src/modules/calendar/**` (service, public); `src/app/api/app/calendar/{heatmap,days/[date]}/route.ts` covering CAL-01 and CAL-02; `src/app/calendar/page.tsx` (A-5); `src/ui/forms/calendar-month.tsx`; the Calendar nav entry; the `--bucket-*` theme variables; the `monthQuerySchema` in `src/server/request-context.ts`.
- Tests: `tests/integration/calendar.test.ts` (9 cases) and `tests/unit/calendar.test.ts` (7 cases), taking the unit tier to 22 files and 143 tests and the integration tier to 13 files and 143 tests, plus the calendar entries in `tests/integration/support/api.ts`.

### Changed
- [07-roadmap/MILESTONES.md](07-roadmap/MILESTONES.md): three M09 rows checked, the Definition of Done row left unchecked, and an "As built" note recording what shipped.
- [IMPLEMENTATION-READINESS.md](IMPLEMENTATION-READINESS.md) sections 6 and 7: the M09 execution paragraph and the authorization sentence naming M10 as the next step.
- [OPEN-DECISIONS.md](OPEN-DECISIONS.md), [README.md](../README.md), [docs/README.md](README.md), [DOCUMENTATION-INDEX.md](DOCUMENTATION-INDEX.md): build state, the M09 execution row and the inventory at 101 documents (21 build records).
- `vitest.config.ts`: the `src/modules/calendar/**` coverage floor.

### Fixed
- The keyboard moved the selection but not the focus: the arrow handler only set the selected date and the cells had no tab order, so the ARIA grid pattern held a single tab stop in name only. The selected cell is now `tabIndex={0}` with the rest `-1`, the handler moves the date, and an effect focuses the matching cell on `[loading, month, selected]`, so PageUp and PageDown keep selection and focus on the same day of the neighbouring month; the browser pass drives arrows, Home, End, PageUp and PageDown.
- The today outline never rendered: the cell used `outline: 2px solid var(--fg)`, and `--fg` is not defined in this theme (the foreground variable is `--ink`), so at computed-value time the declaration was dropped and the outline stayed `none`. The style uses `var(--ink)` and the browser pass reads `2px solid` on the today cell.
- The heatmap month upper bound was a `YYYY-MM` string, which PostgreSQL rejected as "invalid input syntax for type date"; the bound is now the first of the following month and the October integration case pins it.

## 2026-11-25, M08 daily and subject goals

### Added
- [08-build/M08-EVIDENCE.md](08-build/M08-EVIDENCE.md): environment and versions, one section per checkpoint with the command and raw output, per-row checklist status, the browser measurements at four widths, the registry contributions, the coverage measurement and the Definition of Done check.
- [08-build/M08-COMPLETION-REPORT.md](08-build/M08-COMPLETION-REPORT.md): functionality, files, database changes, tests executed, technical findings, known limitations, remaining tasks, documents updated, Definition of Done level and recommended next milestone.
- [OPEN-DECISIONS.md](OPEN-DECISIONS.md) section C: OD-M46 to OD-M49 (the subscriber that receives the writing connection, the derived target of a day, `GoalMet` in process with no MVP consumer, and the calendar-date check in the kernel). Section G: the 2026-11-25 M08 execution row, limited to M08 records and stating that M08 stays open.
- Application and tooling: `db/migrations/0008_goals.sql`; `src/modules/goals/**` (service, events, subscribe, public); `src/app/api/app/goals/**` (4 route files) covering GOAL-01..GOAL-05; `src/app/settings/study/page.tsx` (A-15); `src/ui/forms/{study-form,daily-goal-dialog,subject-goal-panel,goal-fields}.tsx`; the daily-goal panel and dialog on A-3; the goals block in the container; the request schemas, the error copy and the `/settings/study` nav entry.
- Tests: `tests/integration/goals.test.ts` (15 cases) and `tests/unit/goals.test.ts` (20 cases), taking the unit tier to 21 files and 136 tests and the integration tier to 12 files and 134 tests, plus the goals entries in `tests/integration/support/api.ts` and the registry keys in `tests/integration/profile.test.ts`.

### Changed
- `src/modules/sessions/{events,service}.ts` and `src/modules/timer/service.ts`: a session-event subscriber now receives the connection the write used (`publishSessionEvent(event, database)`), because the event is published inside the write's transaction (OD-M46); the container's Goals subscriber forwards it.
- `src/kernel/time.ts` and `src/modules/plans/service.ts`: `isRealLocalDate` joins the kernel and Study plans uses it instead of its private copy (OD-M49).
- [07-roadmap/MILESTONES.md](07-roadmap/MILESTONES.md): three M08 rows checked, the Definition of Done row left unchecked, and an "As built" note recording what shipped.
- [03-architecture/MODULE-BOUNDARIES.md](03-architecture/MODULE-BOUNDARIES.md): Goals now depends on Timer for the run in flight (rank row `2, 3, 7, 8`, the diagram edge and the section 6 note that a subscriber reads through the write's connection).
- [IMPLEMENTATION-READINESS.md](IMPLEMENTATION-READINESS.md) sections 6 and 7: the M08 execution paragraph and the authorization sentence naming M09 as the next step.
- [OPEN-DECISIONS.md](OPEN-DECISIONS.md), [README.md](../README.md), [docs/README.md](README.md), [DOCUMENTATION-INDEX.md](DOCUMENTATION-INDEX.md): build state, the M08 execution row and the inventory at 99 documents (19 build records).
- `vitest.config.ts`: the `src/modules/goals/**` coverage floor.

### Fixed
- `GoalMet` never fired from a session write: the Goals subscriber read through the container's connection while the route's transaction was still open, so it saw no day rows and returned early. The subscriber now receives the write's connection (OD-M46), and the integration case that crosses a target through POST `/api/app/sessions` is the regression.
- GOAL-05 answered 500 for `2026-13-01`: `isLocalDate` matches the shape only, so the value reached Postgres. The query now uses `isRealLocalDate` and answers 400 `validation_failed` (OD-M49).

## 2026-11-25, M07 timer

### Added
- [08-build/M07-EVIDENCE.md](08-build/M07-EVIDENCE.md): environment and versions, one section per checkpoint (E01 to E08) with the command and raw output, per-row checklist status, the browser measurements at four widths, the twelve findings and fixed defects, the coverage measurement and the Definition of Done check.
- [08-build/M07-COMPLETION-REPORT.md](08-build/M07-COMPLETION-REPORT.md): functionality, files, database changes, tests executed, technical findings, known limitations, remaining tasks, documents updated, Definition of Done level and recommended next milestone.
- [OPEN-DECISIONS.md](OPEN-DECISIONS.md) section C: OD-M42 to OD-M45 (the segment summary shape, the heartbeat that never moves `updated_at`, the idle close that commits in its own transaction, and the timer write that skips the manual-path probes). Section G: the 2026-11-25 M07 execution row, limited to M07 records and stating that M07 stays open.
- Application and tooling: `db/migrations/0007_timer.sql`; `src/modules/timer/**` (3 files); `src/app/api/app/timer/**` (7 route files) covering TIM-01..TIM-08; `src/app/timer/page.tsx` (A-3); `src/ui/forms/timer-{screen,dialogs}.tsx`; the timer block in the container, the `timerIdleClose` cron in the worker, the request schemas, the rate kind, the error copy and the nav entry.
- Tests: `tests/integration/timer.test.ts` (30 cases) and the tracked `tests/unit/timer.test.ts` (15 cases), taking the unit tier to 20 files and 116 tests and the integration tier to 11 files and 119 tests, plus the timer block in `tests/integration/support/api.ts` and the registry keys in `tests/integration/profile.test.ts`.

### Changed
- [07-roadmap/MILESTONES.md](07-roadmap/MILESTONES.md): four M07 rows with evidence checked, the screen-reader row and the Definition of Done row left unchecked, and an "As built" note recording what shipped and why those two rows stay open.
- [IMPLEMENTATION-READINESS.md](IMPLEMENTATION-READINESS.md) sections 6 and 7: the M07 execution paragraph and the authorization sentence naming M08 as the next step.
- [OPEN-DECISIONS.md](OPEN-DECISIONS.md), [README.md](../README.md), [docs/README.md](README.md), [DOCUMENTATION-INDEX.md](DOCUMENTATION-INDEX.md): build state, the M07 execution row and the inventory at 97 documents (17 build records).
- Application and tooling: `src/modules/timer/{service,public}.ts` (the idle close that commits through `settleIdleRun` and the `focusSeconds` segment summary); the four timer action routes; `src/server/{container,request-context}.ts`; `src/kernel/config.ts`; `src/worker/index.ts`; `src/ui/{control,messages,nav}.ts(x)`; `vitest.config.ts` (the timer module floor).

### Fixed
- The idle close ran inside the action's transaction, so a late stop that answered 409 rolled the auto-close back and left the run open; `settleIdleRun` now finalizes and commits in its own transaction before the four write routes open theirs (OD-M44).
- A heartbeat moved the row the ordinary way, which would have bumped `updated_at` (the pause instant `resumeTimer` reads) and the version every 60 s; TIM-06 now writes `last_heartbeat_at` alone (OD-M43).
- A-3 rendered a disabled Start under the "Add a subject to start a session." empty state, because the controls row was gated on any subject rather than on a choosable one.
- The durations dialog printed its range twice, once as a hint and once as the error; the form now prints one message per field.
- The post-session summary took the mode from the run and the topic from the form, so a reload dropped the topic; it reads the run.
- A discarded stop titled its panel "Session saved"; it now reads "Not saved" and names the one-minute rule.
- The interval alert read "1 minutes"; the copy is now singular at one minute.
- Recent sessions printed "Subject" for a session whose subject had since been archived; the page now loads archived subjects for the names while the picker still excludes them.

### Results
- `npm run verify` exit 0: typecheck, `eslint .`, `Boundary check passed.`, 20 unit files and 116 tests in 11.53 s, 11 integration files and 119 tests in 170.91 s.
- `npx next build`: 58 route lines, 8 new in M07 (the seven TIM route files and `/timer`); no static and dynamic sibling conflict.
- `npx vitest run --coverage` exit 0: 31 files and 235 tests; the timer module measures 87.78% statements, 80.86% branches, 94.33% functions and 90.56% lines against the floor M07 added; overall lines measure 50.06% because the UI layer is covered by the browser pass.
- Browser checks in Chromium at 360, 768, 1280 and 2560 px on the production build: A-3 with the start, the reload that continued from the stored phase end, the pause and resume, the heartbeats at 60 s and at the interval boundary, the interval that advanced itself to the break with the alert, the three stop outcomes, the topic-status prompt, the durations dialog, the replace dialog from a stale tab, the two-tab agreement, the archive guard refusal that names the run, the auto-close panel and the no-subject empty state, with no horizontal overflow at any width.

### Not changed
- No statistics, streak or XP awarding, no goal control, no calendar page, no AI review; FR-060 and later and the Phase 2 work stay with their milestones, and nothing is committed or tagged by the build session.

## 2026-11-23, M06 study sessions

### Added
- [08-build/M06-EVIDENCE.md](08-build/M06-EVIDENCE.md): environment and versions, one section per checkpoint (E01 to E08) with the command and raw output, per-row checklist status, the browser measurements, the three defects found and fixed, the registry order and the Definition of Done check.
- [08-build/M06-COMPLETION-REPORT.md](08-build/M06-COMPLETION-REPORT.md): functionality, files, database changes, tests executed, technical findings, known limitations, remaining tasks, documents updated, Definition of Done level and recommended next milestone.
- [OPEN-DECISIONS.md](OPEN-DECISIONS.md) section C: OD-M37 to OD-M41 (the session overlap exclusion, the manual duration floor, the archived-subject visibility, the `is_ranked` rule and the plan unlink). Section G: the 2026-11-23 M06 execution row, limited to M06 records and stating that M06 stays open.
- Application and tooling: `db/migrations/0006_study_sessions.sql`; `src/modules/sessions/**` (3 files); `src/app/api/app/sessions/**` (2 route files) covering SESS-01..SESS-05; `src/app/sessions/page.tsx` (A-4); `src/ui/forms/session-{list,dialog}.tsx`; the sessions entries in the container, the request schemas, the error catalogue, the UI copy and the nav.
- Tests: `tests/unit/sessions.test.ts` (6 cases) and `tests/integration/sessions.test.ts` (10 cases), taking the unit tier to 19 files and 101 tests and the integration tier to 10 files and 89 tests, plus the session block in `tests/integration/support/api.ts` and the plans actuals assertions.

### Changed
- [07-roadmap/MILESTONES.md](07-roadmap/MILESTONES.md): four M06 rows with evidence checked, the Definition of Done row left partial, and an "As built" note recording what shipped, the archived-subject rule, the duration floor and the open rows.
- [IMPLEMENTATION-READINESS.md](IMPLEMENTATION-READINESS.md) sections 6 and 7: the M06 execution paragraph and the authorization sentence naming M07 as the next step.
- [OPEN-DECISIONS.md](OPEN-DECISIONS.md), [README.md](../README.md), [docs/README.md](README.md), [DOCUMENTATION-INDEX.md](DOCUMENTATION-INDEX.md): build state, the M06 execution row and the inventory at 95 documents (15 build records).
- Application and tooling: `src/modules/plans/service.ts` (the actuals columns and the `done` status); `src/server/{container,request-context}.ts`; `src/ui/{messages,nav}.ts`; `tests/integration/{profile,api}.ts` and `tests/unit/{plans,boundaries}.test.ts`.

### Fixed
- The manual duration floor reused the timer's 300-second rule, refusing valid 1- to 5-minute sessions against a contract that allows 60..86400 s; `validateDuration` now checks the literal bound with `details: { minSeconds: 60, maxSeconds: 86_400 }` (API-ENDPOINTS line 1094, `chk_study_sessions_duration`).
- `listSessions` carried an unused clock context parameter and the route read the clock for it; the signature is now `listSessions(database, userId, query)` and the GET route's dead read is gone.
- The repo-scan boundary test exceeded the 5-second default under v8 coverage instrumentation; the case now carries `{ timeout: 30_000 }`.

### Results
- `npm run verify` exit 0: typecheck, `eslint .`, `Boundary check passed.`, 19 unit files and 101 tests in 12.03 s, 10 integration files and 89 tests in 167.66 s.
- `npx next build`: 49 routes, 3 new in M06 (`/api/app/sessions`, `/api/app/sessions/[sessionId]`, `/sessions`); no static and dynamic sibling conflict.
- `npm run test:coverage` exit 0: all configured floors pass; the sessions module measures 82.77% lines and 70.22% branches, the sessions API 92.59% statements; overall lines measure 50.44% because the UI layer is covered by the browser pass.
- Browser checks in Chromium at 360, 768, 1280 and 2560 px on the production build: A-4 with the add, edit and delete dialogs, the overlap refusal naming the conflicting session, the midnight-crossing row "Spans two days: 30 min and 30 min", the archived-subject "(archived)" label, the three filters, the empty and loading states, the full-height mobile sheet and no horizontal overflow at any width.

### Not changed
- No auto-close, no timer route, no XP or leaderboard awarding, no calendar heatmap, no statistics; FR-040..FR-059 stay with M07 and later milestones, and nothing is committed or tagged by the build session.

## 2026-11-22, M05 study plans

### Added
- [08-build/M05-EVIDENCE.md](08-build/M05-EVIDENCE.md): environment and versions, one section per checkpoint (E01 to E11) with the command and raw output, per-row checklist status, the browser measurements, the four defects found and fixed, the registry order and the Definition of Done check.
- [OPEN-DECISIONS.md](OPEN-DECISIONS.md) section G: the 2026-11-22 M05 approval row answering the delivery report, limited to M05 records and stating that M05 stays open.
- [08-build/M05-COMPLETION-REPORT.md](08-build/M05-COMPLETION-REPORT.md): functionality, files, database changes, tests executed, technical findings, known limitations, remaining tasks, documents updated, Definition of Done level and recommended next milestone.
- [OPEN-DECISIONS.md](OPEN-DECISIONS.md) section C: OD-M36 (the header's Calendar item pointing at `/plan` until A-5 ships).
- Application and tooling: `db/migrations/0005_plan_entries.sql`; `src/modules/plans/**` (3 files); `src/app/api/app/plan-entries/**` (3 route files) covering PLAN-01..PLAN-06; `src/app/plan/page.tsx` (A-6); `src/ui/forms/plan-{dialog,list}.tsx`; the plans entries in the container, the request schemas, the error catalogue, the UI copy, the nav and the coverage config.
- Tests: `tests/unit/plans.test.ts` (19 cases) and `tests/integration/plans.test.ts` (20 cases), taking the unit tier to 18 files and 95 tests and the integration tier to 9 files and 79 tests, plus the plan block in `tests/integration/support/api.ts` and an exams export assertion.

### Changed
- [07-roadmap/MILESTONES.md](07-roadmap/MILESTONES.md): three M05 rows with evidence checked, the Definition of Done row left partial, and an "As built" note recording what shipped, the two warning rules and the open rows.
- [03-architecture/ERROR-HANDLING.md](03-architecture/ERROR-HANDLING.md) section 4: `invalid_date_range` and the note that confirms the plan codes on the plan routes.
- [OPEN-DECISIONS.md](OPEN-DECISIONS.md), [IMPLEMENTATION-READINESS.md](IMPLEMENTATION-READINESS.md) sections 6 and 7, [README.md](../README.md), [docs/README.md](README.md), [DOCUMENTATION-INDEX.md](DOCUMENTATION-INDEX.md): build state, the M05 gate, the M05 execution row and the inventory at 93 documents (13 build records).
- Application and tooling: `src/kernel/{config,errors}.ts` (the plan limits and the five codes); `src/modules/exams/{public,service}.ts` (`upcomingExamsBySubject`); `src/server/{container,request-context}.ts` (the module and the schemas); `src/ui/{format,messages,nav}.ts`, `src/ui/dialog.tsx` and `src/ui/forms/exam-workspace.tsx`; `vitest.config.ts` (the plans floor).

### Fixed
- A `date` column returned as a JavaScript `Date` shifted the exported dates by the host offset in both contributors; `exportPlans` and `exportExams` now select `local_date::text` and `exam_date::text`, and the exams test pins the text shape.
- The filtered list had no way back: an empty result now reads "No planned sessions match these filters" and offers "Clear filters" (AC-FR-037-3).
- The mobile dialog stopped 38 px short of the viewport because the user-agent `max-height` capped the sheet; `PlanDialog` now sets `max-sm:max-h-dvh` with `max-sm:overflow-y-auto`.
- Tailwind v4 removed the pointer cursor that v3 put on buttons, so every enabled control read as non-interactive; a base rule now covers `button:not(:disabled)` and `[role="button"]:not([aria-disabled="true"])`, leaving disabled buttons and native selects alone.

### Results
- `npm run verify` exit 0: typecheck, `eslint .`, `Boundary check passed.`, 18 unit files and 95 tests, 9 integration files and 79 tests in 144.05 s.
- `npx next build`: 46 routes, 29 under `/api/app` of which 3 are M05's, plus `/plan`; no static and dynamic sibling conflict.
- `npm run test:coverage` exit 0: all three configured floors pass, the kernel at 94.94% lines, the exams module at 90.41% and the plans module at 94.57%; overall lines measure 49.96% because the UI layer is covered by the browser pass.
- Browser checks in Chromium at 360, 768, 1280 and 2560 px on the production build: A-6 with both warnings behind one confirmation, the overlap-only warning, the touching-interval case, the read-only past row, the missed mark, the three filters, the clear-filters action, the loading skeleton, the error panel with its retry, the keyboard paths and the full-height mobile sheet; no horizontal overflow at any of the four widths.
- A second `npm run verify` on the owner's commit `aff79f9` exited 0: 18 unit files and 95 tests in 12.12 s and 9 integration files and 79 tests in 204.14 s; the cursor rule above came after that commit and `npx next build` on it exited 0 in 37.93 s.

### Not changed
- No actual value, no `done` status, no session link, no plan generation, no calendar page, no to-do and no statistics behaviour; FR-036 and AC-FR-036-* stay with M06 (B-07), and nothing is committed or tagged by the build session.

## 2026-11-21, M04 exams (basic)

### Added
- [08-build/M04-EVIDENCE.md](08-build/M04-EVIDENCE.md): environment and versions, one section per checkpoint (E01 to E11) with the command and raw output, per-row checklist status, the browser measurements at four widths, the four defects found and fixed, the registry order, the derived archive state and the Definition of Done check.
- [08-build/M04-COMPLETION-REPORT.md](08-build/M04-COMPLETION-REPORT.md): functionality, files, database changes, tests executed, technical findings, known limitations, remaining tasks, documents updated, Definition of Done level and recommended next milestone.
- [OPEN-DECISIONS.md](OPEN-DECISIONS.md) section C: OD-M33 to OD-M35 (the derived archive state, the date-only edit on an archived exam and the unpaginated upcoming list). Section G: the 2026-11-21 M04 execution row, limited to M04 records and stating that M04 stays open.
- Application and tooling: `db/migrations/0004_exams_and_checklists.sql`; `src/modules/exams/**` (5 files); `src/app/api/app/exams/**` (4 routes); `src/app/exams/**` (2 pages); `src/ui/forms/exam-{dialog,list,workspace}.tsx`; the `exam_auto_archive` scheduled job registered in `src/worker/index.ts`.
- Tests: `tests/unit/exams.test.ts` (7 cases) and `tests/integration/exams.test.ts` (12 cases), taking the unit tier to 17 files and 76 tests and the integration tier to 8 files and 59 tests.

### Changed
- [07-roadmap/MILESTONES.md](07-roadmap/MILESTONES.md): three M04 rows with evidence checked, the Definition of Done row left partial, and an "As built" note recording what shipped, the derived archive rule and the open rows.
- [03-architecture/ERROR-HANDLING.md](03-architecture/ERROR-HANDLING.md) section 4: `invalid_page_size` and `invalid_cursor`, and the EC-008 row now names the checklist drop rather than a readiness note.
- [OPEN-DECISIONS.md](OPEN-DECISIONS.md), [IMPLEMENTATION-READINESS.md](IMPLEMENTATION-READINESS.md) sections 6 and 7, [README.md](../README.md), [docs/README.md](README.md), [DOCUMENTATION-INDEX.md](DOCUMENTATION-INDEX.md): build state, the M05 gate and the inventory at 91 documents (11 build records).
- Application and tooling: `src/kernel/{config,errors}.ts` (the exams limits, the queue name, the cron and two codes), `src/server/{container,request-context}.ts`, `src/ui/{control,messages,nav}.ts(x)`, `vitest.config.ts` (a `src/modules/exams/**` coverage floor beside the kernel one), `tests/integration/support/api.ts` and `tests/integration/profile.test.ts`.

### Fixed
- The exam list answered `topicCount` and `completedCount` as the driver's bigint strings; both counts now cast `::int`, with a regression case.
- A `date` column returned as a JavaScript `Date` shifted every countdown by one day outside UTC; every exam read now selects `exam_date::text`.
- The A-12 tablist used a roving tabindex with no arrow handler, so the Archived tab was unreachable by keyboard; both exam tabs now follow the ARIA arrow pattern.
- The exam list showed "No upcoming exams" during the request; a loading branch now renders five skeletons in an `aria-busy` region with a `role="status"` label.

### Results
- `npm run verify` exit 0: typecheck, `eslint .`, `Boundary check passed.`, 17 unit files and 76 tests, 8 integration files and 59 tests in 140.70 s against PostgreSQL 18.6.
- `npx next build`: 43 routes, 26 under `/api/app` of which 4 are M04's, plus `/exams` and `/exams/[examId]`; 28 static pages generated; no static and dynamic sibling conflict.
- `npm run test:coverage` exit 0: both configured floors pass, the kernel at 94.94% lines and 77.5% branches and the exams module at 89.93% lines and 87.15% branches; overall lines measure 50.12%, because the UI layer is covered by the browser pass, so the Definition of Done coverage item stays partial.
- Browser checks in Chromium at 360, 768, 1280 and 2560 px: A-12 and A-13 with their empty, loading and error states, the add, edit and change-date dialogs, the checklist tick, arrow-key tabs, the read-only archived exam and no horizontal overflow.

### Not changed
- No commit, no tag, no ADR Accepted, no vendor selected, no open-decision row closed and no requirement baseline approved.
- No readiness score, weight input or label (Phase 2), no plan, session, timer, statistic or note behaviour, and no paging widget on the archived list; M05 is not authorized.

## 2026-11-21, M03 subjects and topics

### Added
- [08-build/M03-EVIDENCE.md](08-build/M03-EVIDENCE.md): environment and versions, one section per checkpoint (E01 to E11) with the command and raw output, per-row checklist status, the browser measurements at four widths, the five defects found and fixed, five deviations and the Definition of Done check.
- [08-build/M03-COMPLETION-REPORT.md](08-build/M03-COMPLETION-REPORT.md): functionality, files, database changes, tests executed, technical findings, known limitations, remaining tasks, documents updated, Definition of Done level and recommended next milestone.
- [OPEN-DECISIONS.md](OPEN-DECISIONS.md) section C: OD-M27 to OD-M32 (the SUBJ-01 topic counts, the M05 archive guard, pointer drag, the archived-subject read-only rule, coverage floors and durable topic events). Section G: the 2026-11-21 M03 execution row, the same day's approval row answering the delivery report, both limited to M03 records and stating that M03 stays open.
- Application and tooling: `db/migrations/0003_subjects_and_topics.sql`; `src/modules/subjects/**` and `src/modules/topics/**`; `src/app/api/app/subjects/**` (8 routes) and `src/app/api/app/topics/**` (3); `src/app/subjects/**`; `src/ui/subject-dot.tsx`, `src/ui/dialog.tsx`, `src/ui/forms/subject-*.tsx` and `src/ui/forms/topic-*.tsx`.
- Tests: `tests/unit/subjects-topics.test.ts` (7 cases) and `tests/integration/subjects.test.ts` with `tests/integration/topics.test.ts` (11 and 9 cases), taking the unit tier to 16 files and 69 tests and the integration tier to 7 files and 47 tests.

### Changed
- [07-roadmap/MILESTONES.md](07-roadmap/MILESTONES.md): four M03 rows with evidence checked, the Definition of Done row left partial, an "As built" note recording what shipped, the deviations and the open rows, and the 2026-11-21 approval sentence answering the delivery report.
- [03-architecture/ERROR-HANDLING.md](03-architecture/ERROR-HANDLING.md) section 4 and [03-architecture/MODULE-BOUNDARIES.md](03-architecture/MODULE-BOUNDARIES.md) section 3: seven error codes, including the one retryable conflict, and the archive-guard verdict shape.
- [OPEN-DECISIONS.md](OPEN-DECISIONS.md), [IMPLEMENTATION-READINESS.md](IMPLEMENTATION-READINESS.md) sections 6 and 7, [README.md](../README.md), [docs/README.md](README.md), [DOCUMENTATION-INDEX.md](DOCUMENTATION-INDEX.md): build state, the M03 approval, the M04 gate and the inventory at 89 documents (9 build records).
- Application and tooling: `src/kernel/{config,errors,idempotency,registries}.ts` (the PostgreSQL idempotency store, the archive guard, the palette keys and limits), `src/server/{request-context,container}.ts`, `src/ui/{control,format,messages,nav}.ts(x)`, `src/ui/forms/feedback.ts`, `src/app/globals.css` (the ten subject tokens), `tests/integration/support/{api,ownership}.ts` and `tests/integration/profile.test.ts`.

### Results
- `npm run verify` exit 0: typecheck, `eslint .`, `Boundary check passed.`, 16 unit files and 69 tests, 7 integration files and 47 tests in 132.69 s against PostgreSQL 18.6.
- `npx next build`: 37 routes, 22 under `/api/app` of which 11 are M03's, plus `/subjects` and `/subjects/[subjectId]`; 26 pages generated; no static and dynamic sibling conflict.
- Browser checks in Chromium at 360, 768, 1280 and 2560 px: A-7 and A-8 with their empty, loading and error states, keyboard reorder, archive and restore, the paste preview and its 200-line cap, no horizontal overflow and no target between 24 and 44 px.

### Not changed
- No commit, no tag, no ADR Accepted, no vendor selected, no open-decision row closed and no requirement baseline approved.
- No session, timer, plan, to-do, note or exam behaviour, no pointer drag reorder and no readiness job; M04 is not authorized.

## 2026-11-20, M02 authentication and profile

### Added
- [08-build/M02-EVIDENCE.md](08-build/M02-EVIDENCE.md): environment and versions, one section per checkpoint with the command and raw output, per-row checklist status, eleven limitations and the Definition of Done check.
- [08-build/M02-COMPLETION-REPORT.md](08-build/M02-COMPLETION-REPORT.md): functionality, files, database changes, tests executed, technical findings, known limitations, remaining tasks, documents updated, Definition of Done level and recommended next milestone.
- [OPEN-DECISIONS.md](OPEN-DECISIONS.md) section C: OD-M24 (password-reset mail transport), OD-M25 (account-column export coverage) and OD-M26 (the ADR-004 amendment). Section G: the 2026-11-20 M02 execution row and the approval row answering the delivery report, both limited to M02 records and stating that M02 stays open.
- Application and tooling: `src/kernel/{crypto,http,rate-limit,jobs}.ts`; `src/modules/auth/**` (8 files), `src/modules/profile/**` (2), `src/modules/notifications/public.ts`; `src/server/{container,request-context,session}.ts`; `src/app/api/app/auth/**` (9 routes), `src/app/api/app/profile/**` (2), `src/app/api/auth/callback/google/route.ts`; `src/app/{page,login,signup,forgot-password,reset-password,welcome,settings}/**`; `src/ui/**` with `src/ui/forms/**`; `db/migrations/0002_auth_and_profile.sql`; the `auth_cleanup` scheduled job registered in `src/worker/index.ts`.
- Tests: five unit files (`auth-password`, `auth-device-label`, `auth-google-state`, `rate-limit`, `profile-defaults`), taking the unit tier to 15 files and 59 tests; three integration files (`auth`, `profile`, `auth-cleanup`) with `tests/integration/support/{api,environment,ownership}.ts`, taking the integration tier to five files and 27 tests.

### Changed
- [07-roadmap/MILESTONES.md](07-roadmap/MILESTONES.md): the four M02 rows with evidence checked, the three open rows left unchecked, and an "As built" note recording what shipped and what is deferred.
- [OPEN-DECISIONS.md](OPEN-DECISIONS.md), [IMPLEMENTATION-READINESS.md](IMPLEMENTATION-READINESS.md) sections 6 and 7: the M02 execution state, the open M02 rows and the M03 gate.
- [README.md](../README.md), [docs/README.md](README.md), [DOCUMENTATION-INDEX.md](DOCUMENTATION-INDEX.md): build state and the inventory at 87 documents (7 build records).
- `.env.example`: the email sink, the optional Google variables and the trusted proxy hops. `.gitignore`: local run output under `.artifacts/` is ignored, except the tracked M00 OpenAPI diff.

### Results
- `npm run verify` exit 0: typecheck, `eslint .`, `Boundary check passed.`, 15 unit files and 59 tests, 5 integration files and 27 tests against PostgreSQL 18.6.
- `npx next build`: 24 route entries; every route is dynamic because the root layout reads the session and theme cookies.
- Browser checks in Chromium: sign-up, sign-in, sign-out, profile save, six of six theme switches, sign-in management, the age gate, three guard redirects, zero targets under 44 px and zero horizontal overflow on eight pages at 360, 768, 1280 and 2560 px, no console errors.

## 2026-11-19, M01 project foundation

### Added
- [08-build/M01-EVIDENCE.md](08-build/M01-EVIDENCE.md): environment and versions, one section per CI stage and runtime check with the command and raw output, per-row checklist status, nine limitations and the Definition of Done check.
- [08-build/M01-COMPLETION-REPORT.md](08-build/M01-COMPLETION-REPORT.md): functionality, files, database changes, tests executed, technical findings, known limitations, remaining tasks, documents updated, Definition of Done level and recommended next milestone.
- [OPEN-DECISIONS.md](OPEN-DECISIONS.md) section G: the 2026-11-20 row recording the M01 execution and close-out, limited to M01 records and stating that M01 stays open.
- Application and tooling: `src/kernel/{config,env,errors,idempotency,logger,outbox,registries,time}.ts`, `src/app/{layout,error,not-found}.tsx` with `globals.css`, `src/app/api/health/route.ts`, `src/app/unsupported-browser/page.tsx`, `src/ui/shell.tsx`, `src/ui/focus-heading.tsx`, `src/ui/nav.ts`, `src/worker/index.ts`, `tools/boundaries.ts`, `scripts/{check-boundaries,apply-migrations}.ts`, `db/migrations/0001_shared_kernel.sql`, `Dockerfile`, `.github/workflows/ci.yml`, `tsconfig.json`, `next.config.ts`, `postcss.config.mjs`, `eslint.config.mjs`, `vitest.config.ts`, `.env.example`, `README.md`.
- Tests: 10 unit files (35 tests) and two integration files (6 tests) plus the boundary fixtures.

### Changed
- [07-roadmap/MILESTONES.md](07-roadmap/MILESTONES.md): M01 rows with evidence are checked and an "As built" note records the deferred deliverables; M11 and M14 dependencies, the M02 database list and acceptance rows, and the M05 and M06 requirement split were corrected.
- [03-architecture/MODULE-BOUNDARIES.md](03-architecture/MODULE-BOUNDARIES.md): section 8 now records the implemented checker and its fixtures; section 7 no longer claims no files exist in the phase.
- [04-database/DATA-DICTIONARY.md](04-database/DATA-DICTIONARY.md): `idempotency_keys` records that it ships in M02 with the `users` foreign key.
- [README.md](README.md), [DOCUMENTATION-INDEX.md](DOCUMENTATION-INDEX.md), [IMPLEMENTATION-READINESS.md](IMPLEMENTATION-READINESS.md) and [OPEN-DECISIONS.md](OPEN-DECISIONS.md): inventory at 84 documents, M01 authorization and scope.

### Results
- Boundaries, typecheck, lint, 35 unit tests, 6 integration tests and the production build pass on Node 24.13.1, TypeScript 6.0.3, Next.js 16.4.6, pg-boss 12.38.2, PostgreSQL 18.6 (embedded).
- The worker dispatches a committed outbox row exactly once; a rollback leaves no row; a duplicate `idempotency_key` is rejected by the database.
- The shell and the three system pages answer in Chromium at 360 px and 1280 px with no horizontal scroll, contrast above 7:1, a working skip link and no console errors.

### Not changed
- No ADR is Accepted, no open-decision row is closed, no vendor is selected and no requirement baseline is approved.
- No product page, no module directory and no user table exists; M02 is not authorized.
- Stage 8 (staging deploy), stage 5 (preview environment), axe and the container image build are unexecuted; each names its cause in the evidence file.

## 2026-11-18, M00 close-out

### Added
- [08-build/M00-COMPLETION-REPORT.md](08-build/M00-COMPLETION-REPORT.md): M00 functionality, files, database changes, tests, results, limitations, remaining tasks and next milestone.
- [08-build/M00-EVIDENCE.md](08-build/M00-EVIDENCE.md): teardown results and the secret-scan record.

### Changed
- Added M00 evidence sections to [ADR-004](adr/ADR-004-authentication.md), [ADR-005](adr/ADR-005-background-jobs.md), [ADR-008](adr/ADR-008-api-strategy.md) and [ADR-009](adr/ADR-009-deployment-platform.md). Every status stays Proposed.
- Updated [DATABASE-DESIGN.md](04-database/DATABASE-DESIGN.md), [OPENAPI-PLAN.md](06-api-integrations/OPENAPI-PLAN.md), [EXTERNAL-INTEGRATIONS.md](06-api-integrations/EXTERNAL-INTEGRATIONS.md) and [TECHNOLOGY-DECISIONS.md](03-architecture/TECHNOLOGY-DECISIONS.md) with the local evidence and the vendor gaps.
- Added the OD-S02 to OD-S06 evidence table and the close-out record to [OPEN-DECISIONS.md](OPEN-DECISIONS.md); no row was closed.
- Updated [MILESTONES.md](07-roadmap/MILESTONES.md), [IMPLEMENTATION-READINESS.md](IMPLEMENTATION-READINESS.md), [README.md](README.md) and [DOCUMENTATION-INDEX.md](DOCUMENTATION-INDEX.md) for the results and the 83-document inventory.

### Results
- TS-01, TS-02, TS-04 and TS-05 PASS. TS-03, TS-06, TS-07 and TS-09 PARTIAL. TS-08 DEFERRED.
- The spike worktree and branch were deleted; the scratch database and local environment file were removed; the evidence survived.
- The secret scan found no environment secret value in tracked files. The main commit advanced to `c8f151e` and contains no spike source.

### Not changed
- No ADR is Accepted, no OD-S02 to OD-S06 row is closed, no vendor is selected, no requirement baseline is approved, and no production code, migration or seed exists. M01 and Build Mode remain unauthorized.

## 2026-11-18, M00 charter approved

### Added
- [08-build/M00-IMPLEMENTATION-PLAN.md](08-build/M00-IMPLEMENTATION-PLAN.md): approved M00 charter, requirements mapping, scope, 14-task checklist, order, test protocols, documentation changes and risks.
- [08-build/M00-EVIDENCE.md](08-build/M00-EVIDENCE.md): evidence template for the nine protocols.

### Changed
- Recorded M00 authorization in [OPEN-DECISIONS.md](OPEN-DECISIONS.md) section G and in the [IMPLEMENTATION-READINESS.md](IMPLEMENTATION-READINESS.md) gate model.
- Updated the inventory counts in README.md and DOCUMENTATION-INDEX.md for the new build record.

### Not changed
- No ADR is Accepted, no requirement or baseline is approved, no application code or migration exists, and no milestone other than M00 is authorized.

## 2026-11-17, Phase 8 audit refresh

Audit basis: commit `8e9ef3c` plus the working-tree documentation state.

### Changed
- Corrected the inventory to 80 Markdown documents: 73 baseline documents and 7 Phase 8 documents.
- Replaced unsupported 100% readiness and 92% clean-FR claims with a reproducible trace metric and categorical gate result.
- Reclassified global, M00 and milestone-specific blockers to remove the D-01/D-02/M00 authorization cycle.
- Expanded the final review and open-decision register with product, timer, privacy, recovery, UI, API, security and testing blockers found in the full audit.
- Marked unsupported and inherited trace links explicitly; no proposed requirement or architecture decision was approved or changed.

### Findings
- Verdict remains: not ready for Build Mode.
- The refreshed report consolidates blockers into 12 critical categories.
- Strict Flow00 trace completeness is 66.5% (`654 / 984`) before inherited design and entity context is accepted as row-level evidence.
- Approval evidence is `0 / 80`; critical product, security, timer, deletion/recovery and milestone-contract decisions remain open.

## Initial Phase 8 audit snapshot

### Added
- README.md, DOCUMENTATION-INDEX.md, IMPLEMENTATION-READINESS.md, FINAL-ARCHITECTURE-REVIEW.md, OPEN-DECISIONS.md, this CHANGELOG.md.
- TRACEABILITY-MATRIX.md: 164 requirements linked to module, tables, endpoints, pages, milestone, acceptance criteria and planned test cases.

### Changed
- None. No approved document was edited. All corrections are recommendations in FINAL-ARCHITECTURE-REVIEW.md and OPEN-DECISIONS.md awaiting owner approval.

### Findings
- Initial snapshot recorded 6 critical and 31 major findings. The 2026-11-17 full audit supersedes those counts and retains the same not-ready verdict.

## Earlier phases (from repository history)

| Phase | Content |
|---|---|
| 1 | Product discovery and requirement analysis |
| 2 | PRD, functional and non-functional requirements, acceptance criteria |
| 3 | SDD, system architecture, ADR-001..011 |
| 4 | Database design and ERDs |
| 5 | UI/UX and design system |
| 6 | API and external integration design |
| 7 | Development roadmap and implementation plan |
