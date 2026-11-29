# M11 Evidence

> Status: executed 2026-11-28 and 2026-11-29 on `main`; build work tree `D:/Portofolio/Lumora`. Every command below was run in this session and outputs are pasted as observed. The milestone record is [M11-COMPLETION-REPORT.md](M11-COMPLETION-REPORT.md); the milestone card is [MILESTONES.md](../07-roadmap/MILESTONES.md) M11.

## Rules

- One section per checkpoint. Paste the exact command and the observed output.
- Record runtime, library and database versions.
- State pass or fail against the M11 checklist row. On fail or partial, name the cause and the row that stays unchecked.
- A row with no evidence stays unchecked in [MILESTONES.md](../07-roadmap/MILESTONES.md).
- No secret, token or personal data appears here.

## Checklist status

| M11 completion row | State | Evidence |
|---|---|---|
| Create, edit, autosave, render, delete work | PASS | E03 pins the render pipeline and the cursor round-trip in 14 unit cases; E04 runs 23 integration cases over NOTE-01 to NOTE-06, including the microsecond cursor, the archived-subject rules, the version guard and the idempotent create; E06 drove the production build and created, autosaved, edited, previewed, filtered and deleted real notes at four widths, and the same pass saved the FR-049 post-session status and note in one action |
| XSS corpus passes with no script or event-handler survivors | PASS | E03's first two cases run the NFR-015 corpus through `renderNoteMarkdown` and assert no `script`, event-handler attribute, frame, style attribute or hostile URL survives, while `blocked` is set and the safe text is kept; E04's render cases repeat the corpus through NOTE-05 |
| Conflict resolution verified | PASS | E04 answers a stale save with the full current note and never merges (EC-020, AC-FR-103-1); E06 drove the dialog against a second writer and exercised `Keep mine` (version 10 to 12) and `Keep both as two notes` (the copy landed in the list and the editor adopted the other version) |
| Purge handler and export contributor registered | PASS | E07: `notes` is registered in both registries after `tasks` and before `topics` and `subjects`; the profile registry test that pins both key lists names `notes` and is green in E01 |
| DEFINITION-OF-DONE.md checked | PARTIAL | E08: every milestone-level item is evaluated. Three rows stay partial or open and are the same three records since M01: the by-layer coverage floors (OD-M31) together with the lower overall total, the axe and screen-reader half of the accessibility row because no browser-automation dependency is installed in this tree, and the `m11-done` tag, which the owner creates |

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
| unified, remark and rehype | unified 11.0.5, remark-parse 11.0.0, remark-rehype 11.1.2, rehype-sanitize 6.0.0, rehype-stringify 10.0.1 |
| embedded-postgres | 18.6.0-beta.19 |
| PostgreSQL | 18.6, embedded. The integration suite starts its own instance on a free ephemeral port; the browser run used port 55432 through `.artifacts/pg-m11.ts` with all ten migrations applied (`0001` to `0010`) |
| Browser used for the runtime checks | managed Chromium through the omp browser device, viewport 360, 768, 1280 and 2560 wide |
| Browser account | `m11-owner@example.com` with the profile zone UTC, created through the signup form; the subject `Calculus` and the topic `Limits` |

Host clock is UTC+07. The browser profile zone is UTC, so every instant in E06 is the UTC instant; the app's today during the browser pass was 2026-11-29.

## E01 Typecheck, lint, boundaries and the full suite

- Requirement: the tree proves itself (DEFINITION-OF-DONE section 2) and the M11 card's test row.
- Command: `npm run verify`, which is `npm run typecheck && npm run lint && npm run boundaries && npm run test && npm run test:integration`.
- Result: exit 0. The typecheck printed no diagnostic, `eslint .` printed no finding and the boundary check printed "Boundary check passed." The two test tiers as observed:

```
> lumora@0.1.0 test
> vitest run --project unit

 Test Files  24 passed (24)
      Tests  165 passed (165)

> lumora@0.1.0 test:integration
> vitest run --project integration

 Test Files  15 passed (15)
      Tests  192 passed (192)
```

- The unit tier went from 23 files / 151 cases to 24 files / 165 cases: `tests/unit/notes.test.ts` adds 14 and `tests/unit/config.test.ts` gains three `config.notes` pins. The integration tier went from 14 files / 169 cases to 15 files / 192 cases: `tests/integration/notes.test.ts` adds 23 and `tests/integration/profile.test.ts` gains `notes` in both pinned registry lists.
- This run is the one after the two client fixes described in section 7 of the record, and it is the last `npm run verify` of the milestone.

## E02 Production build

- Requirement: the milestone ships in a production build (DEFINITION-OF-DONE section 2).
- Command: `npx next build`.
- Result: exit 0. Output as observed:

```
▲ Next.js 16.4.6 (Turbopack)
- Environments: .env.local
✓ Compiled successfully
✓ Generating static pages using 7 workers (48/48)
```

- The route table now holds 75 rows against the 70 rows of `.artifacts/next-build-m10.log`: the five M11 entries are the three API routes `ƒ /api/app/notes`, `ƒ /api/app/notes/[noteId]`, `ƒ /api/app/notes/[noteId]/render` and the two pages `ƒ /notes`, `ƒ /notes/[noteId]`. The count stayed at 75 across the three builds of this pass, including after the two client fixes in section 7 of the record.
- The build turns the browser checks in E06 into checks against the production server: `npx next start -p 3100` served the same artifacts, not `next dev`.

## E03 Unit tests

- Requirement: the M11 card's test row (`XSS corpus`) and the sanitization deliverable of NFR-015 and ADR-007.
- Command: `npx vitest run --project unit tests/unit/notes.test.ts`.
- Result: 1 file passed, 14 tests passed, run inside the E01 unit tier. The suite drives `renderNoteMarkdown` and the cursor helpers with no database and no HTTP.

| Case | What it pins |
|---|---|
| strips scripts, handlers, frames, styles and hostile URLs from every payload | the NFR-015 corpus: `script`, `onerror`, `iframe`, `style`, `javascript:` and `data:` payloads produce no script node, no event-handler attribute, no frame, no style attribute and no surviving hostile URL |
| reports blocked content without losing the safe part of the note | a refused payload sets `blocked` and the safe text before and after it still renders |
| leaves a clean note unmarked | a note with no refused content carries `blocked` false and no notice paragraph |
| allows only http, https and mailto links and marks them noopener | `http`, `https` and `mailto` survive, and every link carries `rel` with `noopener` and `noreferrer` |
| reports a link whose scheme is refused instead of dropping it silently | a `javascript:` link renders no anchor and sets `blocked` |
| drops images unless allowImages is on | with the default off, an image renders nothing and does not set `blocked` |
| strips a source that is not http(s) even when images are on | `data:` and relative sources render no image while `allowImages` is true |
| renders the markdown the formatting help lists | each construct the help panel names renders the tag it promises |
| renders an empty note as empty html and never throws | the empty body is the empty string of html |
| round-trips the microsecond timestamp and the id | `decodeCursor(encodeCursor(...))` returns the microsecond text and the id unchanged |
| keeps the microseconds a JS Date would truncate | a `...123456Z` key stays `...123456Z` through the cursor, which a `Date` would round to `.123` |
| rejects anything it did not issue | a truncated marker, a non-UUID id, a non-microsecond timestamp and a non-base64 string each throw `page cursor is invalid` |
| uses the note marker so a cursor from another list is refused | a to-do cursor is refused by the note decoder |
| matches the bounds in the data dictionary and API-SCHEMAS 12 | the `config.notes` pins: title 200, body 100,000, page 50 and max page 100 |

## E04 Integration tests

- Requirement: the M11 card's acceptance criteria, the conflict test with two writers and the ownership contract.
- Command: `npx vitest run --project integration tests/integration/notes.test.ts`.
- Result: 1 file passed, 23 tests passed, run inside the E01 integration tier against PostgreSQL 18.6 migrated through `0010_notes.sql`. The cases run inside transactions that are rolled back, so the suite leaves no rows.

What the 23 cases cover, by area:

| Area | Cases |
|---|---|
| NOTE-02 create | the stored markdown is byte-identical and the version starts at 1 (AC-FR-100-1); the body defaults to the empty string and 100,001 characters are refused before any row is written, with the 100,000-character bound accepted (AC-FR-100-4); a title outside 1..200 and an unknown subject are refused; an archived subject and a topic that belongs to another subject are refused (BR-029); the same `Idempotency-Key` replays and a reused key with a new body is refused (EC-021) |
| NOTE-01 list and cursor | `updatedAt` descending, a 200-character preview and an edit moving the row first (AC-FR-101-1); the cursor walks every row exactly once with a pinned timestamp as the tie-break, which is the microsecond case; the subject and topic filters and their pair check, including `member_of_subject` and a foreign subject answering 404; a page size outside 1..100 and a cursor the server did not issue are refused |
| FR-104 archived subject | the list hides the notes of an archived subject and a restore returns them unchanged |
| NOTE-04 edit and conflict | the changed fields save and the version moves by exactly one (AC-FR-100-3); a stale save answers the full current note and never merges (EC-020, AC-FR-103-1); `If-Match` and at least one field are required; an oversized body is refused and the stored row is untouched; a subject move clears the old topic; an archived subject refuses edits and deletes (EC-007) |
| NOTE-05 render | scripts, handlers, frames and hostile URLs are neutralised (NFR-015); images render only with `allowImages=true`; a note whose subject is archived answers 404 |
| NOTE-06 delete | the matching version deletes and a retry finds nothing (AC-FR-104-1); `If-Match` is required and a stale version is refused (EC-020) |
| Ownership | a foreign user's note is 404 on every endpoint and never appears in a list |
| Purge and export | `purgeNotes` removes the caller's rows and `exportNotes` returns the section, and the purge order test pins `notes` before the subjects and topics it depends on |

## E05 Coverage

- Requirement: DEFINITION-OF-DONE section 2 ("Coverage floors met ... and not lower than before"); the M11 card adds the `src/modules/notes/**` floor.
- Command: `npm run test:coverage` (`vitest run --coverage`, both projects).
- Result: exit 0, 39 test files / 357 tests, so all eight per-path floors (kernel, exams, plans, timer, goals, calendar, tasks, notes) were met.

| Scope | % Stmts | % Branch | % Funcs | % Lines | Floor | State |
|---|---|---|---|---|---|---|
| `src/modules/notes/**` | 91.97 | 89.93 | 100 | 93.75 | 80 / 70 / 70 / 80 | PASS |
| `src/kernel/**` | 88.95 | 77.16 | 89.28 | 93.92 | 80 / 70 / 70 / 80 | PASS |
| `src/modules/tasks/**` | 90.05 | 85.79 | 100 | 91.71 | 80 / 70 / 70 / 80 | PASS |
| `src/modules/calendar/**` | 100 | 83.33 | 100 | 100 | 80 / 70 / 70 / 80 | PASS |
| `src/modules/plans/**` | 95.27 | 88.98 | 100 | 94.53 | 80 / 70 / 70 / 80 | PASS |
| `src/modules/goals/**` | 94.17 | 84.48 | 94.11 | 96.73 | 80 / 70 / 70 / 80 | PASS |

The overall figure is 47.46% statements, 37.71% branches, 45.67% functions and 48.43% lines across `src/**`, against M10's 49.03 / 38.22 / 46.88 / 49.99. The total went down although the new module clears its floor: the two new client files (`note-editor.tsx` at about 740 lines and `note-list.tsx`) and the two new pages carry no unit test, so they add uncovered statements that the notes service and render tests cannot offset. The uncovered remainder is still the UI components and screens, which no unit test renders in this tree. The by-layer floors the Definition of Done names (domain 90%, application 80%, overall 80%) are still neither enforced nor met, which is the OD-M31 gap M01 to M10 recorded, and E08 records this row as partial for that reason and for the lower total.

## E06 Browser pass

- Requirement: the milestone ships on a production build, A-10, A-11 and FR-049 work end to end, and no surface scrolls sideways at 360 px (DEFINITION-OF-DONE section 2, NFR-051).
- Environment: `npx next start -p 3100` serving the E02 build, against the development PostgreSQL on port 55432 with all ten migrations applied. Managed Chromium through the omp browser device at 360x900, 768x900, 1280x900 and 2560x900. Account `m11-owner@example.com`, profile time zone UTC, the subject `Calculus` and the topic `Limits`.

What was driven, and what was observed:

| Step | Observed |
|---|---|
| A-10 list | `/notes` groups the rows under the subject heading "Calculus" with a two-line preview per row; the New note dialog creates a note whose markdown is stored exactly and lands at version 1 |
| A-11 autosave | typing in the body moves the status from `Saving` to `Saved` within the 5-second delay; the preview panel then shows the saved text, which is the NOTE-05 read of the stored markdown |
| Preview tab | below 1024 px the Edit/Preview buttons render with `aria-pressed` true on the shown pane; the Preview pane is absent until Preview is chosen, and the editor is hidden while it is shown |
| Conflict, keep mine | a second tab (same account) changed the title to "Week 3 summary from elsewhere" and saved; the first tab's autosave answered 409 and the dialog "This note changed elsewhere" showed both versions; `Keep mine` saved over the newer version (version 10 to 12) and announced "Saved." |
| Conflict, keep both | `Keep both as two notes` created "Week 3 summary (copy)" carrying the local text, left the editor on the other tab's version, and announced "Both versions kept. Your copy is in Notes." |
| Offline | with the browser offline the status reads "Offline. Changes are kept on this device.", the failed save exposes Retry, and returning online saves the text without a keystroke (version 6 to 7 with the typed sentence stored) |
| Draft restore | text typed and the page reloaded before the 5-second autosave: the notice "Unsaved text from this browser was restored" appears, the text is back in the field, and the next autosave stores it |
| Leave guard | the breadcrumb link with unsaved text opens "Leave this page?" with Leave and Stay (Escape closes it); Stay keeps the page and the text, Leave goes to `/notes` |
| Delete | the row menu's Delete opens the dialog titled `Delete note "Week 3 summary (copy)"?`; confirming lands on `/notes?deleted=1`, the polite live region reads "Note deleted", and one row remains |
| Filters | the subject select asks `?subjectId=...`; the topic select is enabled once a subject is chosen and asks `?subjectId=...&topicId=...` |
| FR-049 | a 65-second stopwatch run on Calculus/Limits stopped into "Session saved" with "Saved: Calculus, 1 min", "Topic status for Limits" and "Note for Limits"; one Save wrote the status `done` through PATCH and the note `Limits session note` with the typed body through NOTE-02, announced "Topic status and note saved." and closed the panel |

Layout, `documentElement.scrollWidth` against `clientWidth`:

| Viewport | list | editor | columns | tab control | horizontal overflow |
|---|---|---|---|---|---|
| 360 | 360 / 360 | 360 / 360 | one | shown, Edit and Preview | none |
| 768 | 768 / 768 | 768 / 768 | one | shown, Edit and Preview | none |
| 1280 | 1280 / 1280 | 1280 / 1280 | two | hidden | none |
| 2560 | 2560 / 2560 | 2560 / 2560 | two | hidden | none |

The 360 px editor renders a 296 px title field, so the title row does not overflow the card. Grayscale review: the save state prints as words ("Saved", "Saving", "Not saved", "Offline. Changes are kept on this device."), the blocked notice is a text paragraph inside the preview, and the grouped list heading is a heading rather than a color band, so no state is carried by color alone (NFR-043). The screenshots are `.artifacts/m11-list-{360,768,1280,2560}.png`, `.artifacts/m11-editor-{360,768,1280,2560}.png` and `.artifacts/m11-editor-360-preview.png`.

## E07 Registries

- Requirement: the M11 card's "Purge handler and export contributor registered" row and DEFINITION-OF-DONE section 2.
- Command and observed output:

```
node --env-file=.env.local --import tsx -e "import { container } from './src/server/container.ts'; import { purgeHandlers, exportContributors } from './src/kernel/registries.ts'; container(); console.log('purge', JSON.stringify([...purgeHandlers.keys()])); console.log('export', JSON.stringify([...exportContributors.keys()]));"
purge ["profile","auth","exams","plans","timer","sessions","goals","tasks","notes","topics","subjects"]
export ["profile","exams","plans","timer","sessions","goals","tasks","notes","subjects","topics"]
```

- `notes` is registered in both lists after `tasks` and before `topics` and `subjects`, because `notes` holds NO ACTION composite keys to both and a purge must remove the notes before the subjects they name (BR-029). `tests/integration/profile.test.ts` pins both key lists in both orders with `notes` included and its suite is green in E01.

## E08 Definition of Done

Milestone level, [DEFINITION-OF-DONE.md](../07-roadmap/DEFINITION-OF-DONE.md) section 2:

| Item | State | Evidence |
|---|---|---|
| All acceptance criteria ids pass | PASS | AC-FR-100-1 to AC-FR-100-4, AC-FR-101-1, AC-FR-103-1 to AC-FR-103-3, AC-FR-104-1 and the note half of AC-FR-049-* are mapped to the 14 unit and 23 integration cases of E03 and E04 and to the browser steps of E06 |
| Every FR in scope has implemented behavior | PASS | FR-100 (create, read, edit), FR-101 (list with preview), FR-102 (markdown), FR-103 (conflict), FR-104 (delete and the archived-subject rule), ADR-007 sanitization and FR-049's note prompt across NOTE-01 to NOTE-06, A-10 and A-11; no stub, placeholder, mock or `TODO` is left in `src/modules/notes/**`, the three route files, the two pages or the clients |
| Tests per the TESTING-STRATEGY matrix are green | PASS | E01: unit 165 and integration 192, both green, of which 14 and 23 are M11 |
| Typecheck, lint and boundary check pass | PASS | E01 |
| Coverage floors met and not lower than before | PARTIAL | E05: the `src/modules/notes/**` floor (80 / 70 / 70 / 80) is met at 91.97 / 89.93 / 100 / 93.75 and the seven earlier floors still pass. The by-layer floors this item names (domain 90%, application 80%, overall 80%) are still neither enforced nor met, the OD-M31 gap unchanged since M01, and the overall total fell from 49.03% to 47.46% statements because the two new client files and the two new pages carry no unit test |
| Ownership contract test per new resource | PASS | E04: every note read and write is scoped by `user_id`; a foreign note answers 404 on every endpoint and never appears in a list |
| Purge handler and export contributor per new user-data table | PASS | E07: `notes` is registered in both registries after `tasks` and before `topics` and `subjects`, and both pinned key lists carry it |
| Idempotency and concurrency requirements verified | PASS | E04: NOTE-02 replays on the same `Idempotency-Key` and refuses a reused key with a new body (EC-021); NOTE-04 and NOTE-06 require `If-Match` and answer `stale_version` with `details.current` (EC-020); E06 drove the three-way conflict choice against a second writer |
| Migrations apply from an empty database and from the previous schema | PASS | M11 adds `0010_notes.sql`; the integration environment migrates an empty database through all ten migrations on every run (E04) and the browser environment applied the same set through `.artifacts/pg-m11.ts` |
| Accessibility: axe zero serious or critical, manual keyboard pass, no horizontal scroll at 360 px | PARTIAL | No horizontal scroll at any of the four widths (E06). axe cannot run in this tree (no browser-automation dependency, the same gap M01 to M10 recorded) and no screen reader was driven; the pages use native inputs, selects, textareas and buttons, the tab pair carries `aria-pressed`, the preview notice carries `role="note"`, the dialogs are native `<dialog>` elements with focus on the primary action, every mutation announces through a polite live region, and the status prints as text (NFR-043) |
| Error, empty and loading states implemented | PASS | E06: the offline status, the failed save with Retry, the "Not saved" state, the conflict dialog with its three choices, the leave dialog and the empty list state all render; the editor shows `Saving` while a request is in flight |
| Structured logs carry no secrets or note content | PASS | M11 logs no note title or body; the redaction tests of M01 are unchanged and green |
| Docs updated: SDD, DATA-DICTIONARY, API-ENDPOINTS, PAGE-SPECIFICATIONS as affected | PASS | DATA-DICTIONARY names `notes`; the routes implement API-ENDPOINTS NOTE-01 to NOTE-06 and the pages implement PAGE-SPECIFICATIONS A-10 and A-11 as written; the documents M11 changed are listed in section 10 of the record |
| REQUIREMENT-TRACEABILITY updated | PASS | FR-100 to FR-104 and FR-049 were already mapped; M11 changes no requirement, so the map needed no row |
| MILESTONES.md checklist fully checked | PARTIAL | Four of the five rows are checked; the Definition of Done row stays unchecked, which is what this table explains |
| Completion report produced in the Build Mode format | PASS | [M11-COMPLETION-REPORT.md](M11-COMPLETION-REPORT.md) |
| No future-phase feature code is reachable | PASS | M11 is MVP: notes are reachable at `/notes` and `/notes/[noteId]`, and nothing of M12 (statistics), M13 (dashboard) or later is added or flagged |
| Tag `m11-done` created | NOT DONE | The owner commits and tags; nothing in this session was committed, staged or tagged |

Task level, [DEFINITION-OF-DONE.md](../07-roadmap/DEFINITION-OF-DONE.md) section 1: the change stays inside M11, stage 1 to stage 4 pass (E01), inputs are validated on the server with the documented codes (`validation_failed` for a bad enum or a malformed page size, `invalid_page_size` for a limit outside 1..100, `invalid_cursor` for a cursor the server did not issue, `input_too_large` with `{ limit, actual, unit }`, `stale_version` with `details.current`, `version_required`, `subject_archived`, `member_of_subject` and `not_found`), no secret or personal data reaches a log or a fixture, no `TODO` or stub is left, the touched documents are updated, and the milestone record was written for review. Stage 5, the squash merge, is the owner's.

## Defects found and fixed in this pass

Each fix is described with its cause and the case, check or reason that now covers it in section 7 of [M11-COMPLETION-REPORT.md](M11-COMPLETION-REPORT.md).

| Defect | Cause | Fix and what now covers it |
|---|---|---|
| A dead `_character` parameter failed lint | the character counter loop destructured an unused element while filtering surrogate pairs | the loop reads `charCodeAt` and never binds the element, so `eslint .` is clean and the counter still counts characters rather than UTF-16 units |
| `del` sat in an allowlist no input can reach | the schema copied a tag from the help text, but `remark-parse` alone never emits `del` (that needs `remark-gfm`) | `del` left the allowlist; the unit case renders every construct the help lists and none of them needs it |
| A refused scheme was reported as clean | `renderNoteMarkdown` set `blocked` from the sanitized tree only, and `rehype-sanitize` drops a `javascript:` link silently | `schemeOf` and `schemeAllowed` inspect the markdown links and images before sanitizing and set `blocked` for a refused scheme; the unit case `reports a link whose scheme is refused instead of dropping it silently` pins it |
| The preview never caught up with the autosave | the preview effect depended on the edited body, so it re-rendered the editor's draft and overwrote the server HTML with the saved body at the wrong moment | the effect depends on `[allowImages, note.id, saved.body]` with a 300 ms delay, so NOTE-05 renders the stored text after a save; the browser pass reads the saved sentence in the preview after the status says `Saved` |
| The draft was deleted before it was restored | the draft-write effect runs before the restore effect and removed the key on its first pass, when `dirty` is false | a `draftFirstPass` ref makes the first pass a no-op, so the restore effect reads the draft it was written for; the browser pass reloads with unsaved text and reads the restore notice and the text |
| The list announced nothing after a delete | A-10 had no live region for the editor's return | the list reads `?deleted=1`, announces "Note deleted" once through a polite live region and clears the flag with a ref guard; the browser pass reads the announcement after the delete |
| The delete confirm did not name the note | the dialog used a generic title | the title is `Delete note "<title>"?`; the browser pass reads the note's title in the dialog |
| The offline state had no text | the status computed only `Saving`/`Saved`/`Not saved` | the status adds the `offline` branch, "Offline. Changes are kept on this device."; the browser pass reads it with the browser offline |