# Regression summary — 2026-10-11

## Passed

- `node --conditions=react-server --import tsx --test lib/exam-document/answer-space.test.ts lib/exam-document/model.test.ts`: 63/63. Covers reference-informed ruled, working, grid, essay and no-space plans; blueprint question/marking integrity; document access and size guards.
- Bundled `lib/exam-document/pdf.test.tsx` via `esbuild`, then `node --test .next/test/pdf-milestone.test.mjs`: 16/16. Covers candidate/marking PDFs, flowing long text, grouped visuals, graph space and extended answer pagination.
- `npx.cmd tsc --noEmit --incremental false`: passed.
- Visual inspection of rendered first/continuation pages of four candidate layouts and the marking scheme: `tmp/pdfs/reference-informed-kcse-math.pdf`, `reference-informed-kcse-grid.pdf`, `reference-informed-kcse-essay.pdf`, `reference-informed-grade8-student.pdf`, `reference-informed-grade8-marking.pdf`. No clipped answer spaces or empty trailing essay page observed.

## Not passed or not run

- `npm.cmd run typecheck` remains blocked before TypeScript checking by the known Windows Next/SWC canonicalization permission failure. The direct TypeScript command above passes.
- Earlier `npm.cmd run test:nonintegration` attempt did not pass. Two stale source-order assertions in `lib/ai/abuse-controls.test.ts` were updated and their focused run passed. Other failures involve unavailable local PostgreSQL/self-hosted fixtures, hardlink `EPERM`, and suite/migration count expectations; these need separate investigation before declaring broad regression success.
- Full supported wizard → mock generation → validation → persistence → editor → marking → PDF fixture matrix was not completed for Grade 6, Grade 9 English/Maths, Grade 10, Grade 11, and Form 4.
- No authenticated browser journey or real paid-provider quality/cost test was run.

The focused pass proves the corrected PDF layouts and projection checks under offline fixtures. It does not establish Milestone 1 or production acceptance.

## Later Milestone 1 closeout

- `npm.cmd run typecheck` passed outside the restricted Windows sandbox (Next typegen and TypeScript); direct `npx.cmd tsc --noEmit --incremental false` passed again.
- `npm.cmd run test:nonintegration` passed outside the sandbox: 732 passed, zero failed, one local RLS case skipped because an explicit admin URL was not supplied to that test. Twelve offline cross-grade/component mock-to-PDF tests and 16 bundled PDF tests then passed.
- The same command inside the restricted sandbox had one `EPERM` hard-link failure in filesystem storage; this is an environment restriction, not a source assertion failure. The host run resolved it.
- A signed-in local teacher completed the Grade 8 Mathematics wizard to review with a five-slot blueprint. `Generate exam` was not clicked. Grade 10 Core Mathematics initially stalled because a stored textbook outline had no curriculum mappings; the action now falls back to the active KICD hierarchy when that condition occurs. This fallback was typechecked, but the revised Grade 10 browser path has not been rerun.
- The six offline fixtures now call the production persistence argument mapper with an in-memory RPC double, serialize the saved exam/marking pair and reload it in the editor. They do not invoke the PostgreSQL adapter or a paid provider. Existing database adapter integration tests cover persistence separately, but were not rerun against a disposable database in this slice.

## Milestone 2 increment checks

- `npm.cmd run typecheck` passed (Next typegen plus TypeScript).
- `npm.cmd run test:nonintegration` passed on the host after the Milestone 2 increment: 743 passed, zero failed, one local RLS case skipped. The separate 12-case offline PDF matrix and 16-case PDF renderer suite passed.
- Focused coverage-policy, MCQ profile, curriculum restriction and candidate-choice tests passed. The signed-in cumulative KJSEA path was not rerun; it remains an acceptance gap.
- After the broad gate, a taught-scope reset bug on returning to cumulative curriculum was corrected. Its 17 focused wizard tests and direct TypeScript check passed; the entire broad suite was not repeated after this small fix.
- The six fixture persistence seam was added after that gate; all 12 matrix tests and direct TypeScript passed. A subsequent full broad run was not repeated.

## Final gate after the source-grade preflight

- `npm.cmd run test:nonintegration` passed on the host: 745 passed, zero failed, one local RLS case skipped. The same runner then passed all 12 offline generation-to-PDF matrix cases and all 16 PDF renderer cases. Output is retained in `tmp/nonintegration-final-2026-10-11.log`.
- `npm.cmd run typecheck` passed: Next route type generation and `tsc --noEmit --incremental false`. A direct `npx.cmd tsc --noEmit --incremental false` also passed after the source-grade change.
- The first broad run after the persistence refactor exposed one stale `lib/security/core.test.ts` source assertion, which expected the RPC call to remain directly in `abuse-controls.ts`. The assertion now checks the production mapper call and the RPC call inside `persistence-core.ts`; its focused test and the final broad rerun passed.
- `lib/assessment/coverage-policy.test.ts`, `lib/assessment/profiles.test.ts`, and `lib/exam-document/answer-space.test.ts` passed together (17 cases). `git diff --check` reported no whitespace errors; Git emitted only Windows line-ending warnings.
- The signed-in cumulative KJSEA browser path, multi-grade textbook evidence, live provider quality/cost, and a disposable-database persistence run remain untested. No paid generation or vision call was made. Earlier development topic loading may have invoked configured NVIDIA embeddings; logs were inconclusive.
- After the broad run, a source-order assertion was added to verify that the source-grade guard precedes `claimFullGeneration`; the focused security and coverage-policy rerun passed 10/10. This assertion-only change did not require another broad run.

## 13 October Milestone 2 and Milestone 3 offline gate

- Supported Milestone 2 host run (`tmp/nonintegration-m2-2026-10-13-final.log`): 757 passed, zero failed, one local RLS skip; 15/15 offline generation/PDF fixtures and 16/16 PDF tests. `npm.cmd run typecheck` passed outside the sandbox.
- Milestone 3 focused mock-provider, review-policy, scan validation and grounding tests: 16/16. The first full host run after Scan-to-Exam changes passed 769/770 with one local RLS skip, plus 15/15 matrix and 16/16 PDF. Next type generation and TypeScript passed. A subsequent small scan replacement fix resets attempts and metadata for a new image; final rerun results are recorded below.
- No paid provider calls, production data writes, deployment, or local migration application occurred. The new SQL migration, authenticated mock-vision browser route, and disposable-database scan persistence check remain unexecuted.

### Final rerun after scan replacement fix

- `npm.cmd run test:nonintegration` passed on the host: 769/770 main tests passed, zero failed, one local RLS skip; all 15 offline generation/PDF fixtures and all 16 PDF tests passed.
- `npm.cmd run typecheck` passed: Next route type generation followed by `tsc --noEmit --incremental false`.
- The scan migration and authenticated browser path were not run; no paid provider was configured or invoked.

## 13 October live development and final validation gate

- Following explicit user authorization, four live Anthropic development generation requests used 121,191 input and 30,082 output tokens. The first failed true scan grounding, the second failed after provider transport errors left unusable marking entries, the third passed content validation but hit the scan persistence trigger, and the fourth saved a 20-mark six-question exam and marking scheme in the loopback database. No further paid retry was made after the save. `docs/GENERATION_VALIDATION_AUDIT_2026-10-13.md` records the rule-level classification.
- An authenticated local teacher completed mock-vision scan upload, correction, consent, reviewed revision and exam generation. `20261013100000_allow_machine_scan_extraction.sql` and `20261013110000_fix_scan_grounding_persistence.sql` were applied to the local development database only. `node --env-file=.env.local --conditions=react-server --import tsx --test lib/scan-to-exam/grounding-persistence.integration.test.ts` passed 1/1 against the reviewed local fixture; its transaction rolled back. It rejected forged scope, evidence hash, selection and revision.
- Focused generation/repair tests passed 60/60; focused scan grounding and abuse tests passed 28/28. They cover an isolated grounding refusal, a marking placeholder loop, preservation of valid slots, the provider DNS failure, and the narrowed explicit-refusal diagnostic.
- The saved local exam rendered to two-page candidate and marking PDFs, visually inspected after the terminal working-space and Unicode minus fixes. Candidate question and marking marks were 4, 4, 3, 3, 3, 3, totalling 20. The marking PDF has no candidate answer spaces. Browser PDF download remained locked behind the existing KES 100 entitlement; no payment or entitlement bypass occurred.
- Final `npm.cmd run test:nonintegration`: 775 passed, zero failed, one local RLS skip in the main suite; the runner then passed 15/15 offline generation/PDF matrix cases and 18/18 PDF renderer cases. `npm.cmd run typecheck` passed (Next type generation and `tsc --noEmit --incremental false`).
- No production data, source originals or deployed environment were changed. Production migration deployment, entitled download and broader quality/cost sampling remain open.

## 13 October Milestone 4A assessment coverage gate

- `node --env-file=.env.local scripts/build-assessment-4a-coverage.mjs` read only the loopback development subject catalogue and produced 178 matrix rows: 151 grade-specific local candidate rows, 25 catalogue-only subject names, and PP1/PP2 gap rows. All 51 configured catalogue names are represented. Local metadata does not establish live import or official-source verification.
- The five new KJSEA written practice profiles (906/1, 909, 910, 911/2, 912/1) have fixed official section marks, MCQ counts and duration, with response-media and blueprint tests. An initial Creative Arts fixture repeated its synthetic wording after 40 slots; the fixture was corrected and rerun. Project and access-dependent components remain gated.
- Final `npm.cmd run test:nonintegration`: 777 passed, zero failed, one existing local RLS skip in the main suite; 25/25 deterministic generation/marking/editor/persistence/PDF matrix cases; 18/18 PDF tests. `npm.cmd run typecheck` passed (Next typegen and `tsc --noEmit --incremental false`). `git diff --check` found no whitespace errors, only existing Windows line-ending warnings.
- No paid AI or embedding request, production change, deployment or original-paper modification occurred during this increment. The evidence and unsupported-mode boundaries are in `ASSESSMENT_4A_SOURCE_INVENTORY_2026-10-13.md` and `ASSESSMENT_4A_COMPONENT_MATRIX_2026-10-13.md`.

## 13 October priority assessment-structure and 4B structural gate

- Read-only loopback inventory: 51 catalogue subjects, 198 development subject/grade rows, 151 local candidate files and nine pairs with at least one ready document. `npx tsx scripts/build-assessment-structure-coverage.ts` produced 1,775 component rows and a 51-subject reliability CSV after unimplemented project/performance/observation choices were gated; see `ASSESSMENT_STRUCTURE_PROGRESS_2026-10-13.md` for the exact national-status split and source limits.
- Focused `node --test --experimental-strip-types lib/assessment/component-rules.test.ts`: 15/15 passed, including Grade 9 subjects without KJSEA applicability. The final focused choice/practical heading/MCQ option check passed 4/4. Candidate answer-sheet and marking-only PDF behavior was raster-inspected on 905/2, 911/2 and KPSEA practice examples.
- Final `npm.cmd run test:nonintegration` **outside the Windows sandbox**: 781 passed, zero failed, one existing local RLS skip in the 782-test main suite; 62/62 mock generation-to-PDF matrix; 19/19 PDF tests. `tmp/assessment-final-regression.log` contains the exact runner output and has no pagination overflow warnings. The first sandbox run had one environmental `EPERM` on a disposable textbook-storage hard link; the host rerun passed.
- `npm.cmd run typecheck` passed; `npm.cmd run test:security` passed 18/18; rollback-only `node --env-file=.env.local --import tsx --test --test-name-pattern 'local PostgreSQL RLS' lib/grounding/client1.test.ts` passed 1/1 against loopback development PostgreSQL. No paid provider call, production mutation or deployment occurred in this increment.

- The regenerated 25-name gap CSV now distinguishes three inaccessible published Grade 10–12 design listings, two unverified aliases, one metadata-only subject and 19 other unmapped catalogue names. The matrix/gap audit test passed 3/3 after regeneration; its first two cases were included in the full suite above. Final host `npm.cmd run typecheck` passed after the audit script change.

- Added seven disabled Grades 3/7/8 KNEC SBA project/performance identity rows from the 23 April 2026 circular. Regenerated matrix: 1,775 rows, including 67 national rows and 15 unsupported. The five-case focused audit regression passed; host `npm.cmd run typecheck` passed. The full suite counts above precede this audit-only addition; no generation/PDF code changed.

- The final inventory also includes the 2026 KPSEA Kenyan Sign Language timetable identity as disabled: 1,775 matrix rows, 67 national identities, 15 unsupported. The five-case focused audit test and host typecheck passed after regeneration.
