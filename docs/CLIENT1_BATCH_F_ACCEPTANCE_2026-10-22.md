# Client1 Batch F acceptance — 22 October 2026

**Decision: NO-GO for a supervised teacher pilot and commercial production.** The requested authenticated browser generation-to-PDF journey was not completed. No paid AI call, real payment, production database change, or deployment occurred. Mocked and disposable-database checks do not establish live academic quality.

## Acceptance matrix

| # | Status | Evidence and limit |
| --- | --- | --- |
| 1. Scan teaching context and textbook publication migrations | PASS | Disposable PostgreSQL migration runner applied the scan schema and the new `20261022100000_add_client1_textbook_publication.sql`; integration tests require the publication column rather than adding it in test setup. Older scan context is stored in the existing `future_context` JSONB column. |
| 2. Complete authenticated teacher browser journey | BLOCKED | No upload-to-PDF browser run. The desktop browser controller failed to initialize. BrowserAct CLI was unavailable; an attempted repository-local install could not finish within this run. No isolated browser server with a fail-closed Anthropic mock was launched. |
| 3. Strictly isolated mocked Anthropic provider | BLOCKED | Existing offline generation tests use injected completion mocks, but no fail-closed mock was attached to an authenticated browser server. No real provider request was made. |
| 4. Grade 8 Mathematics versus Grade 10 History | PASS | Focused `teaching-context.test.ts` rejects old unclassified and mismatched History collections; source assignment tests reject unapproved and cross-session evidence. Browser display remains unverified. |
| 5. Old unclassified collection classification/reconfirmation | BLOCKED | Disposable PostgreSQL fixture persists a teaching context on an old collection and later confirms its reviewed revision. The teacher action itself requires a Next request scope and was not exercised in a browser. |
| 6. Admin READY textbook publication/access | BLOCKED | Migration defaults existing documents to unpublished. Disposable PostgreSQL tests show READY alone is invisible and a database publication transition exposes the approved document, with grade, subject and teacher role boundaries. Admin UI action remains browser-unverified. |
| 7. Multi-page question and approved crop | PASS | Mocked question-generation, source-assignment, diagram and PDF tests cover both contracts. No real photographed diagram was tested end-to-end. |
| 8. Assigned text reaches generation without silent truncation | PASS | Found and fixed a silent omission: section/question assigned passages could be skipped by a stage character budget. Each assigned passage is included when it fits; oversized assignments now use page-linked, verified verbatim extraction over bounded pieces, or fail with a specific source problem. See `CLIENT1_LARGE_EXAM_GENERATION_2026-10-22.md` for the lossy preparation and image limits. |
| 9. Marks, types, citations, answers and PDF | BLOCKED | Offline structural, provenance, marking and PDF fixture suites pass. No authenticated downloaded PDFs or qualified academic review of live source pages occurred. No official format is inferred from fixtures. |
| 10. Marking failure and targeted retry in teacher UI | BLOCKED | Offline paper-only and disposable PostgreSQL retry tests pass; actual teacher UI recovery and candidate download were not exercised. |
| 11. Invalid/stale/unauthorized and mobile | BLOCKED | Focused validation, revision and tenant tests pass. Refresh persistence and 360/390/768 px layouts were not rerun in a browser. |
| 12. TypeScript, focused, PostgreSQL, security and PDF regressions | PASS | `npm run typecheck`; focused grounding tests; `npm run test:security` (18/18); `npm run test:nonintegration` including PDF suites; disposable PostgreSQL integration runner. The first sandboxed offline attempt hit Windows `EPERM` on a hard-link test; the same suite passed outside the sandbox. |
| 13. Evidence and report | PASS | This report records commands, limits and blockers. No Batch F screenshot exists because the browser journey was not completed. |
| 14. Separate release recommendations | PASS | Supervised teacher pilot: **NO-GO** until the full mock browser journey passes. Commercial production: **NO-GO** until that journey, qualified academic review, live provider acceptance, payments and production operations pass. |

## Changes made during acceptance

1. Added a publication migration with an unpublished default; no production database was touched.
2. Removed the integration test's ad hoc schema repair and checked the migrated column and publication transition.
3. Made section/question source packing fail closed when assigned pages exceed the provider-stage budget, with a focused multi-page regression.
4. Added a disposable PostgreSQL fixture for storing a teaching context on an older unclassified collection before review.

## Actual remaining blockers

- A strictly isolated, authenticated teacher browser run from photo upload through both PDF downloads, including marking failure/retry, refresh persistence and mobile widths.
- Qualified review of live AI questions, marking answers, citations and a photographed diagram; mocked tests cannot establish academic correctness.
- Admin publication and old-scan classification through the real teacher/admin interfaces.
- Commercial-only gates: real payment acceptance and production persistence, backup, recovery and security configuration.
