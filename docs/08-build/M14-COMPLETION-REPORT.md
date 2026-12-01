# M14 Completion Report

> Status: M14 execution record, 2026-12-01, awaiting the owner's approval and tag. Commands, raw output, the browser measurements and the defects found are in [M14-EVIDENCE.md](M14-EVIDENCE.md). M14 is built and verified; its Definition of Done row stays partial for the same three reasons as M01 to M13: the by-layer coverage floors the document names are neither enforced nor met (OD-M31), axe cannot run in this tree and no screen reader was driven, and the `m14-done` tag is the owner's step. No ADR is Accepted, no vendor is selected, no OD row is closed, and nothing is committed, staged or tagged by me.

M14 is the milestone that has to touch every module without owning any of them. The user profile module owns the export and deletion contracts, and every other module that stores a `user_id` had to register a purge handler and, for the data it owns, an export contributor. Twelve purge handlers and ten export contributors are registered in `src/server/container.ts`, and `tests/unit/purge-coverage.test.ts` reads the migrations and fails when a table carrying `user_id` has no handler, so a future milestone that adds a table cannot silently escape the purge.

Deletion is immediate in effect and bounded in time: PROF-04 takes a typed `DELETE` confirmation plus exactly one proof (the credential password, or a Google ID token bound to the stored provider link), blocks the account, revokes every session, emits `account.purge.<userId>` on the outbox, and the worker purges the rows in dependency order and deletes the export files. The audit row in `account_deletion_log` survives the purge because it carries no foreign key, and the `runBackupRepurge` entry point re-runs the same handlers against a restored copy.

Export is a snapshot on local disk, offered as CSV (a ZIP of one file per section) and as JSON (one key per section plus `profile`). The CSV writer prefixes a formula-leading cell with `'` (API-SECURITY section 5), the ZIP is hand-rolled with `deflateRawSync` and a fixed DOS stamp so two runs of the same data produce identical bytes, and the quota is one running export plus five per rolling 24 hours, guarded by a partial unique index rather than by a read-then-write check.

Two properties drove the implementation. The first is that the purge order is a contract, not an implementation detail: Timer goes before Sessions and Subjects because a live run references both through a `NO ACTION` edge, Sessions go before Plans, and Exports go before Auth because the auth handler deletes the `users` row and the file keys must be read before the rows cascade away. The second is that the export must be produced by the process that actually runs the job: the registries are per process, and the first worker build wrote a 22-byte archive that it marked completed, which is the defect that the browser pass of this milestone caught.

Everything M14 claims is proven by a command run in this repository: typecheck, lint, the boundary check, unit and integration suites against PostgreSQL 18.6, a production build with 89 route rows, a coverage run, a 10,000-session export measured at 810 ms against the 60 s bound, and a browser pass at 360, 768, 1280 and 2560 over a real export and a real deletion.

## 2. Scope and authorization

| Item | Record |
|---|---|
| Milestone | M14 Data export and account deletion ([MILESTONES.md](../07-roadmap/MILESTONES.md)) |
| Authorization | Owner instruction "started" in the build session, recorded in [OPEN-DECISIONS.md](../OPEN-DECISIONS.md) section G, 2026-12-01 |
| Repository | `D:/Portofolio/Lumora`, branch `main`. The M14 work is in the owner's commit `74434ae` "update profile & bugs" (2026-12-01 15:02 +07:00); the files this pass changed after that commit are listed in section 4. No commit, stage or tag was made by me, and `git tag` lists no tag in this repository |
| In scope | A-15 export and delete sections at `/settings/data`; FR-007, FR-130, FR-131, FR-132; BR-032; NFR-005, NFR-031, NFR-032, NFR-104; EC-019, EC-027; PROF-04 to PROF-08 |
| Out of scope | Any new module; a second storage backend (the file store is local disk); Phase 2 notification work; the M15 hardening pass; a data-export format the specification does not name |
| Build Mode rules | No invented specification: every endpoint, message, quota and state traces to FR-007, FR-130 to FR-132, NFR-005, NFR-031, NFR-032, NFR-104, PROF-04 to PROF-08 or a named document section. No open decision was resolved silently: the deviations this pass had to make are listed in sections 5 and 8 and in the record, and M14 closes none |

## 3. Functionality delivered

| Area | What exists now | Proof |
|---|---|---|
| Export request (PROF-05, FR-131) | `POST /api/app/exports` with `format` `csv` or `json`, an `idempotency-key`, a 202 carrying the row, and `export_limit_reached` when one export is already running or five have been created in the last 24 hours | `tests/integration/profile-data.test.ts`, browser check in E06 |
| Export list and status (PROF-06, PROF-07) | the last five rows for the user with `progressPercent` while running, the file size and expiry when completed, and a `failed` row with its code; `export_not_ready` for a download of a running row | `tests/integration/profile-data.test.ts`, browser check in E06 |
| Export download (PROF-08) | `GET /api/app/exports/{id}/download`, owner checked, `application/zip` or `application/json`, `content-disposition` with `lumora-export-<id>.<ext>`, `nosniff` and `no-store`; the bytes are written and read through `ExportFileStore`, a local directory under `EXPORT_DIR` | `tests/integration/profile-data.test.ts`, browser check in E06 |
| CSV archive (FR-130) | nine section files with a union-of-keys header so no row loses a column, a `'` prefix on a formula-leading cell, and a hand-rolled ZIP whose entries inflate back to the CSV text | `tests/unit/profile-data.test.ts`, `tests/integration/profile-data.test.ts`, browser check in E06 |
| JSON export (FR-131) | one key per section plus `profile`, read through `LEFT JOIN users` so the account email, `email_verified` and `age_confirmed_at` travel with the profile | `tests/integration/profile-data.test.ts` |
| Export generation and expiry | `generateExport` writes the file and the row in one pass, `runExportGeneration` marks the row `failed` before the error leaves so a failed job cannot leave a running row that blocks the quota, the previous worker bug is now refused by an empty-registry guard, and `exportExpiryJob` removes the file and the row hourly | `tests/unit/profile-data.test.ts`, `tests/integration/profile-data.test.ts`, browser check in E06 |
| Purge completeness (NFR-031, NFR-032) | `purgeAccount` runs every handler in registration order and returns the row counts, the daily `account_purge` sweep catches an account that was never purged, and `runBackupRepurge` re-runs the same handlers against a restored copy | `tests/unit/purge-coverage.test.ts`, `tests/integration/profile-data.test.ts` |
| Account deletion (PROF-04, FR-007) | the danger-zone dialog with the typed `DELETE` confirmation and one proof, `invalid_credentials` for a wrong password or a Google subject that does not match the stored link, the account blocked, every session revoked, the audit row written, and the outbox event emitted in the same transaction | `tests/unit/profile-data.test.ts`, `tests/integration/profile-data.test.ts`, browser check in E06 |
| `/settings/data` (A-15) | the export panel with both buttons, the polling progress bar with `aria-valuetext`, the quota message, the per-row size and expiry, the danger zone with its dialog, and the Google reauthentication helper; reachable from the `Data` navigation entry | browser check in E06 |
| Jobs | `export_generation` and `account_purge` as event jobs on the outbox, `export_file_expiry` hourly and `account_purge_sweep` daily at `0 4 * * *` as scheduled jobs, and `backup_repurge` behind the manual restore path; the worker registers its own handlers and contributors before the queues start | browser check in E06 (a worker-generated archive), `tests/integration/profile-data.test.ts`, `tests/unit/profile-data.test.ts` |

## 4. Files

New:

| Path | Role |
|---|---|
| `db/migrations/0011_profile_data.sql` | `data_exports` with the partial unique index that allows one running export per user and the check that `file_key` exists exactly when the row is completed, and `account_deletion_log` with no foreign key so the audit row survives the purge |
| `src/modules/profile/exports.ts` | the export contract: `buildCsv`, `buildJson`, `buildZip`, `createLocalExportFileStore`, `generateExport`, `failExport`, `runExportGeneration`, `readExportFile`, `listExports`, `createExport`, `purgeExports`, `expireExports`, `exportExpiryJob` |
| `src/modules/profile/deletion.ts` | `requestAccountDeletion`, `purgeAccount`, `accountPurgeJob`, `runBackupRepurge` and the ordered handler run |
| `src/app/api/app/account/deletion/route.ts` | PROF-04, same-origin, rate limited, idempotent |
| `src/app/api/app/exports/route.ts` | PROF-05 create and PROF-06 list |
| `src/app/api/app/exports/[exportId]/route.ts` | PROF-07 status |
| `src/app/api/app/exports/[exportId]/download/route.ts` | PROF-08 streaming download with its headers |
| `src/app/settings/data/page.tsx` | A-15 server page: the session guard and the initial rows |
| `src/ui/forms/data-export.tsx` | the export client: both request buttons, the progress poll, the quota message, the row list and its download control |
| `src/ui/forms/delete-account.tsx` | the danger zone: the dialog, the typed confirmation, the password field and the reason for the reauthentication |
| `src/ui/forms/google-reauth.ts` | the client-safe Google reauthentication helper that returns an ID token for the deletion proof |
| `tests/unit/profile-data.test.ts` | the CSV safety rule, the ZIP container, the JSON shape, the PROF-04 proof rules and the empty-registry guard |
| `tests/unit/purge-coverage.test.ts` | reads the migrations and fails when a table with `user_id` has no purge handler, and when a registered handler has no table |
| `tests/integration/profile-data.test.ts` | the export lifecycle, the 10,000-session budget, the JSON shape, the ownership cases, the purge walk and the backup re-purge over real rows |
| `docs/08-build/M14-EVIDENCE.md` | the checkpoint record: E01 to E07 with the commands and the observed output |
| `docs/08-build/M14-COMPLETION-REPORT.md` | this record |

Changed:

| Path | Change |
|---|---|
| `src/kernel/config.ts` | the `export` block: 48-hour lifetime, one running export, five per 24 hours, the two queue names and the row limit of the list |
| `src/kernel/env.ts`, `.env.example` | `EXPORT_DIR`, optional, defaulting to `.artifacts/exports` |
| `src/kernel/errors.ts` | `export_limit_reached`, `export_not_ready` |
| `src/kernel/jobs.ts` | the scheduled job and event job interfaces the worker uses |
| `src/kernel/outbox.ts` | the `./config.js` specifier became `./config`, which is the form Turbopack resolves with `moduleResolution: "bundler"` |
| `src/modules/profile/service.ts` | `exportProfile` reads the account row through `LEFT JOIN users` so the profile section carries the email (closes OD-M25) |
| `src/modules/profile/public.ts` | the export and deletion contract |
| `src/server/container.ts` | the twelve purge handlers and ten export contributors, with the order comment that explains why Exports purge before Auth |
| `src/server/request-context.ts` | the four request schemas and the deletion body with its two alternative proofs |
| `src/ui/nav.ts` | the `Data` entry at `/settings/data`, and the settings sub-nav entry |
| `src/ui/messages.ts`, `src/ui/forms/sign-in-form.tsx` | the `?notice=deleted` line on the login page |
| `src/ui/control.tsx` | the `danger` button variant |
| `src/worker/index.ts` | the two scheduled jobs and the three event jobs |
| `tests/integration/profile.test.ts` | the purge-order contract now names `exports` before `auth` and says why |
| `tests/integration/support/api.ts` | the export helpers the integration file uses |

Changed in this pass after the owner's commit `74434ae`:

| Path | Change |
|---|---|
| `src/kernel/outbox.ts` | the `./config.js` specifier became `./config`, the form Turbopack resolves with `moduleResolution: "bundler"`; the `.js` form failed the whole production build |
| `src/worker/index.ts` | `registerContributions(jobs)` runs before the queues start, so the worker registers the purge handlers and the export contributors in its own process |
| `src/modules/profile/exports.ts` | `generateExport` throws `internal_error` when the contributor registry is empty, so a misconfigured process fails the row instead of shipping an empty archive |
| `src/modules/profile/service.ts` | `exportProfile` joins `users` so the profile section carries the account email, the verification flag and the age confirmation (closes OD-M25) |
| `src/modules/timer/service.ts` | `exportTimer` returns the run rows and the settings row, discriminated by `kind`, because `purgeTimer` deletes `timer_settings` too |
| `src/ui/forms/data-export.tsx` | the completed row's `Download` control is `inline-flex min-h-11 items-center`, so it is a 44 px target |
| `tests/integration/profile.test.ts` | the purge-order contract names `exports` before `auth`, with the cascade reason |
| `tests/integration/profile-data.test.ts` | the seeded user now PATCHes the timer settings, and a case asserts the timer section carries the settings row |
| `tests/unit/profile-data.test.ts` | a case asserts the empty-registry guard fails the row and writes no file |
| `tests/integration/analytics.test.ts` | the three STAT-06 plan entries start at a fixed 2031 instant and are backdated, so the fixture no longer rots as the clock passes 2026-12-01 |
| `tests/integration/dashboard.test.ts` | the `study` helper ages each run by two seconds more than its length, so a sub-second clock disagreement cannot make a 60-second run under a minute |
| `vitest.config.ts` | a `src/modules/profile/**` coverage floor at 80 statements and lines and 70 branches and functions, the same as the eight modules before it |

## 5. Database changes

`db/migrations/0011_profile_data.sql`, the eleventh migration:

- `data_exports`: `id`, `user_id` (cascade), `format` (`csv` or `json`), `status` (`running`, `completed`, `failed`), `progress_percent`, `file_key`, `file_bytes`, `error_code`, `snapshot_at`, `expires_at`, `completed_at`, `created_at`, `updated_at`. Two constraints carry the rules the endpoints rely on: `CHECK (file_key IS NOT NULL) = (status = 'completed')` and a partial unique index on `(user_id)` where `status = 'running'`, which turns a concurrent second request into `23505` and therefore `export_limit_reached` instead of two running jobs.
- `account_deletion_log`: `user_id` as the primary key, `requested_at` and `purged_at`, with **no** foreign key to `users`. The absent foreign key is the point: the register has to outlive the `users` row it describes, and BACKUP-RESTORE section 3 step 5 reads it after a restore to purge every listed `user_id` whose account came back with the data.

Two decisions the milestone had to make, both recorded because they change what a reader of the specification sees:

- **The CSV archive carries nine files where AC-FR-130-1 names seven.** The acceptance criterion lists subjects, sessions, plan entries, to-dos, notes and exams (plus the profile), and Timer and Goals were not named. Both own user data that the purge deletes, and NFR-032 forbids dropping user-owned data from the export, so both ship as sections and the deviation is stated rather than silently omitted.
- **The ZIP container is the PROF-08 proposal.** The endpoint specification names the MIME type and the filename but not the container; a ZIP of one CSV per section was chosen because a single CSV cannot carry nine different column sets, and the writer is hand-rolled so the archive is byte-stable.

## 6. Tests executed and results

Every command below was run on the tree this report describes, after the last source edit and after both integration-fixture fixes. Times are the wall clock the harness printed.

| Command | Result |
|---|---|
| `npm run verify` | exit 0, 323.41 s. `tsc --noEmit` and `eslint .` clean, boundary check passed, unit 30 files / 229 tests, integration 18 files / 231 tests |
| `npx vitest run --project integration tests/integration/profile-data.test.ts` | exit 0, 12 cases in 25.71 s, including AC-FR-007, AC-FR-130, AC-FR-131, AC-FR-132 and AC-E2E-09 |
| `npx vitest run --project integration tests/integration/auth.test.ts` | exit 0, 12 cases in 27.97 s, run alone after the one harness timeout E01 records |
| `npx vitest run --project integration tests/integration/analytics.test.ts` | exit 0, 20 cases in 22.41 s |
| `npx vitest run --project integration tests/integration/dashboard.test.ts` | exit 0, 7 cases in 12.69 s |
| `npm run test:coverage` | exit 0, 332.62 s, 48 files / 460 tests, 46.12 statements, 36.55 branches, 43.36 functions, 46.97 lines over the whole tree; every module floor passes, including the `src/modules/profile/**` floor this milestone adds |
| `npx next build` | exit 0, 33.71 s, 62 static pages, 89 route rows, the five M14 routes present and no route removed |
| NFR-005 export measurement | the integration case logs `export of 10,000 sessions took 810 ms` against the 60 s bound |
| Browser pass | 12 screenshots over a live server and worker at 360, 768, 1280 and 2560 px on `/settings/data` |

What the browser pass proved, per the DoD rows that no automated test can reach:

| Check | Observation |
|---|---|
| Export, empty state | the page offers both formats with the quota line and no stale rows |
| Export, running | the progress bar reads `aria-valuetext="0%"` and polls the status resource until it completes |
| Export, completed | the row reads `Ready, 2.6 KB.` and Download is a 44 px target |
| Download | `200`, `application/zip`, `attachment; filename="lumora-export-<id>.zip"`, 2,634 bytes, the bytes start with `PK`; the archive holds nine entries and ten data rows (exams 1, plans 1, timer 1, sessions 2, goals 1, tasks 1, notes 1, subjects 1, topics 1) |
| Quota | the sixth request in the window answers `429` with `export_limit_reached` and `{running: 1, limit: 5, used: 2}` |
| Delete dialog | a wrong password prints `Email or password is not correct.` and the dialog stays open |
| Deletion | the accepted request lands on `/login?notice=deleted`, the notice reads `Your account is scheduled for deletion. Every session is signed out.`, the session cookie is gone, and a second visit lands on `/login?notice=expired` |
| Layout at four widths | `scrollWidth` equals the viewport at 360, 768, 1280 and 2560 px, page heights 1,219 / 1,361 / 1,105 / 981 / 981, 23 or 24 interactive elements with the only sub-44 px targets being `Skip to main content` and the closed dialog's own buttons |

The twelve captures are the `.artifacts/m14-*.png` files in the tree; the raw measurements behind the last three rows are in the harness's `m14-report.json` in the session temp directory, and the harness notes and the environment are in [M14-EVIDENCE.md](M14-EVIDENCE.md) E06.

## 7. Technical findings and defects fixed

Six defects were found and fixed in this pass.

| Defect | Cause | Fix and the check that covers it |
|---|---|---|
| `npx next build` failed with `Module not found: Can't resolve './config.js'` | `src/kernel/outbox.ts` imported the kernel config with a `.js` specifier, which `moduleResolution: "bundler"` does not resolve for Turbopack | the specifier is `./config`; the production build exits 0 and E06 runs against that build |
| Exports generated by `npm run worker` were 22-byte archives (`PK\005\006`, the end-of-central-directory record only) that the row marked `completed` | the worker never called `registerContributions`, and the registry is per process, so `generateExport` found no contributor and wrote nothing | `src/worker/index.ts` calls `registerContributions(jobs)` before the queues start, and `generateExport` throws `internal_error` when the contributor list is empty so an unregistered process fails the row instead of shipping an empty archive; the unit case pins the guard and E06 downloads a 2,634-byte archive with nine entries and ten data rows |
| The same missing registration also left the worker without purge handlers, so a purge would have removed the rows and left the export files on disk | same root cause | the single registration call covers both registries; E06 proves the export path and `tests/integration/profile-data.test.ts` proves the file removal on purge |
| The profile section carried no account email | `exportProfile` read `user_profiles` only; OD-M25 was open on exactly this | the read joins `users` for `email`, `email_verified` and `age_confirmed_at`, and the integration case asserts `{ email, timezone }` |
| `timer_settings` was deleted by the purge and missing from the export | the contributor returned `timer_runs` only | the timer section carries the runs and one settings row discriminated by `kind`, with a comment naming NFR-032; the integration case asserts the settings row for an account that never started a run |
| The `Download` control in a completed export row measured 19 px high | it was a bare text link inside a paragraph | `inline-flex min-h-11 items-center`; the browser pass re-measured every interactive element at four widths and no control the milestone adds is under 44 px |

Four further corrections belong to the same pass, three of them in tests the milestone did not write:

- `tests/integration/profile.test.ts` still asserted the M13 purge order and failed. The contract now names `exports` before `auth`, because the auth handler deletes the `users` row and cascades `data_exports` away, so the file keys have to be read first.
- `exportProfile`'s select and the export fixtures were written before the palette rule was applied: `subjects.color` is a palette **key**, not a hex value. The throwaway browser seed sent a hex and the API answered `validation_field` with `rule: "enum"`, which is the behaviour the subject schema promises.
- `tests/integration/analytics.test.ts` created its two STAT-06 plan entries at `2026-12-01T10:00:00Z` and `2026-12-02T10:00:00Z`, fixed instants chosen as "the future" when M12 was written. The clock reached the first of them during this pass, so PLAN-02's future rule answered `validation_failed` with `{path: "startsAt", rule: "future"}` and the case, plus the coverage run that contains it, failed once and only once the date passed. Both entries, and the third in the case below them, now start at a fixed 2031 instant and are backdated before they assert, so the fixture cannot rot again; the file exits 0 with 20 cases in 22.41 s.
- `tests/integration/dashboard.test.ts` failed three cases in one coverage run and none when run alone: the `study` helper aged the run by exactly `minutes * 60` seconds, and `elapse` writes the segment start from the database's `now()` while the stop measures against the application's clock, so any sub-second disagreement between the two shortens the measured run. Under load that turned 60 seconds of study into 59, so the stop discarded it ("expected 'discarded' to be 'saved'"), and turned 2,700 into 2,699 ("expected 2699 to be greater than or equal to 2700"). The helper now ages the run by two extra seconds and still asserts at least `minutes * 60`; the file exits 0 with 7 cases in 12.69 s.

The browser harness itself needed three corrections, recorded as harness notes rather than product defects: `tab.observe()` times out on the polling page, `waitForUrl` waits for a navigation event that a client-side `window.location.assign` does not raise, and a `text/Delete account` selector matches the dialog's own hidden submit button before the opener, so the opener is addressed as `role/button[name="Delete account"]`.

## 8. Known limitations

| Limitation | State |
|---|---|
| Nine CSV sections against AC-FR-130-1's seven | deliberate, recorded in section 5 and in the record; Timer and Goals own user data the purge deletes |
| The file store is local disk under `EXPORT_DIR` | sufficient for this single-instance build; a second instance would need a shared store, and NFR-031's backup re-purge is the compensating control |
| `snapshot_at` is the instant of the request while the contributors read at the instant the job starts | a few seconds apart with the current queue; the row records both instants |
| The file lifetime is 48 hours | API-SCHEMAS and OD-M16 record 48 hours; BACKGROUND-JOBS still says 24 hours in one sentence, which the record names rather than silently reconciling |
| The Google reauthentication branch is unexercised | it needs a live Google client, the same U-5 gap M02 recorded; the password branch is proven end to end |
| `account_deletion_log` and `idempotency_keys` have no purge handler | by design: the first is the audit trail, the second carries no personal data and expires on its own schedule; both are named in the purge-coverage test's allow list |
| Coverage floors | unmet and unenforced, the OD-M31 gap every milestone since M01 records |
| axe and a screen reader | no browser-automation dependency is installed in this tree, so both halves of that Definition of Done row stay open |

## 9. Remaining tasks

- The owner commits the changes this pass made after `74434ae` (the worker registration, the empty-archive guard, the timer settings section, the profile join, the `Download` target, the purge-order contract and the two test fixtures) and tags `m14-done`; `git tag` currently lists nothing, so the Definition of Done row stays open.
- M15 MVP hardening and release, which the roadmap places after M14 and which is the release gate: it depends on the open rows above, on the coverage position and on the Google configuration gap.

## 10. Documents updated

| Document | Change |
|---|---|
| `docs/08-build/M14-EVIDENCE.md` | new: E01 to E07 with the commands, the observed output and the measurement tables |
| `docs/08-build/M14-COMPLETION-REPORT.md` | new: this record |
| `docs/07-roadmap/MILESTONES.md` | the M14 card: four checklist rows checked, the Definition of Done row left unchecked, the "As built (2026-12-01)" paragraph and the correction note |
| `docs/OPEN-DECISIONS.md` | section G: the M14 execution row and the M14 correction row, with the deviations, the open item and the evidence |
| `docs/IMPLEMENTATION-READINESS.md` | the M14 paragraph and section 7's authorization list, now M01 to M14 with M15 named next |
| `docs/CHANGELOG.md` | the M14 section |
| `README.md` | the M14 build-state block and the evidence links |
| `docs/README.md` | the status line, the reading order and the inventory |
| `docs/DOCUMENTATION-INDEX.md` | the status line, the inventory and the two M14 rows |

## 11. Definition of Done level

PARTIAL. Three items stay open, the same three M01 to M13 record:

- The overall coverage figures, 46.12 statements, 36.55 branches, 43.36 functions and 46.97 lines, stay below the 80 per cent targets the document names (OD-M31), so the first clause of that row fails. Every module floor passes, including the new `src/modules/profile/**` floor this milestone adds, and all four figures are above M13's, so the "not lower than before" clause that M13 broke is met again. E05 carries the figures and the file-level reading.
- axe cannot run in this tree and no screen reader was driven, so the automated half of the accessibility row stays unevaluated; the manual half is in E06, which measures every interactive element at four widths, opens the dialog and submits it through its real controls, and reads the progress bar's `aria-valuetext`.
- The `m14-done` tag is the owner's step, and `git tag` lists no tag in this repository.

Everything else is checked: every requirement in scope has behavior with no stub or placeholder; the 229 unit and 231 integration cases pass on the final tree, including the earlier milestones whose contract M14 changed and the one fixture that had rotted; typecheck, lint and the boundary check are clean; the production build succeeds with 89 route rows; the 10,000-session export measures 810 ms against the 60 s bound; the purge-coverage test derives the requirement from the migrations; and the browser pass proves the export lifecycle, the archive contents, the quota message, the danger-zone dialog and the deletion at 360, 768, 1280 and 2560 with no horizontal scroll. Four of the card's five rows are checked and the Definition of Done row stays unchecked, which E07 explains row by row.

## 12. Recommended next milestone

M15 MVP hardening and release. It depends on M14, M13, M10 and M11, all delivered, and it is the last MVP milestone: the acceptance bar is ACCEPTANCE-CRITERIA section 5, the whole set of MVP requirements rather than one module's slice. M01 through M14 stay open on their Definition of Done rows until the coverage, screen-reader and axe gaps are closed and the owner has tagged each one.
