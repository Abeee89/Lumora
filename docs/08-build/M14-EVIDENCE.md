# M14 Evidence

> Status: executed 2026-12-01 on `main`; build work tree `D:/Portofolio/Lumora`. Every command below was run in this session and outputs are pasted as observed. The milestone record is [M14-COMPLETION-REPORT.md](M14-COMPLETION-REPORT.md); the milestone card is [MILESTONES.md](../07-roadmap/MILESTONES.md) M14.

## Rules

- One section per checkpoint. Paste the exact command and the observed output.
- Record runtime, library and database versions.
- State pass or fail against the M14 checklist row. On fail or partial, name the cause and the row that stays unchecked.
- A row with no evidence stays unchecked in [MILESTONES.md](../07-roadmap/MILESTONES.md).
- No secret, token or personal data appears here. The account names below are throwaway test accounts created for this pass.

## Checklist status

| M14 completion row | State | Evidence |
|---|---|---|
| Every module's purge handler and export contributor registered | PASS | E04: `tests/unit/purge-coverage.test.ts` reads `db/migrations/**` and fails when a table with a `user_id` column has no purge handler, and when a registered handler names no table; the registry holds twelve handlers and ten contributors and `tests/integration/profile.test.ts` pins their order. E06 proves the worker side: the archive it generates now carries content, which it cannot without the contributors registered in that process |
| Purge-coverage test present and passing | PASS | E03: the two cases of `tests/unit/purge-coverage.test.ts`; E04: the purge walk and the backup re-purge against real rows |
| Export reconciles with statistics | PASS | E04: the CSV case sums `duration_seconds` over `sessions.csv` and compares it with `study_session_days` for the same user, with zero difference (AC-E2E-09); the JSON case repeats the comparison |
| Backup re-purge job runnable from the runbook | PASS | E04: `runBackupRepurge` re-runs the ordered handlers against a restored copy and is covered by the integration case; the procedure is [BACKUP-RESTORE](../04-database/BACKUP-RESTORE.md) section 3 step 5, which reads `account_deletion_log` for every `purged_at` row whose account came back with the restored data |
| DEFINITION-OF-DONE.md checked | PARTIAL | E07: every milestone-level item is evaluated. The same three rows stay partial or open as M01 to M13: the by-layer coverage floors (OD-M31), the axe and screen-reader half of the accessibility row, and the `m14-done` tag, which the owner creates |

## Environment and versions

| Item | Observed value |
|---|---|
| Runner | Windows 10.0.26200, x64 |
| Node.js | v24.13.1 |
| npm | 11.8.0 |
| Repository | `D:/Portofolio/Lumora`, branch `main`. The M14 work is in the owner's commit `74434ae` "update profile & bugs" (2026-12-01 15:02 +07:00); `git tag` lists no tag in this repository. Nothing here was committed, staged or tagged by me |
| Next.js | 16.4.6 |
| React and React DOM | 19.3.1 |
| TypeScript | 6.0.3 |
| vitest | 5.1.1 |
| ESLint | 10.15.0 (flat config, `typescript-eslint`) |
| Tailwind CSS | 4.3.5 |
| pg | 8.23.1 |
| zod | 4.6.7 |
| PostgreSQL | 18.6 embedded, started by `.artifacts/pg-m11.ts` on port 55432 with all eleven migrations applied (`0001` to `0011`); the integration suite starts its own instance per file |
| Browser used for the runtime checks | headless WebKit through the omp browser device, viewports 360, 768, 1280 and 2560 wide |
| Server under test | `npx next start -p 3100` on the production build, `APP_ORIGIN=http://localhost:3100`, `DATABASE_URL=postgresql://lumora:lumora@localhost:55432/lumora_dev`, `EXPORT_DIR=D:/Portofolio/Lumora/.artifacts/exports`, `EMAIL_SINK_DIR=.artifacts/mail`, `SESSION_COOKIE_SECURE=false`, `TRUSTED_PROXY_HOPS=0`, `LOG_LEVEL=error` |
| Worker under test | `npm run worker` with the same `DATABASE_URL` and `EXPORT_DIR`, `LOG_LEVEL=info`; it logs `worker.started` with `intervalMs: 5000` |
| Browser accounts | `m14-main` seeded with one subject, one topic, two sessions, one plan entry, one to-do, one note, one exam and the timer settings; `m14-delete` created through the sign-up form and then deleted through the danger-zone dialog. Five earlier throwaway accounts of the same shape were used while the pass was being corrected |

## E01 Typecheck, lint, boundaries and the full suite

`npm run verify`, the last run of this pass and the one the tree carries, condensed to the stage lines and the two tier summaries:

```
> lumora@0.1.0 typecheck
> tsc --noEmit
> lumora@0.1.0 lint
> eslint .
> lumora@0.1.0 boundaries
Boundary check passed.
> lumora@0.1.0 test
 Test Files  30 passed (30)
      Tests  229 passed (229)
> lumora@0.1.0 test:integration
 Test Files  18 passed (18)
      Tests  231 passed (231)
```

Exit 0, wall clock 323.41 s, on the tree after every fix in this pass (`tests/integration/analytics.test.ts`, `tests/integration/dashboard.test.ts` and the `src/modules/profile/**` floor included). `tsc --noEmit` printed nothing, `eslint .` printed nothing, and the boundary check passed, so no module imports across a rank it may not, and the worker's import of the composition root stays inside the rule the checker enforces. Both tiers run against the embedded PostgreSQL 18.6 instance on port 55432 with all eleven migrations applied.

Two earlier runs of the same command are part of the record. The first ended with exit 1 because `tests/integration/profile.test.ts` still asserted the M13 purge order; the suite reported `1 failed | 17 passed` with 230 cases and the `exports` handler had moved ahead of `auth`. The second run ended with exit 1 for a different reason and not a test result: `tests/integration/auth.test.ts` raised `HookTimeoutError: Hook timed out in 240000ms` in its `beforeAll` while starting its embedded PostgreSQL, and the file's twelve cases were then reported as skipped with `Error: DATABASE_URL is required for this entry point`. Run alone, `npx vitest run --project integration tests/integration/auth.test.ts` exits 0 with `1 passed (1)` and `12 passed (12)` in 27.97 s, and the rerun of the whole gate exits 0 with all 18 files and 231 cases. The condition is a Windows start-up race in the harness under load, not a code or test failure, so it is recorded here and not in the defect table.

## E02 Production build

`npx next build`, on the tree after every fix in this pass:

```
  Creating an optimized production build ...
✓ Compiled successfully in 5.9s
✓ Generating static pages using 7 workers (62/62) in 1575ms
  Finalizing page optimization ...
```

Exit 0, wall clock 33.71 s. The build produced 62 static pages and 89 route rows, against M13's 59 pages and 84 rows. The five rows M14 adds are:

```
├ ƒ /api/app/account/deletion
├ ƒ /api/app/exports
├ ƒ /api/app/exports/[exportId]
├ ƒ /api/app/exports/[exportId]/download
└ ƒ /settings/data
```

No route was removed or renamed, and no client or server component failed to compile. The row count comes from `grep -cE "[ƒ○●λ] /"` over the build log above, the same command M13 used, and it prints 89.

Two earlier builds belong to the record. The first failed outright with `Module not found: Can't resolve './config.js'` from `src/kernel/outbox.ts`, the first defect in the table at the end. The second, with the same 62 pages and 89 rows, compiled in 3.3 s and generated the pages in 1,875 ms, and the browser pass in E06 ran against it; the run above follows the later source edits, chiefly the timer settings section, so that no edit sits outside a green build.

The server used for E06 is the earlier build of the two. The worker runs from source through `tsx`, which is why the timer section reaches the archive in the browser pass even though `src/modules/timer/service.ts` changed after that build.

## E03 Unit tests

`npx vitest run --project unit`

```
 Test Files  30 passed (30)
      Tests  229 passed (229)
```

The twelve cases M14 adds:

| File | Cases | What they pin |
|---|---:|---|
| `tests/unit/profile-data.test.ts` | 10 | the CSV safety rule and the quoting rules (`=1+1` becomes `'=1+1`, `+`, `-` and `@` are prefixed, a cell with a comma, a quote or a newline is quoted and its quotes doubled, `null` and `undefined` are empty); the union-of-keys header so a row with an extra field does not lose a column; the ZIP whose two entries inflate back to the exact CSV text; the JSON manifest keyed by section; the PROF-04 proof rules (a wrong confirmation and a wrong password change nothing, exactly one proof, a Google subject that does not match the stored link is `invalid_credentials`, a password proof on a Google-only account is refused); the purge removing each file and its rows; and the generation guard, where an empty contributor registry fails the row instead of writing an empty archive |
| `tests/unit/purge-coverage.test.ts` | 2 | every table in `db/migrations/**` with a `user_id` column has a registered purge handler, and every registered handler names a table, so no handler is dead and no table is unregistered |

The unit tier moves from 28 files and 217 tests at M13 to 30 files and 229 tests.

## E04 Integration tests

`npm run test:integration`, against an embedded PostgreSQL 18.6 started by the harness:

```
 Test Files  18 passed (18)
      Tests  231 passed (231)
```

`tests/integration/profile-data.test.ts` adds twelve cases over real rows and real files:

| Case | What it proves |
|---|---|
| enqueues one export, replays it, refuses a second, then downloads it | PROF-05 with its `idempotency-key` replay, `export_limit_reached` on the second request, the 202 and the row, the completed row with its `expires_at` at completion plus 48 hours, the download headers (`application/zip`, `content-disposition`, `content-length`, `nosniff`, `no-store`), the nine ZIP entries, and the AC-E2E-09 reconciliation against `study_session_days` |
| generates a 10,000-session export inside the 60 s budget (NFR-005) | 10,002 lines in `sessions.csv` inside the 120 s test budget; the measured figure is logged as `NFR-005: export of 10,000 sessions took 810 ms` |
| writes the JSON export with the profile included (FR-131) | the ten manifest keys, the `profile` row carrying the account email and `UTC`, and the same reconciliation over the JSON rows |
| exports the timer settings row when the account never started a run (NFR-032) | the timer section carries one row with `kind: "settings"` and `focus_min: 30`, because `purgeTimer` deletes `timer_settings` |
| hides another user's export and answers a malformed id like a miss (NFR-016) | 404 on the detail and the download for a non-owner, and 404 for a malformed id |
| enforces the five-a-day quota and reports it in details (AC-FR-132-2) | the request past the cap answers 429 `export_limit_reached` with `running`, `limit` and `used` in `details`, so the client can say which limit it hit |
| treats an expired file as missing and a failed export as an error resource | an expired row answers `not_found` and a failed row keeps its `error_code` instead of a file |
| deletes the export rows and files on account purge (NFR-031) | the file store is empty after the purge and no `data_exports` row survives |
| refuses a wrong confirmation or proof and leaves the account usable | a bad typed confirmation, a wrong password or a Google subject that does not match the stored link answers `validation_failed` or `invalid_credentials`, and the account keeps its sessions |
| blocks the account, revokes every session and discards the timer | PROF-04 blocks the account, every session row is revoked, and a live `timer_runs` row is gone |
| purges every owned row once and keeps the audit row | the ordered handler run returns its counts, every user table is empty afterwards, and `account_deletion_log` survives the cascade |
| re-purges after a restore and sweeps a 31-day-old request (NFR-104) | `runBackupRepurge` re-runs the ordered handlers for a restored account, and the daily sweep picks up a request older than the 30-day bound |

The integration tier moves from 17 files and 219 tests at M13 to 18 files and 231 tests. One existing case in `tests/integration/profile.test.ts` was corrected rather than widened: it asserted the M13 purge order, and the contract now names `exports` before `auth` with the reason in a comment, because the auth handler deletes the `users` row and the file keys have to be read before the cascade.

## E05 Coverage

`npm run test:coverage`, which runs both projects behind the v8 provider with `include: ["src/**"]`:

```
 Test Files  48 passed (48)
      Tests  460 passed (460)
All files          |   46.12 |    36.55 |    43.36 |    46.97 |
Statements   : 46.12% ( 3694/8008 )
Branches     : 36.55% ( 1810/4951 )
Functions    : 43.36% ( 800/1845 )
Lines        : 46.97% ( 3370/7174 )
```

Exit 0, wall clock 332.62 s. The run enforces a floor per module the earlier milestones added (`src/kernel/**` plus the eight module globs, at 80 statements and lines and 70 branches and functions), and this milestone adds the ninth, `src/modules/profile/**`, because M14 is the milestone that puts the logic in that module. Every floor passes. There is no overall threshold, so the exit code says nothing about the four overall figures above.

This milestone raises all four overall figures for the first time since M12, because the two server modules it adds are covered at 89 to 93 per cent and the code they add is a small share of the tree:

| Figure | M13 | M14 | Change |
|---|---:|---:|---:|
| Statements | 45.38% | 46.12% | +0.74 |
| Branches | 35.59% | 36.55% | +0.96 |
| Functions | 42.67% | 43.36% | +0.69 |
| Lines | 46.15% | 46.97% | +0.82 |
| Test files | 45 | 48 | +3 |
| Tests | 436 | 460 | +24 |

They are still below the 80 per cent targets the Definition of Done row names, and still below M12's 47.99 / 37.45 / 46.12 / 48.90, so the row stays partial. The "not lower than before" clause, which M13 broke, is met again: every figure is above M13's.

File level, from the same report:

| File | Statements | Branches | Functions | Lines |
|---|---:|---:|---:|---:|
| `src/modules/profile/deletion.ts` | 92.98% | 92.30% | 81.81% | 94.23% |
| `src/modules/profile/exports.ts` | 89.44% | 73.68% | 90.00% | 92.07% |
| `src/modules/profile/service.ts` | 91.66% | 78.68% | 100% | 96.05% |
| `src/modules/timer/service.ts` | 88.71% | 81.69% | 96.42% | 91.20% |
| `src/ui/forms/data-export.tsx` | 0% | 0% | 0% | 0% |
| `src/ui/forms/delete-account.tsx` | 0% | 0% | 0% | 0% |
| `src/app/settings/data/page.tsx` | 0% | 0% | 0% | 0% |

The server modules carry the milestone's logic and are exercised by the unit and integration suites; the two client forms and the page are not, exactly as every page and client form from M02 to M13 is not, because the tree has no DOM test runner.

Two earlier coverage runs failed, neither on this milestone's code, and both are in the defect table. The first stopped on `tests/integration/analytics.test.ts`, whose STAT-06 plan entries were created at fixed 2026 instants the clock had passed. The second stopped on `tests/integration/dashboard.test.ts`, whose `study` helper aged each run by exactly its length, so a sub-second clock disagreement turned a 60-second run into 59. The figures above are from the run after both fixes and after the `src/modules/profile/**` floor.

## E06 Browser pass

Ran against the production build on `http://localhost:3100` with the worker on `npm run worker`. Every figure below was read from the live DOM or from the file the job wrote; nothing is inferred from the source.

### Export lifecycle at 360 px

| Step | Observed |
|---|---|
| Empty state | the panel reads `Download a copy of your subjects, sessions, plan entries, to-dos, notes and exams. The file is a point in time snapshot and is removed after two days.` with `Export as CSV` and `Export as JSON`, and no row |
| Start an export | the row appears with `role="progressbar"`, `aria-valuemin` 0, `aria-valuemax` 100, `aria-valuenow` 0 and `aria-valuetext` `0%`, the bar width following `progressPercent`, and the line `Preparing your export, N%.` |
| Completed row | `CSV export 1 Dec, 15:14`, `Available until 3 Dec, 15:14`, `Ready, 2.6 KB.` and `Download`; the row's `snapshotAt` is `08:14:34.349Z` and `completedAt` is `08:14:38.792Z`, so the job ran 4.4 s after the request, inside the worker's five-second relay interval |
| Download | `GET /api/app/exports/01a230ab-7b73-7445-b162-deca539dadca/download` answered 200 with `content-type: application/zip`, `content-disposition: attachment; filename="lumora-export-01a230ab-7b73-7445-b162-deca539dadca.zip"` and 2,634 bytes starting with `PK` |
| Archive contents | nine entries with ten data rows in total: `exams.csv` 1, `plans.csv` 1, `timer.csv` 1 (the settings row), `sessions.csv` 2, `goals.csv` 1, `tasks.csv` 1, `notes.csv` 1, `subjects.csv` 1, `topics.csv` 1 |
| Quota message | a second request while one export runs answered 429 `export_limit_reached` with `{"running":1,"limit":5,"used":2}`, and the panel printed `An export is already in progress. Wait for it to finish.` |

### The 22-byte archive and its fix

The first passes of this milestone downloaded a 22-byte file. `od -c` showed `P K 005 006` followed by eighteen zero bytes, which is the ZIP end-of-central-directory record with no entries, and the row still read `Ready, 22 B. Download`. The cause is in the record's defect table: the worker process never registered the export contributors, so `generateExport` collected nothing, wrote an empty archive and marked the row completed. After `src/worker/index.ts` called `registerContributions(jobs)` and `generateExport` refused an empty registry, the same pass downloaded the 2,634-byte archive above from the worker, and the earlier 22-byte row is the evidence for the guard.

### Four widths

`document.documentElement.scrollWidth` equalled `window.innerWidth` at 360, 768, 1280 and 2560, so no horizontal scroll at any of them. The page heights on the seeded account were 1,219 px with no rows, 1,361 px with a completed row, and 1,523 px with the quota message.

| Width | State | `scrollWidth` / viewport | Page height | Interactive elements | Under 44 px |
|---|---|---:|---:|---:|---|
| 360 | empty | 360 / 360 | 1,219 | 23 | the skip link, and the closed dialog's own two controls |
| 360 | completed row | 360 / 360 | 1,361 | 24 | the skip link, and the closed dialog's own two controls |
| 768 | completed row | 768 / 768 | 1,105 | 24 | the skip link, and the closed dialog's own two controls |
| 1280 | completed row | 1280 / 1280 | 981 | 24 | the skip link, and the closed dialog's own two controls |
| 2560 | completed row | 2560 / 2560 | 981 | 24 | the skip link, and the closed dialog's own two controls |
| 360 | dialog open | 360 / 360 | 1,361 | 24 | the skip link only |
| 1280 | dialog open | 1280 / 1280 | 981 | 24 | the skip link only |
| 360 | quota message | 360 / 360 | 1,523 | 24 | the skip link, and the closed dialog's own two controls |

Three readings follow from the table. `scrollWidth` equals the viewport width in every row, so nothing overflows horizontally at any of the four widths. The page height falls from 1,361 px at 360 to 1,105 px at 768 and 981 px at 1280, and stays at 981 px at 2560, so the content column stops reflowing once it fits and does not stretch further. Opening the dialog adds the two danger-zone controls to the layout, and they are not in the under-44 px list in either dialog state, so both measure 44 px or more.

### Tap targets (NFR-087)

Every element measured on the page, at 360, 768, 1280 and 2560, in the empty state, with a completed row, with the dialog open and with the quota message:

| Element under 44 px | Height | Verdict |
|---|---:|---|
| `Skip to main content` | 1 px | the visually hidden skip link, which is focused only by keyboard, the same pattern as M02 to M13 |
| `Delete account` and `Cancel` inside the closed dialog | 0 px | the dialog's own controls, not rendered while it is closed |

Nothing else is under 44 px in the milestone's own surfaces. The pass found and fixed one that was: the completed row's `Download` control measured 19 px as an inline text link and is now `inline-flex min-h-11 items-center`, which the re-measure confirms.

### Danger-zone dialog at 360 and 1280

| Step | Observed |
|---|---|
| Opener | `role/button[name="Delete account"]` opens a native `<dialog>` titled `Delete account <email>` with `This permanently deletes your Lumora account and all data it holds.`, focused on the password field `#field-delete-password` |
| Proof fields | `Your password` with the hint `Confirms that it is you and not someone using your open session.` and `Type DELETE to confirm` |
| Wrong password | the dialog keeps its place, the line `Email or password is not correct.` appears, and nothing is deleted |
| Correct proof | the browser lands on `/login?notice=deleted` with `Your account is scheduled for deletion. Every session is signed out.`, and the session cookie is gone (`document.cookie` is empty) |
| The same account afterwards | opening `/settings/data` redirects to `/login?notice=expired`, so the blocked account cannot read the page |

### Screenshots

`.artifacts/m14-360-export-empty.png`, `m14-360-export-running.png`, `m14-360-export-done.png`, `m14-768-export-done.png`, `m14-1280-export-done.png`, `m14-2560-export-done.png`, `m14-360-delete-dialog.png`, `m14-360-delete-error.png`, `m14-1280-delete-dialog.png`, `m14-360-export-quota.png`, `m14-1280-deleted-notice.png` and `m14-1280-deleted-relogin.png`.

### Harness notes

Three device behaviours cost time and are recorded so the next pass does not repeat them: `tab.observe()` times out on the polling page, so the readings come from `tab.evaluate` and `tab.text`; `waitForUrl` waits for a navigation event that a same-page `window.location.assign` does not raise, so the pass waits for the destination text instead; and a `text/Delete account` selector matches the closed dialog's own submit button before the opener, so the opener is addressed as `role/button[name="Delete account"]`. The seeded subject also sent a hex colour once, which the API refused with `validation_field` and `rule: "enum"` because `subjects.color` stores a palette key; the seed now sends `green`.

One process note: the web server under test was the production build, and the worker runs from source through `tsx`. The timer settings section was added to `src/modules/timer/service.ts` after that build, so the archive E06 downloads carries the fix because the worker reads the source, and E02's build was re-run afterwards to leave no source edit outside a green build.

## E07 Definition of Done

The milestone-level rows of [DEFINITION-OF-DONE.md](../07-roadmap/DEFINITION-OF-DONE.md) section 2, evaluated against this pass:

| Row | State | Basis |
|---|---|---|
| All acceptance criteria listed for the milestone pass | PASS | E04 and E06 walk AC-FR-007-1 to AC-FR-007-3, AC-FR-130-1 to AC-FR-130-3, AC-FR-131-1 to AC-FR-131-3, AC-FR-132-1 to AC-FR-132-3 and AC-E2E-09. One criterion is measured by proxy and named in the record: AC-FR-130-1 names seven files and the archive carries nine, with Timer and Goals added because NFR-032 forbids dropping user data from the export |
| Every FR in scope has implemented behavior | PASS | The four routes, the page and the three client forms are rendered from real reads and writes; the only placeholders are the documented empty and error states |
| Tests per the TESTING-STRATEGY matrix are written and green | PASS | E03 and E04 |
| Typecheck, lint and boundary check pass | PASS | E01 |
| Coverage floors met (domain 90, application 80, overall 80) and not lower than before | PARTIAL | E05. Every module floor passes, including the `src/modules/profile/**` floor this milestone adds, and the four overall figures rise above M13's, so the "not lower than before" clause that M13 broke is met again. The row still fails on the first clause: the overall figures are 46.12 statements, 36.55 branches, 43.36 functions and 46.97 lines against the 80% targets (the OD-M31 gap every milestone since M01 records), and the two client forms and the page enter the report at 0% because there is no DOM test runner |
| An ownership contract test exists for each new resource | PASS | `data_exports` is owned through the export list and the download, both asserted in E04 to answer 404 for a non-owner; `account_deletion_log` is written only by `requestAccountDeletion` in the caller's transaction |
| A purge handler and an export contributor for each new user-data table | PASS | E03: `tests/unit/purge-coverage.test.ts` derives the requirement from the migrations and fails for a table with `user_id` and no handler. Its two allow-list entries carry reasons: `account_deletion_log` is the retained audit row (a user id and two timestamps, kept 35 days, no foreign key) and `idempotency_keys` is emptied by the `users` cascade with no out-of-database state |
| Idempotency and concurrency from the endpoint specs are verified | PASS | E04: PROF-05 replays an `idempotency-key` and returns the same row, and the partial unique index turns a concurrent second running export into `export_limit_reached` rather than two jobs; PROF-04 is idempotent on the blocked account; the download and the status resource are reads |
| Migrations apply from an empty database and from the previous schema | PASS | `0011_profile_data.sql` applies from empty on every integration run; `npm run verify` applies it in sequence after `0010` against the eleven-migration instance on port 55432 |
| Accessibility: axe zero serious or critical, manual keyboard pass, no horizontal scroll at 360 | PARTIAL | No horizontal scroll at 360, 768, 1280 or 2560, the dialog is a native `<dialog>` that moves focus to its first field, the progress bar has its `aria-valuetext` and a name, and the quota and the deletion notices are text rather than colour alone (E06); axe is not installed in this tree, so its half is unevaluated |
| Error, empty and loading states from PAGE-SPECIFICATIONS are implemented | PASS | E06: the empty panel, the running row with its progress bar, the completed row, the failed-row copy, the quota message, the wrong-password line and the `?notice=deleted` line |
| Structured logs carry no secrets or note content | PASS | The export and purge log lines carry ids and counts only, and the deletion log records the proof kind, not the secret |
| Docs updated: SDD, DATA-DICTIONARY, API-ENDPOINTS, PAGE-SPECIFICATIONS as affected | PASS for the tables, the endpoints and the page. The two tables are in [DATA-DICTIONARY](../04-database/DATA-DICTIONARY.md) and the four endpoints in [API-ENDPOINTS](../06-api-integrations/API-ENDPOINTS.md), both from the milestone's own specification pass, and A-15 is in [PAGE-SPECIFICATIONS](../05-ui-ux/PAGE-SPECIFICATIONS.md). [BACKGROUND-JOBS](../03-architecture/BACKGROUND-JOBS.md) already names the generation job, the expiry job, the purge job and the backup re-purge; its one stale sentence gives the file lifetime as 24 hours where the build enforces 48, which section 8 records as a known limitation rather than silently reconciling |
| REQUIREMENT-TRACEABILITY updated | PASS (nothing needed) | M14 adds no requirement; the matrix is the Phase 8 audit index and was not touched by M01 to M13 either |
| MILESTONES.md checklist fully checked | PARTIAL | Four rows are checked and the Definition of Done row stays unchecked, as this table explains |
| Completion report produced in the Build Mode format | PASS | [M14-COMPLETION-REPORT.md](M14-COMPLETION-REPORT.md) |
| No future-phase feature code is reachable | PASS | No streak, XP, leaderboard, notification or readiness code exists in the tree |
| Tag `m14-done` created | OPEN | `git tag` lists no tag in this repository; the owner commits and tags |

## Defects found and fixed in this pass

| Defect | Cause | Fix and the check that covers it |
|---|---|---|
| `npx next build` failed with `Module not found: Can't resolve './config.js'` | `src/kernel/outbox.ts` imported the kernel config with a `.js` specifier, which `moduleResolution: "bundler"` does not resolve for Turbopack | the specifier is `./config`; E02 exits 0 and E06 runs against that build |
| Worker-generated exports were 22-byte archives marked `completed` | the worker never called `registerContributions`, and the registries are per process | `src/worker/index.ts` calls `registerContributions(jobs)` before the queues start; E06 downloads a 2,634-byte archive with nine entries and ten data rows |
| The same gap left the worker without purge handlers, so a purge would have left the export files on disk | same root cause | one registration call covers both registries; the integration purge case asserts the file store is empty |
| An unregistered process could still ship an empty archive as a completed export | `generateExport` did not check that any contributor exists | it throws `internal_error` when the registry is empty, `runExportGeneration` marks the row `failed`, and the unit case pins both |
| The `profile` section carried no account email | `exportProfile` read `user_profiles` only; OD-M25 was open on exactly this | the read joins `users` for `email`, `email_verified` and `age_confirmed_at`; the integration case asserts `{ email, timezone }` |
| `timer_settings` was deleted by the purge and absent from the export | the contributor returned `timer_runs` only | the timer section carries the runs and one settings row discriminated by `kind`, with the NFR-032 reason in a comment; the integration case asserts it for an account that never started a run |
| `tests/integration/profile.test.ts` failed on a stale purge order | it still asserted the M13 order after `exports` moved ahead of `auth` | the contract names `exports` first with the cascade reason; the file passes |
| The completed row's `Download` control was 19 px high | it was a bare text link inside a paragraph | `inline-flex min-h-11 items-center`; E06 re-measures every interactive element at four widths |
| `tests/integration/analytics.test.ts` failed its STAT-06 case with `validation_failed` `{path: "startsAt", rule: "future"}` | the case created plan entries at `2026-12-01T10:00:00Z` and `2026-12-02T10:00:00Z`, fixed instants that were in the future when M12 was written; the clock passed the first during this pass | both entries and the third in the case below them now start at a fixed 2031 instant and are backdated before they assert; the file exits 0 with 20 cases in 22.41 s |
| `tests/integration/dashboard.test.ts` failed three cases in one run and none alone, all one second short (`expected 2699 to be greater than or equal to 2700`, and a 60-second run discarded as under a minute) | `study` aged the run by exactly `minutes * 60` seconds; `elapse` writes the segment start from the database's `now()` while the stop measures against the application's clock, so a sub-second disagreement shortens the measured run | the helper ages the run by two extra seconds and still asserts at least `minutes * 60`; the file exits 0 with 7 cases in 12.69 s |