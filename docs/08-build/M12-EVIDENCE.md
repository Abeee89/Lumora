# M12 Evidence

> Status: executed 2026-11-29 on `main`; build work tree `D:/Portofolio/Lumora`. Every command below was run in this session and outputs are pasted as observed. The milestone record is [M12-COMPLETION-REPORT.md](M12-COMPLETION-REPORT.md); the milestone card is [MILESTONES.md](../07-roadmap/MILESTONES.md) M12.

## Rules

- One section per checkpoint. Paste the exact command and the observed output.
- Record runtime, library and database versions.
- State pass or fail against the M12 checklist row. On fail or partial, name the cause and the row that stays unchecked.
- A row with no evidence stays unchecked in [MILESTONES.md](../07-roadmap/MILESTONES.md).
- No secret, token or personal data appears here.

## Checklist status

| M12 completion row | State | Evidence |
|---|---|---|
| All six statistics views correct on seeded data | PASS | E04 runs 20 integration cases over STAT-01 to STAT-06 against PostgreSQL 18.6, including the reconciliation the M12 card names (subject, week and month partitions sum to the same `totalMinutes` as the daily partition, NFR-096), the timer and manual split (FR-088), the midnight-crossing session (EC-009), the archived-subject label (AC-FR-083-2), the ownership isolation, the goal-hit rules of AC-FR-084-1 to AC-FR-084-4, the planned-versus-actual links and the core loop (FR-085, AC-E2E-02), both range rejections (FR-086) and the two FR-089 cases; E06 drove all six views on the seeded account at four widths and read every figure, table and sentence |
| Performance target measured and recorded | PASS | E07: p95 33.3 ms for a 24-month daily read, 34.4 ms monthly, 44.8 ms by subject and 237.8 ms planned versus actual over 60 runs on 10 accounts holding 10,000 sessions each (100,000 sessions and 100,000 day rows), against the 1,000 ms budget of NFR-003, with `EXPLAIN (ANALYZE, BUFFERS)` showing the `ix_study_session_days_user_date` index scan and 201 shared buffers hit |
| Empty state and invalid range errors implemented | PASS | E04 refuses an order-inverted range and a span over 24 months with `invalid_date_range` and the failing rule in the details, and accepts exactly 24 months; E06 shows the empty-state panel and its `/timer` link on an account with fewer than three recorded days, and the inline "A range can span at most 24 months. Choose a shorter range." message with `aria-invalid` on a 35-month custom range, after which the previous range stays displayed |
| DEFINITION-OF-DONE.md checked | PARTIAL | E08: every milestone-level item is evaluated. Three rows stay partial or open and are the same three records since M01: the by-layer coverage floors (OD-M31), the axe and screen-reader half of the accessibility row because no browser-automation dependency is installed in this tree, and the `m12-done` tag, which the owner creates |

## Environment and versions

| Item | Observed value |
|---|---|
| Runner | Windows 10.0.26200, x64 |
| Node.js | v24.13.1 |
| npm | 11.8.0 |
| Repository | `D:/Portofolio/Lumora`, branch `main`. Nothing here was committed, staged or tagged by me |
| Next.js | 16.4.6 |
| React and React DOM | 19.3.1 |
| TypeScript | 6.0.3 |
| vitest | 5.1.1 |
| ESLint | 10.15.0 (flat config, `typescript-eslint` 8.73.0) |
| Tailwind CSS | 4.3.5 |
| pg | 8.23.1 |
| zod | 4.6.7 |
| embedded-postgres | 18.6.0-beta.19 |
| PostgreSQL | 18.6, embedded. The integration suite starts its own instance on a free ephemeral port; the performance probe and the browser run used port 55432 through `.artifacts/pg-m11.ts` with all ten migrations applied (`0001` to `0010`) |
| Browser used for the runtime checks | managed Chromium through the omp browser device, viewport 360, 768, 1280 and 2560 wide |
| Browser account | `m12-owner@example.com` with the profile zone UTC, created through the signup form, carrying six subjects (one archived), 11 study sessions over 30 local days, two months of history, a plan entry per day and a 60-minute daily target; plus `m12-empty@example.com` with one recorded day for the empty state |

Host clock is UTC+07. The browser profile zone is UTC, so every instant in E06 is the UTC instant; the app's today during the browser pass was 2026-11-29.

## E01 Typecheck, lint, boundaries and the full suite

- Requirement: the tree proves itself (DEFINITION-OF-DONE section 2) and the M12 card's test row.
- Command: `npm run verify`, which is `npm run typecheck && npm run lint && npm run boundaries && npm run test && npm run test:integration`.
- Result: exit 0. The typecheck printed no diagnostic, `eslint .` printed no finding and the boundary check printed "Boundary check passed." The two test tiers as observed:

```
> lumora@0.1.0 test
> vitest run --project unit

 Test Files  25 passed (25)
      Tests  193 passed (193)

> lumora@0.1.0 test:integration
> vitest run --project integration

 Test Files  16 passed (16)
      Tests  212 passed (212)
```

The unit tier gained one file (`tests/unit/analytics.test.ts`, 28 cases) over M11's 24 files and 165 tests; the integration tier gained one file (`tests/integration/analytics.test.ts`, 20 cases) over M11's 15 files and 192 tests. The boundary check matters most for this milestone: Analytics sits at rank 13, imports only `targetForDay` from `../goals/public`, and the check passes with no cycle and no rank violation.

## E02 Production build

- Requirement: the M12 card's runtime rows; the six new endpoints and A-14 must be in the route table.
- Command: `npx next build`.
- Result: exit 0 on both runs, the first after the chart fix and the second on the final tree; the route table holds 82 rows against the 75 rows of `.artifacts/build-m11.log`; the seven M12 entries are the six API routes `ƒ /api/app/stats/daily`, `ƒ /api/app/stats/weekly`, `ƒ /api/app/stats/monthly`, `ƒ /api/app/stats/by-subject`, `ƒ /api/app/stats/goal-hit-rate` and `ƒ /api/app/stats/planned-vs-actual` plus the page `ƒ /statistics`. All 82 rows are dynamic (`ƒ`), the static generation pass reports 57 of 57 pages, and each build finishes in under a minute on this machine. No M12 page is prerendered because every one of them reads the session cookie.

```
✓ Compiled successfully
✓ Generating static pages using 7 workers (57/57)
├ ƒ /api/app/stats/daily
├ ƒ /api/app/stats/weekly
├ ƒ /api/app/stats/monthly
├ ƒ /api/app/stats/by-subject
├ ƒ /api/app/stats/goal-hit-rate
├ ƒ /api/app/stats/planned-vs-actual
├ ƒ /statistics
```

## E03 Unit tests

- Requirement: the pure half of the module, which is where the range, rounding and bucketing rules live.
- Command: `npx vitest run --project unit tests/unit/analytics.test.ts`.
- Result: 1 file passed, 28 tests passed. The cases are pure-function calls with a frozen `context` (`{ timezone: "UTC", today: "2026-11-29" }` or a profile zone) and no database, which is why the range and rounding rules are pinned here rather than through HTTP.

What the 28 cases cover, by area:

| Area | Cases |
|---|---|
| Range arithmetic (FR-086) | day addition across a month and a year boundary; the day clamp when the target month is shorter (`2026-01-31` plus one month is `2026-02-28`); every day of a leap-February range; exactly 24 months accepted and one day more refused with `reason: "span"` and `maxMonths: 24` (AC-FR-086-2, AC-FR-086-3); an inverted range refused with `reason: "order"`; the 30-day default ending today; an explicit `to` deriving `from`; `today` taken from the profile zone rather than UTC |
| Week and month buckets (FR-081, FR-082) | Sunday in the Monday-start week that began six days earlier; both ends of one week summing into that week (AC-FR-081-1); the first and last week marked partial when the range cuts them (AC-FR-081-2); 24 rows for a 24-month range (AC-FR-082-4); only the month in progress marked current (AC-FR-082-3) |
| Whole minutes and shares | a partition summing to the range total when seconds leave remainders (the largest-remainder rule of `apportionMinutes`); whole minutes exact and never below a remainder; whole percents summing to exactly 100 (AC-FR-083-1, AC-FR-083-4) |
| Daily totals (FR-080, FR-088) | the range zero-filled with the manual and timer split (AC-FR-080-2, AC-FR-088-1); a 40 and a 35 minute session on one day kept apart from the total (AC-FR-080-1) |
| Subject shares (FR-083) | archived subjects labelled and the rows summing to the total (AC-FR-083-2, AC-FR-083-4) |
| Goal hit rate (FR-084) | 5 of 7 days read as 71 percent (AC-FR-084-1); each day judged against the target in force on it (AC-FR-084-2); days before the account existed excluded (AC-FR-084-3); future days excluded; `noData` instead of 0 percent with no eligible day (AC-FR-084-4); a missed eligible day counted in the denominator with no penalty (EC-004) |
| Planned versus actual (FR-085) | the signed variance per day and per subject (AC-FR-085-1, AC-FR-085-2); an entry's own minutes and an unlinked session counted (AC-FR-085-3, AC-FR-085-4); `hasPlan false` with actual only when the range holds no plan |

## E04 Integration tests

- Requirement: the six endpoints, the ownership contract and the reconciliation the M12 card names (NFR-096).
- Command: `npx vitest run --project integration tests/integration/analytics.test.ts`.
- Result: 1 file passed, 20 tests passed, run inside the E01 integration tier against PostgreSQL 18.6 migrated through `0010_notes.sql`. The cases run inside transactions that are rolled back, so the suite leaves no rows.

What the 20 cases cover, by area:

| Area | Cases |
|---|---|
| STAT-01 daily totals | the range zero-filled and timer minutes split from manual ones (FR-080, FR-088, AC-E2E-06); a `to`-only request defaulting to the last 30 local days ending today; a session that crosses midnight landing on both days (EC-009) |
| STAT-02 and STAT-03 buckets | one range's minutes landing in one week and one month per calendar (FR-081, FR-082); the same minutes split across partial weeks at the range edges (AC-FR-081-2) |
| STAT-04 time by subject | subject minutes reconciling with the daily total and whole percents summing to 100 (FR-083); an archived subject keeping its minutes and carrying the archived flag (AC-FR-083-2); one user's totals isolated from another user's sessions (ownership) |
| STAT-05 goal hit rate | each day judged against the target in force on it (AC-FR-084-1, AC-FR-084-2); days before the account existed excluded (AC-FR-084-3); `noData` instead of 0 percent with no eligible day (AC-FR-084-4); the window stopping at today inside a range that reaches the future (AC-FR-084-3) |
| STAT-06 planned versus actual | planned and actual kept apart with a signed variance (FR-085, BR-002) through a linked session, an unlinked session and the entry's own minutes; the core loop (AC-E2E-02): a 30-minute entry, a linked 20-minute session, planned 30, actual 20 and variance -10, with the plan row unchanged; `hasPlan false` with the actual minutes kept when no plan exists (AC-FR-085-5) |
| Range rules (FR-086) | an inverted range and a span over 24 months refused with `invalid_date_range` and the failing rule in the details; a `to` without a `from` accepted and a malformed date refused; a request with no session cookie answered `unauthenticated` |
| Frozen local dates (FR-089) | the recorded local day kept when the profile zone changes later (AC-FR-089-1); both offsets of the Berlin fall-back day landing on one local date (AC-FR-089-2), where `2026-10-25T00:30Z` and `2026-10-25T01:30Z` are 02:30 CEST and 02:30 CET and the day reads 60 minutes |

The reconciliation the M12 card names (NFR-096) is pinned by the same-window cases: the daily case reads `totalMinutes` 185 over `2026-10-05` to `2026-10-08`, the weekly case reads 185 for the week of `2026-10-05`, the monthly case reads 185 for the month `2026-10`, and the by-subject case reads 185 with the per-subject rows at 95 and 90 and their whole percents at 51 and 49, which sum to exactly 100. The daily case additionally asserts `timerMinutes + manualMinutes === minutes` on every day of its range, so the timer and manual partition is checked against the same total rather than beside it.

## E05 Coverage

- Requirement: DEFINITION-OF-DONE section 2 ("Coverage floors met ... and not lower than before"); the M12 card adds the `src/modules/analytics/**` floor.
- Command: `npm run test:coverage` (`vitest run --coverage`, both projects).
- Result: exit 0, 41 test files / 405 tests, so all nine per-path floors (kernel, exams, plans, timer, goals, calendar, tasks, notes, analytics) were met and no threshold error was printed.

| Scope | % Stmts | % Branch | % Funcs | % Lines | Floor | State |
|---|---|---|---|---|---|---|
| `src/modules/analytics/**` | 98.41 | 82.02 | 98.41 | 98.73 | 80 / 70 / 70 / 80 | PASS |
| `src/kernel/**` | 88.95 | 77.16 | 89.28 | 93.92 | 80 / 70 / 70 / 80 | PASS |
| `src/modules/notes/**` | 91.97 | 89.93 | 100 | 93.75 | 80 / 70 / 70 / 80 | PASS |
| `src/modules/plans/**` | 95.27 | 88.98 | 100 | 94.53 | 80 / 70 / 70 / 80 | PASS |
| `src/modules/tasks/**` | 90.05 | 85.79 | 100 | 91.71 | 80 / 70 / 70 / 80 | PASS |
| `src/modules/calendar/**` | 100 | 83.33 | 100 | 100 | 80 / 70 / 70 / 80 | PASS |
| `src/modules/goals/**` | 94.17 | 84.48 | 94.11 | 96.73 | 80 / 70 / 70 / 80 | PASS |
| `src/modules/timer/**` | 88.01 | 81.22 | 94.54 | 90.77 | 80 / 70 / 70 / 80 | PASS |
| `src/modules/exams/**` | 87.5 | 86.72 | 91.42 | 90.41 | 80 / 70 / 70 / 80 | PASS |

The overall figure is 47.99% statements, 37.45% branches, 46.12% functions and 48.9% lines across `src/**`, against M11's 47.46 / 37.71 / 45.67 / 48.43. Statements, functions and lines rose; branches fell by 0.26 points. The cause is the same one M11 recorded and is visible in the file list: the two new client files (`stats-view.tsx` at 562 lines and `stats-charts.tsx` at 257 lines) and the page carry no unit test, so their branches enter the denominator with only the integration and browser passes covering them. The only uncovered lines in `src/modules/analytics/service.ts` are 354 to 364, which are `getRecordedDays`, the empty-state count the page calls and no endpoint reaches. The by-layer floors the Definition of Done names (domain 90%, application 80%, overall 80%) are still neither enforced nor met, which is the OD-M31 gap M01 to M11 recorded, and E08 records this row as partial for that reason and for the accessibility one.

## E06 Browser pass

- Requirement: A-14 as specified, NFR-043 (a chart is always paired with its numbers), NFR-071 (keyboard reach) and NFR-096 (the numbers agree with the charts).
- Command: `npx next start -p 3100` against the dev database on 55432, then the managed browser at 360, 768, 1280 and 2560 wide.
- Result: PASS. The measurements below are read from the live DOM, not estimated.

| Check | Observed |
|---|---|
| Horizontal overflow at 360, 768, 1280 and 2560 | `documentElement.scrollWidth` equals `window.innerWidth` at all four widths (360, 768, 1280, 2560) |
| Tables and stacked pairs | 0 visible `table` elements and 5 lists of label and value pairs at 360; 4 visible tables from 768 up, so no cell is dropped on a phone |
| Charts | 2 `figure` elements on every tab: the totals chart (daily, weekly or monthly bars) and the planned versus actual chart. Each carries a `figcaption` with the total and the arrow-key sentence, and every bar a `title` with its date and minutes. The by-subject section renders its bars as a list with the whole percent printed beside each bar rather than as a `figure`, so it needs no caption |
| Daily view on the seeded account | `Total 5 h 5 min across 30 days`, with the timer and manual split read from the same payload (timer 3 h 45 min, manual 80 min) and the per-day bars titled with their date and minutes |
| Weekly view | `5 weeks`, the first and last marked partial, the middle rows whole |
| Monthly view | `2 months`, ticks `Oct 2026`, a blank middle tick and `Nov 2026` after the duplicate-label fix recorded below, and the month in progress outlined |
| By subject | one row per subject with its share, and `History (archived)` carrying 30 percent with the archived label |
| Goal hit rate | `Goal met on 2 of 11 days (18 percent)` over the 30-day default, where the 11 eligible days are the window from the later of the range start and the registration date through today (AC-FR-084-3), not the range's 30 days |
| Planned versus actual | the signed variance per day and per subject (`+45 min`, `+110 min`, `+60 min`) with the day, subject and entry tables |
| Range order and span guards | a 35-month custom range shows "A range can span at most 24 months. Choose a shorter range." with `aria-invalid=true` and keeps the previous range; a valid custom range (18 to 25 November) applies and clears the message |
| Empty state | an account with one recorded day shows "Record study on 3 different days to see statistics" and a `Start a session` link to `/timer`; a second account with three recorded days shows the full view |
| Tap targets | the three tabs and the preset control measure 44 px high at 360 |
| Keyboard | tabbing from the top reaches, in DOM order, the skip link, the eight header links with `Statistics` among them, `Sign out`, the preset select, then the Daily, Weekly and Monthly buttons and the three scrollable chart and table regions; every stop draws the 2 px focus ring (`solid 2px rgb(122, 214, 206)`) and the focus order does not leave the view |

Screenshots, all captured from the rebuilt bundle: `.artifacts/m12-final-360.webp`, `.artifacts/m12-final-768.webp`, `.artifacts/m12-final-1280.webp`, `.artifacts/m12-final-2560.webp`, `.artifacts/m12-1280-weekly.webp`, `.artifacts/m12-1280-monthly.webp`, `.artifacts/m12-final-range-error.webp` and `.artifacts/m12-final-empty.webp`.

## E07 Performance (NFR-003, NFR-072, ADR-005)

- Requirement: the M12 card's "seeded 10,000-session account p95 at most 1 s with an EXPLAIN index check".
- Command: the probe `.artifacts/m12-perf.ts`, which seeds the data set into the embedded PostgreSQL 18.6 on 55432, times each read and prints two `EXPLAIN (ANALYZE, BUFFERS)` plans; its output is `.artifacts/m12-perf.log`.
- Data set: 10 accounts with 10,000 sessions of 30 minutes each, so 100,000 sessions and 100,000 `study_session_days` rows spread over 24 months, 2,410 plan entries and one `daily_goal_history` row per account. The probe's own size line reads `{"sessions":100000,"days":100000,"plans":2410}`.

| Read | Range | p95 | Median | Budget |
|---|---|---|---|---|
| `getDailyTotals` | 24 months | 33.3 ms | 24.4 ms | 1000 ms |
| `getMonthlyTotals` | 24 months | 34.4 ms | 28.5 ms | 1000 ms |
| `getTotalsBySubject` | 24 months | 44.8 ms | 34.0 ms | 1000 ms |
| `getPlannedVsActual` | 24 months | 237.8 ms | 112.0 ms | 1000 ms |
| `getDailyTotals` | last 30 days | 4.5 ms | 3.7 ms | 1000 ms |

Sixty runs per read, p95 as the third-highest of the sixty. The planned-versus-actual read is the heaviest because it joins the range's plan entries to the session side twice, and it is still 4.2 times inside the budget; every read stays under the 1,000 ms `performanceBudgetMs`.

The index check, `EXPLAIN (ANALYZE, BUFFERS)` on the daily read:

```
GroupAggregate  (cost=16.09..16.15 rows=3 width=8) (actual time=7.312..12.264 rows=728.00 loops=1)
  Group Key: local_date
  ->  Sort  (cost=16.09..16.10 rows=3 width=8) (actual time=7.285..8.440 rows=9984.00 loops=1)
        Sort Key: local_date
        Sort Method: quicksort  Memory: 619kB
        ->  Bitmap Heap Scan on study_session_days d  (actual time=0.871..4.398 rows=9984.00 loops=1)
              Recheck Cond: ((user_id = '...'::uuid) AND (local_date >= '2024-12-01'::date) AND (local_date <= '2026-11-30'::date))
              Heap Blocks: exact=124
              Buffers: shared hit=201
              ->  Bitmap Index Scan on ix_study_session_days_user_date  (actual time=0.828..0.829 rows=9984.00 loops=1)
                    Index Cond: ((user_id = '...'::uuid) AND (local_date >= '2024-12-01'::date) AND (local_date <= '2026-11-30'::date))
                    Index Searches: 1
                    Buffers: shared hit=77
Planning Time: 0.411 ms
Execution Time: 12.686 ms
```

The by-subject read takes the same path with `EXPLAIN` execution time 15.224 ms and six group rows. Both plans are index conditions on `ix_study_session_days_user_date` with 201 shared buffers hit and no sequential scan, which is what the M12 card asks for. Because the measured p95 is 33 to 45 ms for the daily, monthly and subject reads and not over 700 ms, ADR-005 keeps rollup tables deferred and M12 adds no job; the planned read at 237.8 ms is the one to watch if the data set grows.

HTTP latency was also sampled on `next start` against the dev database (a small data set, so this is a smoke check rather than the budget evidence): daily median 31 ms with a 237 ms cold maximum, monthly median 30 ms, planned-versus-actual median 64 ms with a 238 ms cold maximum. `/api/app/stats/*` sits under the existing `heavy` limit of 30 requests per user per minute; a burst of ten requests in that window answered 429, which is the intended behaviour and not a defect.

## E08 Definition of Done

| DEFINITION-OF-DONE item | State | Evidence |
|---|---|---|
| Every FR in scope has implemented behavior | PASS | FR-080 (daily totals), FR-081 (week totals), FR-082 (month totals), FR-083 (time by subject), FR-084 (goal hit rate), FR-085 (planned versus actual), FR-086 (range rules), FR-087 (empty state), FR-088 (manual entries distinct), FR-089 (frozen local dates) across STAT-01 to STAT-06 and A-14; no stub, placeholder, mock or `TODO` is left in `src/modules/analytics/**`, the six route files, the page or the three client files |
| No regression in the earlier milestones | PASS | E01 runs the full unit and integration tiers; the 25 unit files and 16 integration files include every M01 to M11 suite and all pass |
| Typecheck, lint and boundaries clean | PASS | E01: `tsc --noEmit` prints no diagnostic, `eslint .` prints no finding, the boundary check prints "Boundary check passed." with the Analytics rank 13 edge to Goals only |
| Tests cover the new behavior and the acceptance criteria | PASS | E03 and E04 as tabulated: the case names carry AC-FR-080-1, AC-FR-080-2, AC-FR-081-1, AC-FR-081-2, AC-FR-082-3, AC-FR-082-4, AC-FR-083-1, AC-FR-083-2, AC-FR-083-4, AC-FR-084-1 to AC-FR-084-4, AC-FR-085-1 to AC-FR-085-5, AC-FR-086-2, AC-FR-086-3, AC-FR-088-1, AC-FR-089-1, AC-FR-089-2 and AC-E2E-02; AC-E2E-06 is the STAT-01 daily case and AC-E2E-07 is the archived-subject case, both named for the rule they exercise |
| Coverage floors met and not lower than before | PARTIAL | E05 records the floors. The `src/modules/analytics/**` floor M12 added passes; the by-layer floors of OD-M31 (domain 90, application 80, overall 80) are still neither enforced nor met, which is the same gap M01 to M11 recorded |
| Performance budget measured | PASS | E07 measures p95 against the 1,000 ms budget on a 10,000-session data set with the index confirmed |
| No secret or personal data in the repository | PASS | The dev credentials and seeded accounts of this pass live in the dev database and `.artifacts` only; `.env.local` is untracked and no fixture in `tests/**` carries a real address |
| Accessibility | PARTIAL | E06 checks the tap targets, the DOM order, the focus ring, `aria-invalid` on the range fields, the `figure`/`figcaption` pairing and the per-mark `title`. `axe` is not installed in this tree and no screen reader was driven, so the automated half of the row is unevaluated |
| Docs updated as affected | PASS | [DATA-DICTIONARY.md](../04-database/DATA-DICTIONARY.md) needs no change because M12 adds no table; the routes implement [API-ENDPOINTS.md](../06-api-integrations/API-ENDPOINTS.md) STAT-01 to STAT-06 as written and A-14 implements [PAGE-SPECIFICATIONS.md](../05-ui-ux/PAGE-SPECIFICATIONS.md); the documents this milestone changed are listed in section 10 of the record |
| Milestone-done tag | OPEN | The `m12-done` tag is the owner's to create |

The milestone-level state is PARTIAL for the three reasons above: the by-layer coverage floors, the automated accessibility half and the tag. All three are the same three records M01 to M11 carry.

## Defects found and fixed in this pass

| Defect | Cause | Fix |
|---|---|---|
| The monthly chart printed the same date twice, `Oct 2026` at the left edge and again in the middle | `dateTicks` blanked a middle tick only when it equalled the last label, and the monthly path passed the same `shortDate` for the first and middle ticks | `dateTicks` now takes `firstLabel`, `middleLabel` and `lastLabel` and blanks the middle tick when it repeats either end; the browser pass reads `Oct 2026`, a blank middle and `Nov 2026` |
| `getTotalsBySubject` was reachable from the route but missing from the module's public barrel | the barrel was written before the by-subject route | re-exported from `src/modules/analytics/public.ts`; the boundary check and typecheck are green with it |
| The integration harness sent no `If-Match` on the archive and profile PATCH calls, and expected `authentication_required` | those two endpoints require the version guard, and the envelope code for a missing cookie is `unauthenticated` | `tests/integration/support/api.ts` sends `if-match` on both and the case expects `unauthenticated`, which is the code the route layer raises |
