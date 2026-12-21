# Production milestones 1–3 — working checklist

Updated 2026-10-11. This checklist tracks verified acceptance, not the presence of code. Existing changes in the working tree are preserved. No exam-generation or vision provider call, deployment, database reset, or reference download was made. An earlier browser topic-load path may have called the configured NVIDIA embedding provider; local logs did not establish whether it did.

## Repository audit

The existing path is teacher wizard (`components/exam-wizard`) → canonical blueprint (`lib/blueprint`) → generation and validation (`lib/ai`, `lib/assessment`) → persisted exam and marking content (`app/actions/exams.ts`, `lib/exam-read`) → editor/regeneration (`components/exam-editor`, `lib/exam-editor`) → document projection and PDF route (`lib/exam-document`, `app/api/exams/[id]/pdf`). Scan evidence, teacher ownership, and source versioning already exist. `docs/HANDOFF_2026-10-09.md` records the prior implementation state and known local test constraints.

## Milestone 1 — generation through PDF

| Slice | Status | Evidence / remaining work |
| --- | --- | --- |
| Workflow audit | Complete offline | Traced modules and completed signed-in Grade 8 Mathematics journey through review; stopped before paid generation. |
| Exam / marking consistency | Improved, focused tests pass | PDF projection now rejects misnumbered, reordered or wrong-section blueprint questions and unsynchronized marking entries. Editor and persisted revision paths still need complete end-to-end acceptance. |
| Candidate answer space | Implemented and visually checked | Uses local KCSE, KJSEA-style school, KPSEA trial and Grade 8 SBA papers; see `PDF_ANSWER_SPACE_REFERENCE_AUDIT_2026-10-11.md`. Explicit answer-booklet/OMR response media suppress in-paper spaces. |
| PDF structure | Focused tests pass | A4 exam and marking PDFs render; graph/question grouping, long essays and no candidate spaces in marking PDF were inspected. Generated page-number text was extracted from every page. |
| Offline fixture matrix | Passed with persistence limit | Six local-curriculum → deterministic blueprint → mock questions/marking → production persistence mapping with an in-memory RPC double → editor → both PDF cases pass. They do not invoke a live database adapter. Final 12-case matrix passed. |
| Authenticated browser journey | Passed through review | Local teacher login and Grade 8 Mathematics wizard reached five-slot review. Grade 10 local textbook lacks active curriculum mapping. Paid Generate was not clicked. |
| Live provider acceptance | Pending authorization | No Anthropic generation or paid vision call was made. An earlier development topic load may have called NVIDIA embeddings; the logs are inconclusive. Mock/offline results are not live-provider acceptance. |

**Milestone 1 offline exit criterion: passed with documented limits.** PDF answer-space work is complete for the verified patterns listed in the audit; the six deterministic offline fixtures, signed-in journey and broad regression checks passed. The six fixtures exercise the production RPC argument mapping with an in-memory double, while the database adapter has separate integration tests. Live provider quality/cost and a rerun of the corrected Grade 10 browser path remain production acceptance gaps under the no-paid-calls constraint.

## Milestone 2 — Kenyan assessment rules

The three completed audits were reconciled and an increment is implemented. KJSEA language Paper 1 MCQ families/OMR metadata are corrected but their official generation is blocked pending item/passage evidence. Versioned KPSEA/KJSEA source-grade boundaries, server taught-scope checks, source-grade blueprint provenance, and a KJSEA wizard recheck path are in place. A server preflight blocks earlier-grade selections while grounding is limited to a single target-grade textbook. Candidate-choice arithmetic now distinguishes printed and attainable marks in focused tests. See `ASSESSMENT_IMPLEMENTATION_PROGRESS_2026-10-11.md`.

**Milestone 2 exit criterion: not passed.** Cross-grade textbook grounding, complete KCSE choice-aware generation/PDFs, KPSEA response output and unresolved task/format evidence remain. Unsupported national modes stay closed rather than acquiring invented rules.

## Milestone 3 — AI Scan-to-Exam

Not started because Milestone 2 has not passed its exit criteria. Existing scan upload, review, immutable evidence revision and manual transcription paths remain in place. No paid vision extraction was invoked.

**Milestone 3 exit criterion: not passed.**

Final offline regression on 11 October: 745 passed, zero failed, one local RLS case skipped; 12 matrix tests and 16 PDF tests also passed. Next type generation and TypeScript passed. Details and limits are in `PRODUCTION_REGRESSION_SUMMARY_2026-10-11.md`.

## Slice log

1. Audited existing PDF document projection and local paper collection; recorded reference-specific answer formats.
2. Added profile-aware candidate-space planning and PDF rendering; kept marking PDF free of answer surfaces.
3. Added focused model/layout regression cases, rendered and visually compared representative PDFs, and recorded current acceptance gaps.

See `PRODUCTION_COVERAGE_MATRIX_2026-10-11.csv`, `PRODUCTION_REGRESSION_SUMMARY_2026-10-11.md`, `PRODUCTION_BLOCKERS_2026-10-11.md`, and `HANDOFF_2026-10-11.md`.

## 13 October checkpoint

The supported **Milestone 2 offline exit passed**. Multi-grade source-grade textbook grounding, synthetic candidate choice through both PDFs, verified KJSEA MCQ guards, KPSEA school MCQ practice and a separate school response sheet, and a no-paid-embedding ordinary-browse policy passed the full offline gate. Unsupported official formats remain disabled. The signed-in cumulative route cannot complete against the current local library because the checked Grade 7–9 subjects have no ready authorized textbooks. See `ASSESSMENT_IMPLEMENTATION_PROGRESS_2026-10-11.md` for source scope.

Milestone 3 automatic scan transcription is implemented as a teacher-authorized, default-disabled provider path with private-image integrity checks, bounded attempts, immutable page versions, teacher correction and confirmed evidence gating. Mock-provider tests pass; no paid call or deployment was made. The migration and live browser/database acceptance have not been performed. See the 13 October handoff section and regression summary for exact boundaries.

## Later 13 October live development checkpoint

With the user's subsequent paid-generation authorization, a local teacher completed the authenticated mock-vision scan review and a live generation saved a Grade 11 Core Mathematics quiz plus marking scheme in the loopback development database. The two scan migrations were applied locally; a rollback-only RPC test passed the valid reviewed manifest and rejected four forged variants. A narrow-scan grounding failure, marking transport interruption, and scan persistence trigger failure were reproduced and fixed or kept blocking according to `GENERATION_VALIDATION_AUDIT_2026-10-13.md`.

The saved candidate and marking PDFs were rendered from that record. Visual inspection found one end-of-paper calculation without usable working space and missing mathematical minus glyphs; both renderer defects were fixed and covered by focused tests. The application's entitlement-gated download was not exercised. Final gate: 775 passed, one local RLS skip, zero failed; 15/15 offline matrix and 18/18 PDF tests; `npm.cmd run typecheck` passed. This establishes the supported local development Scan-to-Exam path through saved document rendering. Production migration deployment, entitled download, authorized cumulative books, and production privacy/quality/cost acceptance remain open. Unsupported official formats remain disabled.
