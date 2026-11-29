# M11 Completion Report

> Status: M11 execution record, 2026-11-28 and 2026-11-29, awaiting the owner's approval and tag. Commands, raw output, the browser measurements and the defects found are in [M11-EVIDENCE.md](M11-EVIDENCE.md). M11 is built and verified; its DoD row stays partial because the by-layer coverage floors the document names are still not enforced beyond the module floor M11 added, axe cannot run in this tree and no screen reader was driven, and the tag is the owner's step. No ADR is Accepted, no vendor is selected, no OD row is closed, and nothing is committed, staged or tagged by me.

## 1. Executive summary

M11 adds notes: a note list with filters and a keyset cursor, a full-screen editor with markdown and a sanitized preview, and the post-session note prompt of FR-049 that M07 left open. The table `notes` arrives in `0010_notes.sql`, with NO ACTION composite keys to `subjects` and `topics` so a purge removes the notes first and an archive never deletes history. The module lives at rank 10 and imports `../topics/public` and `../subjects/public`.

The API is NOTE-01 to NOTE-06 under `/api/app/notes`. `NOTE-02` runs through `runIdempotent` on the `note.create` scope. `NOTE-04` requires `If-Match` and answers `stale_version` with `details.current`, which the editor turns into the conflict choice AC-FR-103-3 asks for. The cursor is a keyset over `(updated_at, id)` where the timestamp travels as Postgres microsecond text and is compared by its own text: a JS `Date` holds milliseconds, so round-tripping a Postgres timestamp through one would either repeat or drop a page row.

Markdown is rendered by a real pipeline, `remark-parse` into `remark-rehype` into `rehype-sanitize` into `rehype-stringify`, per ADR-007. Sanitization happens at render time only and the stored markdown is never modified, so `NOTE-05` and the editor preview always render stored text through the same single sanitizer. The allowlist covers the tags the help panel lists, `http` and `https` for images and links plus `mailto` for links; a refused scheme renders nothing and the answer carries the visible notice "Some content was blocked for safety." The sanitized output is not a wire field, so `RenderedNote` stays `{ html }` as API-SCHEMAS section 12 writes it.

The faces are A-10 at `/notes` and A-11 at `/notes/[noteId]`. A-10 groups the rows under their subject, shows a two-line preview and a New note dialog, and announces "Note deleted" once when the editor returns with `?deleted=1`. A-11 is a two-column editor on wide screens and an Edit/Preview tab pair below 1024 px, with a 5-second autosave, Cmd/Ctrl+S, a character counter that counts characters rather than UTF-16 units, a Draft on this device copy that survives a reload, an offline state that keeps the text and retries on reconnect, an in-app leave guard, and the three-way conflict resolution. FR-049 is complete: stopping a study session offers the topic status and a note, and one Save writes both through the existing NOTE-02 path with a reused `Idempotency-Key`.

Everything M11 claims is proven by a command run in this repository: typecheck, lint, the boundary check, 165 unit tests, 192 integration tests against PostgreSQL 18.6, a production build, the coverage run with the notes module against the floor M11 added, and browser checks at four viewport widths against the production build, including a 65-second timer run that produced a real note.

M11 is not a full pass. `DEFINITION-OF-DONE.md checked` is partial for the same three reasons every milestone since M01 has recorded: the by-layer coverage floors, axe and the screen reader, and the owner's tag. Eight defects were found and fixed in this pass, and two of them were client defects the unit and integration tiers cannot see, both exposed by the browser pass: the preview never refreshed after an autosave, and the draft effect deleted the local draft before the restore effect could read it. All eight are in section 7 with the case, check or reason that now covers each.

## 2. Scope and authorization

| Item | Record |
|---|---|
| Milestone | M11 Notes ([MILESTONES.md](../07-roadmap/MILESTONES.md)) |
| Authorization | Owner instruction "started" in the build session, which starts this milestone after the M10 approval; the scope is the M11 card fixed by `Build Mode.txt` and the roadmap, recorded in [OPEN-DECISIONS.md](../OPEN-DECISIONS.md) section G, 2026-11-29 |
| Repository | `D:/Portofolio/Lumora`, branch `main`; no commit, stage or tag was made by me |
| In scope | NOTE-01 to NOTE-06 at `/api/app/notes`; A-10 at `/notes`; A-11 at `/notes/[noteId]`; markdown with a sanitized preview (FR-100, FR-101, FR-102, FR-104, ADR-007); the version guard and the conflict choice (FR-103, AC-FR-103-1 to AC-FR-103-3); the note half of FR-049 (the post-session note prompt); the purge handler and export contributor (NFR-031, FR-130, FR-131) |
| Out of scope | The dashboard (M13), note sharing, note search beyond the documented filters, attachments, WYSIWYG editing, version history, and any topic or subject picker beyond the documented selects; nothing of the M12 import or the M13 dashboard is added or flagged |
| Build Mode rules | No invented specification: every route, filter, order, label and message traces to FR-100 to FR-104, FR-049, NFR-031, NFR-043, NFR-054, BR-029 or a named document section. No open decision was resolved silently: M11 records its choices in section 7 and in [OPEN-DECISIONS.md](../OPEN-DECISIONS.md) and closes none |

## 3. Functionality delivered

| Area | What exists now | Proof |
|---|---|---|
| Create | NOTE-02 inserts a note with a title of 1 to 200 characters and a body of 0 to 100,000 characters (AC-FR-100-1, AC-FR-100-2); the body defaults to the empty string; the topic must belong to the subject and the subject must be active; the call is idempotent on `Idempotency-Key` | `tests/integration/notes.test.ts`, browser check in E06 |
| Read | NOTE-01 lists with the subject and topic filters, the `updated_at DESC, id DESC` order and a keyset cursor; NOTE-03 reads one by id; both scoped by `user_id` and both answering `not_found` for an archived subject | `tests/integration/notes.test.ts` |
| Edit | NOTE-04 requires `If-Match` and one changed field; a stale version answers `stale_version` with `details.current` (EC-020, AC-FR-103-1); a subject move re-checks the topic; an archived subject is refused with `subject_archived`; an oversized body is refused with `input_too_large` and the `{ limit, actual, unit }` detail | `tests/integration/notes.test.ts`, browser check in E06 |
| Conflict | the editor catches `stale_version` and offers Keep mine, Keep theirs and Keep both as two notes (AC-FR-103-2, AC-FR-103-3); the copy takes the title suffix " (copy)" sliced to the 200-character bound and lands in the same subject and topic | browser check in E06 |
| Delete | NOTE-06 requires `If-Match`, hard-deletes and answers 204; a retry after success is 404 | `tests/integration/notes.test.ts`, browser check in E06 |
| Preview | `renderNoteMarkdown` runs the unified pipeline with `rehype-sanitize`; the allowlist is the tag set the help lists; refused schemes render nothing and set the blocked notice (FR-101, FR-102, FR-104, ADR-007) | `tests/unit/notes.test.ts`, `tests/integration/notes.test.ts`, browser check in E06 |
| Cursor | a keyset over `(updated_at, id)` whose cursor carries the Postgres microsecond text and the id, re-encoded and compared on decode; a tampered or foreign cursor answers `invalid_cursor` | `tests/unit/notes.test.ts`, `tests/integration/notes.test.ts` |
| A-10 page | grouped rows with a two-line preview, the subject and topic filters, a New note dialog, an empty state and the "Note deleted" announcement | `src/ui/forms/note-list.tsx`, browser check in E06 |
| A-11 page | two columns at 1024 px and wider, an Edit/Preview tab pair below, autosave, Cmd/Ctrl+S, the character counter, the draft copy, the offline state, the leave guard, the delete confirm and the conflict dialog | `src/ui/forms/note-editor.tsx`, browser check in E06 |
| FR-049 | stopping a session of one minute or more offers the topic status and a note; one Save writes the status through PATCH and the note through NOTE-02 under one reused key; a note failure keeps the text and reports that the status was saved | `src/ui/forms/timer-screen.tsx`, browser check in E06 |
| Data ownership | every read and write is scoped by `user_id`; a foreign note is 404 and never appears in a list | `tests/integration/notes.test.ts` |
| Rate limit | the routes use the existing `standard` and `heavy` kinds; no new config key beyond `config.notes` | `src/app/api/app/notes/**` |
| Registries | a purge handler and an export contributor on `section: "notes"`, registered before `topics` and `subjects` | E07 in `M11-EVIDENCE.md` |

## 4. Files

New:

| Path | Role |
|---|---|
| `src/modules/notes/service.ts` | `createNote`, `getNote`, `listNotes`, `editNote`, `deleteNote`, `purgeNotes`, `exportNotes`, `renderNote`, `encodeCursor`, `decodeCursor` and the validators |
| `src/modules/notes/render.ts` | the unified pipeline, the sanitize schema, `schemeOf` and `schemeAllowed`, `renderNoteMarkdown` |
| `src/modules/notes/public.ts` | the module's public surface: the service and render exports and the wire types |
| `src/app/api/app/notes/route.ts` | NOTE-01 GET and NOTE-02 POST |
| `src/app/api/app/notes/[noteId]/route.ts` | NOTE-03 GET, NOTE-04 PATCH and NOTE-06 DELETE |
| `src/app/api/app/notes/[noteId]/render/route.ts` | NOTE-05 GET |
| `src/app/notes/page.tsx` | A-10, server component with the session guard and the initial list |
| `src/app/notes/[noteId]/page.tsx` | A-11, server component with the session guard and the server-rendered preview |
| `src/ui/forms/note-list.tsx` | the A-10 client: filters, grouped rows, the New note dialog and the live region |
| `src/ui/forms/note-editor.tsx` | the A-11 client: fields, autosave, preview, draft, offline, leave guard, delete and the conflict dialog |
| `db/migrations/0010_notes.sql` | the `notes` table, its checks, its composite keys and its indexes |
| `tests/unit/notes.test.ts` | 14 cases over the render pipeline, the cursor and the config pins |
| `tests/integration/notes.test.ts` | 23 cases over NOTE-01 to NOTE-06, ownership, purge and export |
| `docs/08-build/M11-EVIDENCE.md` | the checkpoint record: E01 to E08 with the commands and the observed output |

Modified:

| Path | Change |
|---|---|
| `src/ui/nav.ts` | the `Plan` group gains `Notes` at `/notes`; `shippedRoutes` gains it |
| `src/kernel/config.ts` | the `notes` block (`titleMaxLength` 200, `bodyMaxLength` 100000, `pageSize` 50, `maxPageSize` 100, `previewLength` 200, `autosaveDelayMs` 5000) |
| `src/server/request-context.ts` | `createNoteSchema`, `updateNoteSchema`, `noteListQuery` and `renderNoteQuery` |
| `src/server/container.ts` | the `notes` purge handler and export contributor, registered before `topics` and `subjects` |
| `src/ui/format.ts` | `formatEditedAt` |
| `src/ui/control.tsx` | `Button.pressed` renders `aria-pressed`; `Textarea` accepts `className` |
| `src/ui/dialog.tsx` | the `wide` dialog size |
| `src/ui/forms/feedback.ts` | `failureBody` renders the `input_too_large` detail with the `characters` unit |
| `src/ui/forms/timer-screen.tsx` | the post-session panel gains the topic status and the note field; the save path writes both (FR-049) |
| `src/app/timer/page.tsx` | passes `noteBodyMaxLength` to `TimerScreen` |
| `tests/integration/support/api.ts` | the three note routes in the harness dispatch and the `noteSchema`, `noteListItemSchema`, `noteListSchema` and `renderedNoteSchema` wire schemas |
| `tests/integration/profile.test.ts` | `notes` added to both pinned registry key lists |
| `tests/unit/config.test.ts` | three `config.notes` pins |
| `vitest.config.ts` | the `src/modules/notes/**` coverage floor |

## 5. Database changes

`0010_notes.sql` creates `notes`:

- columns `id` (uuid), `user_id` (uuid, cascade on delete), `subject_id` (uuid), `topic_id` (uuid, nullable), `title` (text, 1 to 200 after `btrim`), `body` (text, default the empty string, at most 100,000 characters), `version` (integer, at least 1), `created_at` and `updated_at`.
- composite NO ACTION keys `(subject_id, user_id)` to `subjects` and `(topic_id, subject_id)` to `topics`, so a subject or topic purge is blocked until the notes are gone and an archive never cascades a delete (BR-029).
- `ix_notes_user_updated` on `(user_id, updated_at DESC, id DESC)` for the NOTE-01 order, `ix_notes_subject` for the subject filter and `ix_notes_topic ... WHERE topic_id IS NOT NULL` for the topic filter.

The integration environment migrates an empty database through all ten migrations on every run. The purge order in `container.ts` places `notes` after `tasks` and before `topics` and `subjects` for the NO ACTION keys.

## 6. Tests executed and results

| Command | Result |
|---|---|
| `npm run verify` | exit 0. `tsc --noEmit` clean; `eslint .` clean; "Boundary check passed"; unit 24 files / 165 tests passed; integration 15 files / 192 tests passed |
| `npx vitest run --project unit tests/unit/notes.test.ts` | 14 tests passed |
| `npx vitest run --project integration tests/integration/notes.test.ts` | 23 tests passed against PostgreSQL 18.6 |
| `npx next build` | exit 0, compiled successfully, 48 of 48 static pages generated, 75 route rows of which five are new in M11 (`/api/app/notes`, `/api/app/notes/[noteId]`, `/api/app/notes/[noteId]/render`, `/notes` and `/notes/[noteId]`) |
| `npm run test:coverage` | exit 0, 39 files / 357 tests; `src/modules/notes` at 91.97% statements, 89.93% branches, 100% functions and 93.75% lines against the 80 / 70 / 70 / 80 floor; the seven earlier floors pass; the overall total is 47.46 / 37.71 / 45.67 / 48.43 against M10's 49.03 / 38.22 / 46.88 / 49.99, which limitation 2 explains |
| Browser checks | every check in the evidence record E06 passed: the grouped list, autosave and the preview after a save, the Edit/Preview tab pair below 1024 px, keep mine and keep both against a second writer, offline with Retry, the draft restore, the leave guard, the delete confirm and the "Note deleted" announcement, the two filters, and a 65-second timer run whose Save wrote both the topic status and the note |

Full commands, raw output and the measurement tables are in [M11-EVIDENCE.md](M11-EVIDENCE.md).

## 7. Technical findings and defects fixed

1. **A dead loop variable failed lint.** The character counter destructured the element of a surrogate-pair loop it never used, and `eslint .` names it. The loop now reads `charCodeAt` and binds nothing, so the counter still counts characters rather than UTF-16 units and the lint gate is clean.
2. **The sanitize allowlist carried a tag no input can produce.** `del` was listed from the formatting help, but the pipeline runs `remark-parse` without GFM, so nothing ever emits `del`. The entry left the allowlist; the unit case that renders every construct the help lists proves the rest is unaffected.
3. **A refused URL scheme was reported as clean.** `blocked` was derived from the sanitized tree only, and `rehype-sanitize` drops a `javascript:` link without a trace, so a note with hostile links looked safe. `schemeOf` and `schemeAllowed` now inspect the markdown links and images before sanitizing and set `blocked`; the unit case `reports a link whose scheme is refused instead of dropping it silently` pins it.
4. **The preview never caught up with the autosave.** The preview effect depended on the edited body, so typing re-triggered it, and the first version replaced the server-rendered HTML with the saved body at the wrong moment. The effect now depends on `[allowImages, note.id, saved.body]` and waits 300 ms, so NOTE-05 renders stored text after a save; the browser pass reads the typed sentence in the preview once the status says `Saved`.
5. **The draft was deleted before it could be restored.** The draft-write effect is declared before the restore effect and removed the key on its first pass, where `dirty` is false, so a reload lost the unsaved text with no notice. A `draftFirstPass` ref makes that first pass a no-op; the browser pass reloads with unsaved text and reads the restore notice and the text.
6. **The list announced nothing after a delete.** A-10 had no live region for the editor's return, although A-10's specification asks for the deletion to be announced. The list reads `?deleted=1`, announces "Note deleted" once through a polite live region, and a ref keeps the announcement from repeating on a second render; the browser pass reads it after the delete.
7. **The delete confirm did not name the note.** The dialog used a generic title where the interaction specification asks for the note's name. It is now `Delete note "<title>"?`, and the browser pass reads the title inside the dialog.
8. **The offline state had no text.** The status computed only `Saving`, `Saved` and `Not saved`, so an offline edit with a failed save looked like a failure. The status adds the `offline` branch, "Offline. Changes are kept on this device.", and the browser pass reads it with the browser offline.

Four of the eight are client defects, and two of those (4 and 5) could only be found in a browser: the unit and integration tiers never render the editor, so the preview effect and the effect order were invisible to them. The integration stale-version case proves the API side of the conflict, and the browser pass proves the dialog and two of its three choices.

## 8. Known limitations

1. The Definition of Done row stays partial for three named reasons: the by-layer coverage floors (domain 90%, application 80%, overall 80%) are still neither enforced nor met, which is OD-M31 and unchanged since M01; axe cannot run in this tree because no browser-automation dependency is installed, and no screen reader was driven; and the `m11-done` tag is the owner's step.
2. The overall coverage total fell from 49.03% to 47.46% statements. The notes module clears its own floor at 91.97%, but `note-editor.tsx`, `note-list.tsx` and the two pages add uncovered statements, and this tree has no DOM test environment for client components. Closing the gap is a testing-infrastructure change (a jsdom project plus React Testing Library) that no milestone has introduced, so M11 records the number instead of hiding it.
3. The preview follows the save, not the keystroke. NOTE-05 renders stored markdown, and a browser-side renderer would be a second sanitizer, which ADR-007 forbids. A user who types and looks at the preview within the 5-second autosave delay sees the previous text until the save lands.
4. The draft is a single `localStorage` entry per note. It survives a reload and a crash on the same device, and it is not shared between devices or tabs; a second tab's draft overwrites the first tab's draft for the same note.
5. The blocked notice is an appended paragraph inside the html, not a wire field, so `RenderedNote` stays `{ html }` per API-SCHEMAS section 12. A client cannot tell the notice from note content without the `class="note-blocked"` attribute.
6. Markdown is CommonMark only. `remark-parse` without GFM means no tables, task lists or strikethrough, and the formatting help lists exactly what renders.
7. Images render only when `allowImages=true`, which the render route defaults to false and the editor's "Allow images" checkbox opts into; the server-rendered preview on `/notes/[noteId]` always renders without images, so the first paint never loads a remote image.
8. The browser pass proved layout by DOM measurement (`scrollWidth` against `clientWidth`, computed visibility, focus) and recorded screenshots, because the model driving the pass could not view images. The screenshots are in `.artifacts/`.
9. Nothing is committed, staged or tagged by me. The owner decides what happens to the working tree.

## 9. Remaining tasks

- Owner: review this report and [M11-EVIDENCE.md](M11-EVIDENCE.md), commit the working tree, approve or correct the record, and create the `m11-done` tag.
- The Definition of Done row stays unchecked in [MILESTONES.md](../07-roadmap/MILESTONES.md) until the by-layer floors have a command and axe can run (OD-M31).
- Owner decision: whether the coverage total needs a client-component test project (limitation 2); the notes module itself is above its floor.
- No follow-up code is deferred: the M11 card's deliverable rows are complete, and the open rows are evidence gaps and the tag rather than work items.

## 10. Documents updated

| Document | Change |
|---|---|
| [MILESTONES.md](../07-roadmap/MILESTONES.md) M11 | four rows checked, the Definition of Done row left unchecked, and an "As built" note recording what shipped and which row stays open |
| [IMPLEMENTATION-READINESS.md](../IMPLEMENTATION-READINESS.md) sections 6 and 7 | the M11 execution paragraph and the authorization sentence naming M11 and the next step |
| [DOCUMENTATION-INDEX.md](../DOCUMENTATION-INDEX.md) | the two M11 build records and the inventory count (105 documents, 25 build records) |
| [README.md](../README.md), [docs/README.md](../README.md) | build state, the navigation line, the reading order and the build records |
| [CHANGELOG.md](../CHANGELOG.md) | the 2026-11-29 M11 entry, with the eight defects under "Fixed" |
| [OPEN-DECISIONS.md](../OPEN-DECISIONS.md) section G | the 2026-11-29 M11 execution row |

DATA-DICTIONARY and API-ENDPOINTS are unchanged: M11 implements `notes`, NOTE-01 to NOTE-06 and A-10 and A-11 as those documents already write them.

## 11. Definition of Done level

The milestone-level check is in [M11-EVIDENCE.md](M11-EVIDENCE.md) E08. FR-100 to FR-104 and the note half of FR-049 are delivered with no stub or placeholder, typecheck, lint and the boundary check pass, 165 unit and 192 integration tests pass, the production build succeeds with the five new route entries, the notes module clears the floor M11 added at 91.97 / 89.93 / 100 / 93.75, both registries carry `notes` and both pinned lists are updated, the ownership contract holds, idempotency and `If-Match` are verified, and the four-width browser pass shows no horizontal scroll with every state (saving, saved, not saved, offline, conflict, empty) present. Three rows are not fully checked: the coverage row, because the by-layer floors are still unmet and the overall total fell, the axe and screen-reader half of the accessibility row, and the `m11-done` tag.

## 12. Recommended next milestone

M12 Statistics. It depends on M08 and M09, both delivered, and the roadmap places it next in the default sequential order. It adds the analytics read models behind A-14 with no new table, so it is the first milestone since M08 that changes no schema, and its timezone and DST requirements are the ones ADR-006 already fixes. M05 through M11 stay open on their Definition of Done rows until the coverage, screen-reader and axe gaps are closed and the owner has tagged each one.
