# Lumora Documentation

Lumora is a web application where learners plan study time, study with a timer, record sessions and compare actual effort with the plan. The planning prompts call it "Study Tracker"; the documents use Lumora.

> Status: M13 (dashboard and onboarding) was executed on 2026-11-30 under the M13 build instruction ([OPEN-DECISIONS.md](OPEN-DECISIONS.md) section G); evidence, the completion record, the findings and the unchecked row are in [08-build/M13-EVIDENCE.md](08-build/M13-EVIDENCE.md) and [08-build/M13-COMPLETION-REPORT.md](08-build/M13-COMPLETION-REPORT.md). M13 is not closed: its Definition of Done row stays unchecked because the by-layer coverage floors are neither enforced nor met beyond the module floors earlier milestones added, the milestone's own overall coverage figures are below M12's because its client code has no DOM test runner, axe cannot run and the build carries no milestone tag. M12 (statistics) was executed on 2026-11-29 under the M12 build instruction, and the delivery record is in the same section.

## Reading order

1. [PROJECT-BRIEF.md](PROJECT-BRIEF.md) and [01-product-discovery/PRODUCT-VISION.md](01-product-discovery/PRODUCT-VISION.md): what and why.
2. [02-requirements/PRD.md](02-requirements/PRD.md): scope, phases, unresolved decisions U-1..U-9.
3. [03-architecture/SDD.md](03-architecture/SDD.md) and [03-architecture/MODULE-BOUNDARIES.md](03-architecture/MODULE-BOUNDARIES.md): how it is built.
4. [04-database/DATA-DICTIONARY.md](04-database/DATA-DICTIONARY.md): tables.
5. [06-api-integrations/API-ENDPOINTS.md](06-api-integrations/API-ENDPOINTS.md) and [05-ui-ux/PAGE-SPECIFICATIONS.md](05-ui-ux/PAGE-SPECIFICATIONS.md): contracts and screens.
6. [07-roadmap/MILESTONES.md](07-roadmap/MILESTONES.md): build order.
7. Phase 8: [FINAL-ARCHITECTURE-REVIEW.md](FINAL-ARCHITECTURE-REVIEW.md), [OPEN-DECISIONS.md](OPEN-DECISIONS.md), [TRACEABILITY-MATRIX.md](TRACEABILITY-MATRIX.md).
8. Build records: [08-build/M13-COMPLETION-REPORT.md](08-build/M13-COMPLETION-REPORT.md) with [08-build/M13-EVIDENCE.md](08-build/M13-EVIDENCE.md) for the current milestone, then the M12 to M06 records in descending order, each with its evidence file. The full list is in [DOCUMENTATION-INDEX.md](DOCUMENTATION-INDEX.md).

Full list: [DOCUMENTATION-INDEX.md](DOCUMENTATION-INDEX.md). Change history: [CHANGELOG.md](CHANGELOG.md).

## Key numbers

109 Markdown documents: 73 baseline planning documents, 7 Phase 8 governance documents and 29 build records. The baseline defines 164 functional requirements (98 MVP), 62 non-functional requirements, 32 business rules, 28 edge cases, 595 functional acceptance criteria, 19 modules, 41 tables, 125 internal and 39 public API operations, 16 MVP milestones, 7 Phase 2 milestones and 3 Phase 3 milestones.

## Conventions

- IDs: FR, NFR, BR, EC, AC-FR-xxx-n, planned TC-FR-xxx-n, endpoint prefixes such as AUTH-01, pages PU, SY, A, B, C.
- Numeric values not fixed by Phase 1 are proposals until approved.
- Except for the M00 charter, the M01 authorization, the M01 close-out record, the M02 execution record, the M02 approval, the M03 execution record, the M03 approval, the M04 execution record, the M05 execution record, the M05 approval and the M10 approval, no document has repository evidence of owner approval. Approval requires an owner, date, baseline version and decision record.
