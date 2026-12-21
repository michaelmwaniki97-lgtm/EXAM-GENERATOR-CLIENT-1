# Client1 system audit and stabilization — 24 October 2026

## Scope and evidence

This is a targeted launch-risk audit of the existing working tree. The tree already contained extensive tracked and untracked work; it was preserved. Installed Next.js 16.3.0 agent guidance and relevant server-action/build documentation were read before edits. No paid AI call, real payment, deployment, or write to the local application database was made. PostgreSQL test writes were confined to the disposable `_test` database.

Status below distinguishes a connected path from an authenticated browser acceptance. Existing automated tests and the 22 October browser record are cited separately; they do not prove live provider quality or production readiness.

## A. Feature coverage matrix

| Workflow | UI entry → server/data connection | Evidence in this audit | Gap/status |
| --- | --- | --- | --- |
| Teacher signup, login, logout, password reset, profile | `/signup`, `/login`, `/forgot-password`, `/reset-password`, `/teacher/profile` → auth actions/Better Auth and teacher identity | Auth/validation tests ran; prior disposable browser signup/login passed | Connected; password-reset email and profile changes not browser accepted here |
| Teacher dashboard/navigation | `/teacher/dashboard` and teacher layout → role and profile reads | Route/role inspection; automated suite | Connected; full navigation browser sweep outstanding |
| Create Exam wizard, source modes and blueprint | `/teacher/exams/new` → curriculum/textbook/scan actions → generation | Blueprint/source/security tests ran; prior 20-mark mocked browser exam passed | Connected; live provider academic quality untested |
| Grades, subjects, curriculum, topics, assessment profiles | Wizard and admin curriculum routes → curriculum repositories | Curriculum/assessment tests ran | Connected; complete catalogue accuracy needs human review |
| READY textbooks and teaching notes | Wizard textbook selector and `/teacher/notes` → publication/access and note repositories | Textbook and PostgreSQL tests ran | Textbooks connected; notes unavailable where `teacher_note_documents` is not installed |
| Scan collections, uploads, ordering, rotation, OCR, reviewed text/crops, archive/restore | `/teacher/scan-to-exam` → scan actions/API → PostgreSQL private storage/evidence | Scan tests and focused archive integration passed; prior two-page mocked browser upload/review passed | Connected; new discard/archive UI needs current browser acceptance |
| Section and question source assignments | Wizard review → assignment validation/source resolver | Source tests and prior mocked browser save/reopen passed | Connected; real photographed diagram path untested |
| Saved Exam Plans list, resume, update, discard | `/teacher/exams` and `/teacher/exams/new?draft=` → draft actions → teacher-owned draft table | User reports save/resume browser success; focused discard/ownership integration passed | Discard connected; new button/browser refresh verification outstanding |
| Generation, checkpoints, retries, persistence | Wizard → generation action → reservation/checkpoint/exam tables | Mocked generation and checkpoint PostgreSQL tests passed | Local app DB lacks checkpoint migration; real provider run untested |
| Editing and question regeneration | `/teacher/exams/[id]/edit` → editor actions/revision validation | Editor/security tests and prior mocked browser edit/reopen passed | Connected; broad browser coverage outstanding |
| Question Bank approval, locking, reuse, provenance | `/teacher/question-bank` and exam editor → question bank actions/tables | Unit and PostgreSQL tests passed | Connected; teacher browser review outstanding |
| Marking recovery and paper-only editing | Exam detail retry button and editor → marking retry/paper-only actions | Automated exam-first tests passed | Browser failure/retry acceptance outstanding |
| SBA tasks, learners, evidence, scoring, reports | `/teacher/sba` → SBA actions/PostgreSQL/PDF routes | SBA unit/PostgreSQL/PDF tests passed | Conditionally available on PostgreSQL; browser acceptance outstanding |
| School branding | `/teacher/branding` → branding action/API/storage | PDF branding regressions passed | Connected; upload browser acceptance outstanding |
| Candidate/marking PDFs | Exam detail/marking pages → authenticated PDF API | PDF regressions passed; prior mocked browser downloaded both with test entitlement | Connected; real payment entitlement untested |
| Transactions/payment/entitlements | `/teacher/transactions` and payment panel → M-Pesa actions/callback/payment repositories | Payment/security mock tests ran | M-Pesa is unavailable without configuration; real provider acceptance prohibited/pending |
| Admin dashboard, teachers, grades, subjects | `/admin`, `/admin/teachers`, `/admin/grades`, `/admin/subjects` → admin actions/repositories | Role/validation tests ran; routes inspected | Connected; admin browser sweep outstanding |
| Admin curriculum and textbook ingestion/publication | `/admin/curriculum`, `/admin/textbooks` → admin actions/private storage/publication repository | Textbook PostgreSQL tests passed | Connected; READY→published browser check outstanding |
| Admin settings/pricing and exam provenance | `/admin/settings`, `/admin/exams/[id]/provenance` → settings/payment and provenance reads | Routes/actions inspected; payment and provenance automated tests ran | Connected; admin browser acceptance outstanding |

## B. Confirmed defects and resolutions

| Severity | Reproduction/root cause | Resolution |
| --- | --- | --- |
| High | Archiving a scan used by an unfinished plan returned a remote error with no usable path to the blocking plan. The draft retained an active scan dependency. | Added teacher-owned Discard saved plan action, retained exam/payment/evidence rows, and placed the archive error beside its button with a link to the blocking plan. PostgreSQL test covers cross-teacher denial, preservation, slot release, and restore cap. |
| Critical operational | Local app database raises `relation public.ai_generation_checkpoints does not exist`; the migration exists as `20261022110000_add_resumable_generation_checkpoints.sql` but the local application database has not recorded the 22 October migration. Disposable test database has the table and checkpoint integration passes. | No duplicate migration was created and no data-bearing database was altered. Back up the target database, review pending migrations, apply through the established migration runner in a controlled maintenance step, then repeat generation. |
| High operational | Optional teaching notes load error in prior browser run; `teacher_note_documents` is defined in separate self-hosted notes SQL and absent from the disposable migration baseline used for that run. | Deployment/migration path needs reconciliation and browser retest; no speculative schema change made. |

## C. Changes made in this stabilization pass

- `lib/scan-to-exam/repository.ts`: typed archive blocker with plan identity/count; teacher-owned discard deletes only the unfinished plan row.
- `app/actions/scan-to-exam.ts`: returns blocker metadata to the scan UI.
- `app/actions/section-source-drafts.ts`: authenticated discard action and route revalidation.
- `components/exam-wizard/exam-wizard.tsx`: visible discard control for a saved plan, including stale plans.
- The discard handler uses Next's `useRouter` for its in-app navigation; this removed a new lint warning.
- `components/scan-to-exam/scan-to-exam-workspace.tsx`: archive error beside the Archive button and link to the blocking plan.
- `lib/scan-to-exam/archive.integration.test.ts`: ownership, preservation, dependency release and cap regression.

These files were already part of a substantially dirty working tree. This audit did not revert or rewrite unrelated work.

## D. Test results

- `npm run typecheck`: PASS, exit 0 after the final route revalidation change and build.
- `npm run test:nonintegration`: PASS, exit 0. The runner executes several separate Node test groups; a single total count was not captured.
- `npm run test:postgres-integration`: PASS on `exam_generator_test`: 38 test files, 36 passed, 2 skipped, 0 failed, 0 blocked.
- Focused `lib/scan-to-exam/archive.integration.test.ts` after the preservation assertion: 1 passed, 0 failed.
- `git diff --check`: PASS (line-ending warnings only).
- Focused lint on the six archive/discard files: FAIL. The run reported existing hook state-in-effect, explicit-`any`, and image-element diagnostics in the scan/wizard modules. Both newly added server-action files have zero lint diagnostics. A warning on the new discard navigation was fixed with `useRouter`; the remaining lint backlog was not rewritten in this stabilization pass.
- Default `npm run build`: FAIL due Turbopack/PostCSS worker startup (`creating new process`, worker exited before connecting) in the Windows sandbox.
- `npx next build --webpack`: FAIL in the sandbox with `EPERM` creating a generated `.next/static/chunks/next/dist/client` directory; the separate `.next-acceptance` directory gave the same result.
- `CLIENT1_ACCEPTANCE_MODE=1 npx next build --webpack` with elevated local filesystem access: PASS, exit 0. It compiled, completed TypeScript and 29 static pages, collected traces and emitted the complete teacher/admin/API route table. This was before the final router-only lint fix, which passed a subsequent TypeScript check. The default Turbopack build still needs an unrestricted environment/CI check.
- New authenticated browser discard/archive run: NOT TESTED in this audit. The separate 22 October mocked teacher browser run is documented in `CLIENT1_BATCH_F_BROWSER_ACCEPTANCE_2026-10-22.md`.

## E. Launch blockers

**Critical:** database schema drift for checkpoints in the local app DB; default Turbopack build failure still needs CI/unrestricted verification despite the successful Webpack production build; live provider academic/marking quality and latency unverified; payment callback and entitlement acceptance with real M-Pesa still pending; production storage persistence, restore rehearsal and backups unverified.

**High:** teaching-notes schema gap; current browser check of discard/archive, marking failure recovery, admin textbook publication, visual crop to PDF, and full admin/teacher navigation; privacy/accessibility/legal launch audit not completed.

Commercial production remains **NO-GO**. A supervised pilot also remains **NO-GO pending** human review of generated content and marking against licensed source pages and real photographed diagram evidence. Deterministic mocks prove mechanics, not academic quality.

## F. Manual verification and next handoff

1. On a disposable database with the fail-closed mock provider, sign in as a teacher, save a scan-backed plan, click Archive, follow the linked blocker, discard the plan, return and archive, then restore. Refresh each page and verify persistence. Repeat with a second teacher to ensure no cross-account access.
2. After a backup and controlled migration of the intended application database, verify `ai_generation_checkpoints` exists, resume an interrupted mocked generation, and confirm accepted batches are not regenerated.
3. Sign in as admin: upload a licensed textbook, reach READY, verify it is unavailable to teachers before publication, publish it, then check eligible/ineligible grade, subject and teacher views.
4. Use a licensed photographed page with an approved diagram crop; follow the mocked teacher generation path through candidate and marking PDFs. Inspect diagram position and citations.
5. Simulate marking generation failure in the teacher browser; verify candidate paper remains saved/editable/exportable under test entitlement, then retry marking only.
6. Exercise password reset email, full teacher/admin navigation, SBA browser workflow, notes once schema is installed, mobile widths, and a real payment sandbox only when explicitly authorized and configured.

Do not infer a working live AI or real-payment workflow from the mock tests above.
