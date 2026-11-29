# M12 Completion Report

> Status: M12 execution record, 2026-11-29, awaiting the owner's approval and tag. Commands, raw output, the browser measurements, the performance probe and the defects found are in [M12-EVIDENCE.md](M12-EVIDENCE.md). M12 is built and verified; its DoD row stays partial because the by-layer coverage floors the document names are still not enforced beyond the module floor M12 added, axe cannot run in this tree and no screen reader was driven, and the tag is the owner's step. No ADR is Accepted, no vendor is selected, no OD row is closed, and nothing is committed, staged or tagged by me.

## 1. Executive summary

M12 adds statistics: six read models over the sessions, plans and goals that M06 to M08 already write, behind A-14. There is no new table and no migration. The module sits at rank 13 and imports exactly one symbol from a sibling, `targetForDay` from `../goals/public`, because the goal-hit rate must judge each day against the target that was in force on that day rather than against today's target. Every other read is a query over `study_session_days`, `plan_entries`, `daily_goal_history` and `subjects`, following the M09 calendar precedent.

The API is STAT-01 to STAT-06 under `/api/app/stats`. All six take the same optional `from` and `to` pair, resolve it against the profile timezone and today's local date, and refuse an inverted range or a span over 24 months with `invalid_date_range` and the failed rule in `details`. The `heavy` rate limit applies to all six, since each one scans up to 24 months of day rows.

Two properties drove the design. The first is reconciliation: the day, week, month, subject and timer/manual partitions must sum to the same total, or the same session would read as 185 minutes on the daily chart and 186 on the monthly one. `apportionMinutes` therefore distributes whole minutes by largest remainder over the per-row seconds against the range's floored total, and `percentShares` does the same for whole percents so a pie of shares reads exactly 100. The second is that a local date never moves: a session's allocation is frozen at write time in `study_session_days`, so changing the profile timezone later changes future bucketing and nothing historical (AC-FR-089-1), and both offsets of a DST fall-back day land on the one local date (AC-FR-089-2).

The face is A-14 at `/statistics`, a server component that resolves the default 30-day range, checks the global empty-state rule of FR-087 (study recorded on three different days) and renders a client view. The client offers the 7-day, 30-day, this-month, 3-month and custom presets, performs the six reads in parallel per range change, and shows a skeleton, an error with retry, or the section for each block independently. No chart library is installed, so the four charts are CSS bars: each a `figure` with a `figcaption` and a `title` on every bar, so the chart and its numbers never separate (NFR-043). Every table becomes stacked label and value pairs below 768 px rather than a hidden table, so no figure is lost on a phone.

Everything M12 claims is proven by a command run in this repository: typecheck, lint, the boundary check, 193 unit tests, 212 integration tests against PostgreSQL 18.6, a production build with 82 route rows, a coverage run with the analytics module against the floor M12 added, a performance probe on a 100,000-session, 100,000-day-row data set with the index confirmed by `EXPLAIN`, and browser checks at four viewport widths against the production build.

M12 is not a full pass. `DEFINITION-OF-DONE.md checked` is partial for the same three reasons every milestone since M01 has recorded: the by-layer coverage floors, axe and the screen reader, and the owner's tag. Three defects were found and fixed in this pass; the one the static tiers could not see was a duplicated axis label on the monthly chart, which the browser pass caught.

## 2. Scope and authorization

| Item | Record |
|---|---|
| Milestone | M12 Statistics ([MILESTONES.md](../07-roadmap/MILESTONES.md)) |
| Authorization | Owner instruction "started" in the build session, which starts this milestone after the M11 execution record; the scope is the M12 card fixed by `Build Mode.txt` and the roadmap, recorded in [OPEN-DECISIONS.md](../OPEN-DECISIONS.md) section G, 2026-11-29 |
| Repository | `D:/Portofolio/Lumora`, branch `main`; no commit, stage or tag was made by me |
| In scope | STAT-01 to STAT-06 at `/api/app/stats`; A-14 at `/statistics`; the daily, weekly and monthly totals (FR-080, FR-081, FR-082), time by subject (FR-083), the goal-hit rate (FR-084), planned versus actual (FR-085), the range rules (FR-086), the empty state (FR-087), manual entries shown distinctly (FR-088) and frozen local dates (FR-089); NFR-003 (the one-second budget with its EXPLAIN check), NFR-043 (a chart always paired with numbers), NFR-071, NFR-072, NFR-096 (reconciliation) |
| Out of scope | The dashboard and the onboarding wizard (M13), any export or report file, any rollup or materialized-view table (ADR-005 defers them until measured p95 exceeds 700 ms, and the measured p95 is 33 to 45 ms), any new filter beyond the documented range, and any chart library dependency; nothing of the M13 wizard is added or flagged |
| Build Mode rules | No invented specification: every route, field, label and message traces to FR-080 to FR-089, NFR-043, NFR-096, STAT-01 to STAT-06 or a named document section. No open decision was resolved silently: the two the milestone had to make are recorded in section 4 and in [OPEN-DECISIONS.md](../OPEN-DECISIONS.md), and M12 closes none |

## 3. Functionality delivered

| Area | What exists now | Proof |
|---|---|---|
| Daily totals (STAT-01, FR-080) | a zero-filled range ending today by default, one row per local date with `minutes`, `timerMinutes` and `manualMinutes`, and a range total; a midnight-crossing session is split across both days from the frozen allocation (EC-009) | `tests/unit/analytics.test.ts`, `tests/integration/analytics.test.ts`, browser check in E06 |
| Weekly totals (STAT-02, FR-081) | Monday-start weeks, a `partial` flag on a week the range cuts at either end, and a total that equals the daily total of the same window | `tests/unit/analytics.test.ts`, `tests/integration/analytics.test.ts` |
| Monthly totals (STAT-03, FR-082) | calendar months with `current` on the month holding today, a zero-filled 24-month range, and a total that equals the daily total of the same window | `tests/unit/analytics.test.ts`, `tests/integration/analytics.test.ts`, browser check in E06 |
| Time by subject (STAT-04, FR-083) | one row per subject with its minutes, its whole percent and an `archived` flag; the percents sum to exactly 100 and the rows sum to `totalMinutes`; a subject archived after the sessions keeps its minutes | `tests/integration/analytics.test.ts`, browser check in E06 |
| Goal hit rate (STAT-05, FR-084) | the window from the later of the range start and the registration date through today; each day judged against the target in force on it from `daily_goal_history`; `{ from, to, noData: true }` when no day is eligible rather than 0 percent | `tests/unit/analytics.test.ts`, `tests/integration/analytics.test.ts`, browser check in E06 |
| Planned versus actual (STAT-06, FR-085) | plan entries and actual minutes per day, per subject and per entry, with a signed variance per day, per subject and per entry; an entry's own minutes and an unlinked session both count; `hasPlan false` when the range holds no plan | `tests/unit/analytics.test.ts`, `tests/integration/analytics.test.ts`, browser check in E06 |
| Range rules (FR-086) | an optional `from` and `to` resolved against the profile timezone; an order inversion refused with `details.reason: "order"`; a span over 24 months refused with `details.reason: "span"` and `maxMonths`; exactly 24 months accepted; a malformed date refused by the request schema | `tests/unit/analytics.test.ts`, `tests/integration/analytics.test.ts`, browser check in E06 |
| Empty state (FR-087) | the page shows a panel explaining the three-day rule with a `Start a session` link when the user has recorded study on fewer than three different days, whatever range is requested | browser check in E06 |
| Frozen local dates (FR-089) | every allocation is read from `study_session_days`, so a profile timezone change does not move history; both offsets of a DST fall-back day land on one local date | `tests/integration/analytics.test.ts`, browser check in E06 |
| Charts (NFR-043) | four CSS bar charts, each a `figure` with a `figcaption` and a `title` per bar, next to the tables that carry the same numbers | `src/ui/forms/stats-charts.tsx`, browser check in E06 |
| Mobile tables | below 768 px every table renders as stacked label and value pairs, so no value is dropped | browser check in E06 |
| Data ownership | every query is filtered by `user_id`; another user's sessions never reach a total | `tests/integration/analytics.test.ts` |
| Rate limit | the six routes use the existing `heavy` kind; a burst over 30 requests per minute answers 429 | E07 in `M12-EVIDENCE.md` |
| Config | `config.statistics` carries `maxRangeMonths: 24`, `performanceBudgetMs: 1000`, `defaultRangeDays: 30` and `emptyStateMinDays: 3` | `tests/unit/config.test.ts` |

## 4. Files

New:

| Path | Role |
|---|---|
| `src/modules/analytics/service.ts` | the six reads, the range resolver and the pure helpers (`addDays`, `addMonths`, `eachDay`, `mondayOf`, `monthOf`, `assertRange`, `resolveRange`, `apportionMinutes`, `percentShares`, `dailyFromSeconds`, `weeklyFromDays`, `monthlyFromDays`, `subjectRowsFromSeconds`, `goalHitRateFromDays`, `plannedVsActualFromRows`) |
| `src/modules/analytics/public.ts` | the module's public surface: the six reads and every wire type |
| `src/app/api/app/stats/daily/route.ts` | STAT-01 |
| `src/app/api/app/stats/weekly/route.ts` | STAT-02 |
| `src/app/api/app/stats/monthly/route.ts` | STAT-03 |
| `src/app/api/app/stats/by-subject/route.ts` | STAT-04 |
| `src/app/api/app/stats/goal-hit-rate/route.ts` | STAT-05 |
| `src/app/api/app/stats/planned-vs-actual/route.ts` | STAT-06 |
| `src/app/statistics/page.tsx` | A-14, server component with the session guard, the range resolution and the empty-state decision |
| `src/ui/forms/stats-view.tsx` | the A-14 client: presets, the custom range with its guards, six parallel reads, per-section loading and error states, the tabs, the subject bars, the goal sentence and the planned tables |
| `src/ui/forms/stats-charts.tsx` | the four CSS bar charts, the tick formatter and the hatch pattern |
| `tests/unit/analytics.test.ts` | 28 pure-function cases |
| `tests/integration/analytics.test.ts` | 19 endpoint cases |
| `docs/08-build/M12-EVIDENCE.md` | the checkpoint record: E01 to E08 with the commands and the observed output |
| `docs/08-build/M12-COMPLETION-REPORT.md` | this record |

Changed:

| Path | Change |
|---|---|
| `src/kernel/config.ts` | the `statistics` block |
| `src/server/request-context.ts` | `statsRangeQuery` and `statsRequest` |
| `src/ui/forms/stats-format.ts` | `formatMinutes`, `axisMinutes`, `signedMinutes`, `goalHitText` and `subjectName` (added with the client and extended by this pass) |
| `src/ui/nav.ts` | the `Statistics` entry |
| `tests/unit/config.test.ts` | four `config.statistics` pins |
| `tests/integration/support/api.ts` | the six handler imports, the `/api/app/stats` dispatch branch and the six wire schemas |
| `vitest.config.ts` | the `src/modules/analytics/**` coverage floor |

The `stats-format.ts` file was part of the module's client work and is listed as changed because the pass extended it after it first appeared; nothing else of M11 is touched.

## 5. Database changes

None. M12 adds no migration, no table, no column and no index. The read models query four existing tables and the existing indexes carry them: `ix_study_session_days_user_date` serves the daily, weekly, monthly and by-subject reads, as E07's two plans show, and `ix_plan_entries_user_date` serves the plan side of planned versus actual. No sequential scan appears in either plan.

Two decisions the milestone had to make, both recorded here because they change what a reader of the specification sees:

- **The empty state is global, not range-local.** STAT-01 describes a range-local hint ("this range has no minutes"), while FR-087 states the rule as study recorded on at least three different days. The page implements FR-087 with `getRecordedDays(userId, 3)`, so an account with three days of history sees the full view even when the selected range is empty, and a range with no minutes renders zero bars with the total at 0 rather than a second empty state. The alternative, a range-local panel, would have hidden the charts after the user narrowed the range, which reads as a loading failure.
- **The 24-month cap is inclusive.** `addMonths(from, 24)` with day clamping defines the last acceptable `to`, so a range of exactly 24 months is accepted and one day more is refused with `details.reason: "span"`. The alternative, a 730-day cap, would accept a 24-month window in a leap year differently from a common year.

## 6. Tests executed and results

| Command | Result |
|---|---|
| `npm run verify` | exit 0. `tsc --noEmit` clean; `eslint .` clean; "Boundary check passed"; unit 25 files / 193 tests passed; integration 16 files / 212 tests passed |
| `npx vitest run --project unit tests/unit/analytics.test.ts` | 28 tests passed |
| `npx vitest run --project integration tests/integration/analytics.test.ts` | 20 tests passed against PostgreSQL 18.6 |
| `npx next build` | exit 0, compiled successfully, 57 static pages generated, 82 route rows of which seven are new in M12 (`/api/app/stats/daily`, `/api/app/stats/weekly`, `/api/app/stats/monthly`, `/api/app/stats/by-subject`, `/api/app/stats/goal-hit-rate`, `/api/app/stats/planned-vs-actual` and `/statistics`) |
| `npm run test:coverage` | exit 0, 41 files / 405 tests; `src/modules/analytics` at 98.41% statements, 82.02% branches, 98.41% functions and 98.73% lines against the 80 / 70 / 70 / 80 floor; the eight earlier floors pass; the overall total is 47.99 / 37.45 / 46.12 / 48.9 against M11's 47.46 / 37.71 / 45.67 / 48.43, which limitation 1 explains |
| Performance probe | `.artifacts/m12-perf.ts` over 100,000 sessions and 100,000 day rows: p95 33.3 ms daily, 34.4 ms monthly, 44.8 ms by subject and 237.8 ms planned versus actual for a 24-month range, all inside the 1,000 ms budget, with the `ix_study_session_days_user_date` index scan confirmed by `EXPLAIN (ANALYZE, BUFFERS)` |
| Browser checks | every check in E06 passed: the five presets and the custom range with its order and span messages, the six parallel reads, the Daily, Weekly and Monthly tabs, the timer and manual split, the by-subject shares with the archived label, the goal-hit sentence, the planned tables with signed variances, the stacked tables at 360, no horizontal overflow at 360, 768, 1280 or 2560, the 44 px targets, the focus rings and the empty state on the second account |

Full commands, raw output and the measurement tables are in [M12-EVIDENCE.md](M12-EVIDENCE.md).

## 7. Technical findings and defects fixed

Three defects were found and three are recorded, plus six findings that shaped the implementation and are worth carrying forward.

| Defect | Cause | Fix and the check that covers it |
|---|---|---|
| The monthly chart printed `Oct 2026` at the left edge and again in the middle | `dateTicks` blanked a middle tick only when it matched the last label, and the monthly path passed the same formatter for the first and middle ticks | the middle tick now blanks when it repeats either end; the browser pass reads `Oct 2026`, a blank middle and `Nov 2026` (E06) |
| `getTotalsBySubject` was reachable from the route but absent from the module barrel | the barrel was written before the by-subject route landed | re-exported from `public.ts`; the typecheck and the boundary check cover it (E01) |
| The integration harness sent no `If-Match` on the archive and profile PATCH calls and expected `authentication_required` | the endpoints require the version guard and the missing-cookie code is `unauthenticated` | the harness sends `if-match` and the case expects `unauthenticated`; the 20 integration cases pass (E04) |

Findings, each of which a naive implementation would have got wrong:

1. **Reconciliation is a partition, not a sum of rounded parts.** The range total is the floored sum of seconds; day, week, month and subject rows are each recomputed from raw seconds. Rounding each row independently would put 185 and 185 but could put 184 and 186 across views. `apportionMinutes` assigns the floor plus one minute to the largest remainders, and `percentShares` does the same for percents so the subject rows read 51 and 49 and sum to 100.
2. **FR-089 is a read-side property.** Because `study_session_days` stores the local date and the minute allocation at write time, statistics never recompute a date from a timestamp. A profile timezone change therefore cannot move history, and both offsets of a DST fall-back day already share one row. The integration case proves it through the API rather than by reasoning about the zone library.
3. **The goal-hit rate cannot use the current target.** A day is judged against the target in force on that day, read from `daily_goal_history`, which is why the module imports `targetForDay` and nothing else from the goals module.
4. **The planned side must not double count.** A planned entry carries its own minutes, and a session may link to that entry. The read takes the entry's planned minutes once and the actual minutes from the session allocations, whether or not the session is linked, so an unlinked session still counts as actual.
5. **The 24-month cap is calendar arithmetic.** `addMonths(from, 24)` with day clamping accepts exactly 24 months and refuses one day more; a day-count cap would accept different windows in a leap year.
6. **The timer and manual split is a property of the day allocation.** `is_manual` lives on `study_session_days`, so a midnight-crossing manual session splits into two manual minutes counts on two days, which the EC-009 case asserts.

## 8. Known limitations

1. **The by-layer coverage floors remain unmet** (OD-M31). M12 adds and passes the `src/modules/analytics/**` floor, and the overall total is reported in section 6, but the domain 90, application 80 and overall 80 targets that [DEFINITION-OF-DONE.md](../07-roadmap/DEFINITION-OF-DONE.md) names are still neither enforced by `vitest.config.ts` nor met. The uncovered remainder is the UI layer, which no unit test renders in this tree.
2. **axe and a screen reader are not available.** E06 checks tap targets, DOM order, focus rings, `aria-invalid`, the `figure`/`figcaption` pairing and the per-bar `title`, but the automated accessibility half of the Definition of Done stays unevaluated.
3. **The charts are hand-built CSS bars.** A-14 permits it, and every chart is paired with its numbers, but there is no zoom, no data-point focus and no crosshair. The per-bar `title` is a convenience, as A-14 states.
4. **Planned versus actual is the heaviest read.** Its p95 is 237.8 ms against the 1,000 ms budget, about five times the daily read, because it runs three queries over the window: the plan entries by `local_date`, a join of the day rows to `study_sessions` to attribute minutes to a plan entry, and the subject names. The join is proportional to the window, so a 24-month window on a 10,000-session account reads 9,984 day rows. No index is missing, and if a future data set pushes the read over 700 ms, ADR-005's rollup tables become the next step rather than a wider index.
5. **One error message is deliberately local.** `invalid_date_range` in `src/ui/messages.ts` carries copy written for plans ("93 days or less"), so A-14 renders its own inline message from the `details` the API returns instead of calling `messageFor`. Consolidating that copy is a documentation-adjacent change for a later milestone.
6. **The range presets are fixed.** 7 days, 30 days, this month, the last 3 months and custom are the only choices; there is no saved or shared range, and none is specified.
7. **No export of the statistics view.** The M14 export covers the raw sessions, plans and goals, not the rendered charts.

## 9. Remaining tasks

1. The owner's approval of this record and the `m12-done` tag.
2. The by-layer coverage floors of OD-M31 and the automated accessibility half of the Definition of Done, both open since M01 and neither specific to M12.
3. If the owner wants the `invalid_date_range` copy unified across plans and statistics, the message table and A-14's inline branch change together.

## 10. Documents updated

| Document | Change |
|---|---|
| [08-build/M12-EVIDENCE.md](M12-EVIDENCE.md) | new: E01 to E08 with the commands and the observed output |
| [08-build/M12-COMPLETION-REPORT.md](M12-COMPLETION-REPORT.md) | new: this record |
| [07-roadmap/MILESTONES.md](../07-roadmap/MILESTONES.md) | the M12 card: three rows checked, the Definition of Done row left unchecked, and the "As built" note |
| [IMPLEMENTATION-READINESS.md](../IMPLEMENTATION-READINESS.md) | section 6 gains the M12 paragraph; section 7 authorizes through M12 and names M13 next |
| [OPEN-DECISIONS.md](../OPEN-DECISIONS.md) | section G gains the 2026-11-29 M12 execution row |
| [DOCUMENTATION-INDEX.md](../DOCUMENTATION-INDEX.md) | the two new build records and the inventory at 107 documents and 27 build records |
| [docs/README.md](../README.md) | the status line, the reading order and the key numbers |
| [README.md](../../README.md) | the build state leads with M12 and the navigation line lists Statistics |
| [CHANGELOG.md](../CHANGELOG.md) | the 2026-11-29 M12 section |

No change was needed in [API-ENDPOINTS.md](../06-api-integrations/API-ENDPOINTS.md), which already specifies STAT-01 to STAT-06, in [PAGE-SPECIFICATIONS.md](../05-ui-ux/PAGE-SPECIFICATIONS.md), which already specifies A-14, or in [DATA-DICTIONARY.md](../04-database/DATA-DICTIONARY.md), because M12 adds no table.

## 11. Definition of Done level

PARTIAL, for the same three reasons M01 to M11 record:

- The by-layer coverage floors of OD-M31 are neither enforced nor met, although the module floor M12 adds passes.
- axe cannot run in this tree and no screen reader was driven, so the automated half of the accessibility row is unevaluated; the manual half is in E06.
- The `m12-done` tag is the owner's step, and no milestone-done tag exists.

Everything else is checked: every FR in scope has behavior with no stub or placeholder, the earlier milestones show no regression, typecheck, lint and the boundary check are clean, 193 unit and 212 integration tests pass, the performance budget is measured with its index confirmed, no secret or personal data is in the repository, and the affected documents are updated.

## 12. Recommended next milestone

M13 Dashboard and onboarding. It depends on M11 and M12, both delivered, and the roadmap places it next in the default sequential order. It is the first milestone that composes the earlier modules rather than adding one: the dashboard's seven-day minutes by subject is a call to STAT-04, which M12 now provides, and the onboarding wizard reads goals from M08 and subjects from M03. M05 through M12 stay open on their Definition of Done rows until the coverage, screen-reader and axe gaps are closed and the owner has tagged each one.