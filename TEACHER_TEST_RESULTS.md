# Teacher workflow test results — 1 November 2026

## Environment

Windows / Node 24.14.0 / Next.js 16.4.3. Authenticated browser: Chrome and in-app browser, `http://localhost:3000`, with synthetic teacher accounts. Disposable `pgvector/pgvector:0.8.6-pg17-bookworm` PostgreSQL container `client1-teacher-audit-pg`, bound to `127.0.0.1:15433`, with process-only overrides of `DATABASE_URL`, `LOCAL_DATABASE_ADMIN_URL`, and `POSTGRES_TEST_DATABASE_URL` to `exam_generator_test`. Scan files were isolated under `.local/teacher-audit-scan-storage`. The existing configured 55433 database was stopped; no existing application database was touched. No paid AI or real payment request was sent. The development server and disposable container were stopped after verification; the container remains available to restart.

## Commands and results

| Command/check | Result |
| --- | --- |
| `git status --short`, read `AGENTS.md`, `README.md`, Next.js mutating-data/route-handler guides, project docs/tests | Completed before edits; working tree already had extensive uncommitted files |
| `npm run typecheck` before and after repair | **PASS** both runs |
| `npm run test:nonintegration` in filesystem/network sandbox | **FAIL (environment)**: fake SMTP loopback `EACCES`, temporary textbook hard link `EPERM`; not counted as application assertion failure |
| `npm run test:nonintegration` outside sandbox before rotation edit | **PASS**; all grouped suites completed |
| `npm run test:nonintegration` outside sandbox after final code edit | **PASS**: 978 tests total, 977 passed, 1 skipped, 0 failed. Group counts: 872/873 primary (1 skip), 5/5 large-exam assembly, 73/73 offline generation-to-PDF matrix, 22/22 PDF renderer, 2/2 visual asset PDF, 3/3 competency/SBA PDF. Exact output: `.local/teacher-audit-nonintegration-final.log` |
| `npm run test:postgres-integration` at configured 55433 | **BLOCKED**: sandbox `EACCES`, then host `ECONNREFUSED`; service not running |
| Full PostgreSQL suite using process-only port 15433 override and new disposable container | **PASS**: 40/40 files, 39 passed, 2 skipped, 0 failed, 0 blocked; 41 tests total |
| `lib/scan-to-exam/collection.integration.test.ts` within full suite | **PASS** including new crop save/reopen/MIME/owner regression |
| `lib/scan-to-exam/archive.integration.test.ts` within full suite | **PASS** including cap, plan block, ownership, retention and restore |
| First `npm run build -- --webpack` inside sandbox | **FAIL (environment)**: `EPERM` creating `.next/types/app/auth` |
| Final `npm run build -- --webpack` outside sandbox | **PASS**: TypeScript, 29 static pages, route/tracing output |
| `npm run lint` / targeted ESLint | **FAIL (pre-existing lint debt)**: full scan was interrupted after traversing large `.local` Chrome profiles; targeted scan files reported existing React effect and `no-explicit-any` errors. No lint pass claimed. |
| `git diff --check` | **PASS** for whitespace errors; Git printed CRLF normalization warnings on pre-existing modified files |

Environment and inspection commands: `browser-act --version` failed because that CLI is not installed; Chrome and in-app computer-use automation were available and used. `docker info`/`docker ps -a` found Docker but no running Client1 database. Disposable `docker run` attempts on loopback ports 55433 and 55437 failed because Windows forbade those socket binds; port 15433 succeeded. The full integration command was then launched through `cmd.exe /c npm.cmd run test:postgres-integration` with only the three database URLs overridden in process memory. `npm run dev` used the same disposable database plus an isolated scan storage root; it was stopped after browser checks. `pdfinfo` and `pdftoppm` parsed/rasterized the two historical PDF artifacts. `docker stop client1-teacher-audit-pg` succeeded after testing. Read-only discovery commands included `rg --files`, `rg -n`, `Get-Content`, `git status --short`, and `Get-Process`/port checks; their findings are summarized in the audit and matrix.

The two skipped PostgreSQL tests are reported by the suite; they were not reclassified as passes. Existing generated `.local` logs and the prior dirty checkout are not treated as changes introduced by this audit.

## Current authenticated browser paths and actions

| Path or journey | Observed result |
| --- | --- |
| `/signup` → `/teacher/dashboard` | New synthetic teacher account and dashboard **PASS** |
| `/teacher/dashboard`, `/teacher/exams`, `/teacher/exams/new`, `/teacher/question-bank`, `/teacher/sba`, `/teacher/notes`, `/teacher/scan-to-exam`, `/teacher/transactions`, `/teacher/profile`, `/teacher/branding` | All rendered with expected navigation and empty/form states **PASS for entry only** |
| Logout → direct `/teacher/scan-to-exam` | Redirected to `/login` **PASS** |
| Login again → dashboard → scan | Saved reviewed scan remained visible **PASS** |
| Scan create → PNG upload → private preview | Grade 8 Mathematics collection and 1/30 page persisted **PASS** |
| Crop draw/default normalized bounds → save → reload | Crop persisted; private image loaded at 400×300 pixels **PASS** |
| Rotate right → rotate left | 0°→90°→0° saved; rotated state disabled crop save with explanation **PASS** |
| Manual transcription → correction save → page approval → evidence confirmation | One reviewed text passage persisted; no authorized exact crop in package **PASS** |
| Reviewed collection archive → restore → new login | Archived list and restored reviewed state observed **PASS** |
| Second synthetic teacher → scan list/private crop URL | First teacher's collection absent; private crop endpoint returned 404 **PASS** |
| Second teacher profile and school branding | Name and text school header saved/reloaded **PASS**; header appeared in three newly exported SBA PDFs |
| `/teacher/sba/new` → saved task → edit → publish | Grade 8 Mathematics observation task and rubric persisted after new login; edited assessor guidance appeared in revised PDF **PASS** |
| `/teacher/sba/[id]` → learner → `/teacher/sba/records/[id]` | Synthetic learner/evidence saved, scored 4/4 with feedback, and survived reload **PASS** |
| `/teacher/exams/new` CBC/CBE→Junior School→Grade 8→Mathematics→scanned pages→Quiz→review | Confirmed scan revision 2 selected, 20-mark blueprint and five 4-mark slots displayed **PASS through review** |
| Review section assignment → Save exam plan → reopen draft | Reviewed passage and section instruction saved; draft `c3ae322a-a285-46ad-a112-e1a6e2dc4069` reopened in a fresh tab with source and settings **PASS** |
| Generate from synthetic one-sentence source | Server rejected insufficient grounding: nine distinct terms for five questions and 20 marks. Correct actionable validation; **no exam generated** |
| Archive reviewed scan after plan save | Server refused and explained that the collection is used by a saved exam plan **PASS** |

Browser source fixture: `.local/teacher-audit-geometry.png`, a synthetic 800×600 PNG. Owned session ID `e771e65f-f974-425f-821b-54f084cd4e88`; original crop ID `a320b07c-c1ce-4ca0-93a7-6204c2ba6dc8`. Rotation versioned the page and made that original crop stale for new evidence selection, as expected. This is disposable test data.

## PDF inspection

Read-only inspection of **earlier mocked** `output/acceptance-textbook-candidate.pdf` and `output/acceptance-textbook-marking.pdf`: `pdfinfo` reported 2 A4 candidate pages (5,929 bytes) and 1 A4 marking page (4,159 bytes). All pages were rasterized; the first two candidate pages and marking page were visually inspected. Five candidate questions carry 4 marks each, answer boxes stay on their pages, and the corresponding marking entries also carry 4 marks each. Black type/rules are legible; no clipping or cut-off was visible in these pages. These artifacts predate this audit and use mocked generation. No current teacher exam was exported or academically validated.

**New current browser exports:** `output/teacher-audit-20261101/sba-candidate.pdf` (one A4 page, 3,870 bytes), `sba-assessor.pdf` (one A4 page, revised after edit), and `sba-learner-report.pdf` (one A4 page, 3,364 bytes). All were rasterized and visually inspected. The learner copy omits private guidance; the assessor copy includes guidance and 0/4, 4/4 descriptors; the report shows the same 4/4 score and saved feedback as the browser. Text branding appeared on all three. No clipping was visible. Poppler emitted unavailable `Symbol`/`ArialUnicode` display-font warnings, but the inspected content remained legible.

## Unverified and blocked paths

- Current browser: CBC/CBE exam generation→question review→export after the saved/reopened scan plan; any KCSE exam path; prescribed texts; textbook/notes multi-page selection; Question Bank creation/reuse; SBA media/boundary cases; school badge and future exam branding; marking retry; draft duplication/deletion; payment-to-entitlement.
- Image-informed crop generation and downstream PDF: **BLOCKED** by absence of an image-capable configured provider. The browser correctly disabled authorization; the synthetic crop was never sent to a model.
- Real merchant settlement and live academic answer quality: **NOT TESTED**. Automated mocks and older PDFs cannot establish either.
- Full lint: **FAILED** on pre-existing scan component/repository lint issues; cleanup should be scoped and reviewed separately.

## Resume safely

### 1 November follow-up results

- `npm run build -- --webpack`: **PASS**, exit 0. Dynamic teacher appearance, notifications, help and search routes were in the build output.
- `npm run typecheck`: **PASS**, exit 0 before the design-only review. Targeted ESLint on the new workspace files also passed; full-repository lint remains as previously reported.
- `npm run test:nonintegration`: **PASS**, exit 0 before the design-only review.
- `npm run test:postgres-integration` against disposable `exam_generator_test`: **PASS**, exit 0, with the suite's two skips unchanged. A focused rerun of `workspace.integration.test.ts` passed after adding generated-exam and announcement assertions.
- Authenticated browser: preferences saved/reloaded; Ctrl/⌘+K found the owner’s draft; one actual published test announcement became read; synthetic problem report submitted; tour completion persisted. These verify those narrow paths, not every error or boundary state.
- Two-page mathematics scan collection `8b37d13b-a399-48a4-aeef-5387e07b274b` and saved exam plan `8b6931f8-e934-474f-bab4-4019740435a1` reached generation. Anthropic returned HTTP 401 `invalid x-api-key`; **no generated exam or PDF**. A requested alternate NVIDIA provider launch was rejected by automatic approval review because saved source data would be sent to an external provider without specific destination/payload authorization. No alternate provider was used.
- `llm-council` CLI: **BLOCKED** on Windows `WinError 2` spawning configured planner shims. Two independent review agents instead evaluated the ten static mockup PNGs and documented findings in `design-review/teacher-workspace/COUNCIL_REVIEW.md`. Mockups are **awaiting user approval** before application UI redesign.
- The disposable audit PostgreSQL container was stopped after testing. Restart it only to resume the isolated authenticated journey.


Start the existing disposable `client1-teacher-audit-pg` container if stopped. Override the three database URL ports to 15433 only for test/app processes and target `exam_generator_test`; never run these tests on `exam_generator`. Restart Next dev with isolated scan storage. Use the two synthetic accounts and fixture above for continuation. Run the pending live teacher journeys, preserve logs/PDFs, and update the matrix statuses only after observing persisted output. Stop the loopback container when finished.

## 2 November 2026 stabilization pass

The existing working tree had 389 modified/untracked status lines before this pass. No reset, database reinitialization or exam-engine edit was made. The original `exam_generator` database on port 15434 was not used. The authenticated browser and PostgreSQL suite used only the disposable `exam_generator_test` database on port 15433 with process-only URL overrides. The `SCAN_TO_EXAM_STORAGE_ROOT` override pointed at `.local/teacher-audit-scan-storage`.

| Command / check | Actual result |
| --- | --- |
| `npm run typecheck` | **PASS**, exit 0; rerun after the fixture-cleanup edit |
| `npm run test:nonintegration` | **PASS**, exit 0; 978 tests, 977 pass, 1 skip, 0 fail. Log: `.local/teacher-stabilization-nonintegration-20261102.log` |
| `npm run test:postgres-integration` with process-only URLs forced to `exam_generator_test:15433` | First run **FAIL** after six files: persisted fixture-admin announcement prevented cleanup of the admin row via FK. After scoped fixture cleanup, full rerun **PASS**: 41/41 files, 42 tests, 40 pass, 2 skip, 0 fail, 0 blocked. Final log: `.local/teacher-stabilization-postgres-final-20261102.log` |
| `npm run build -- --webpack` with test database URLs | **PASS**, exit 0; all Teacher routes emitted. Log: `.local/teacher-stabilization-build-20261102.log` |
| `git diff --check` | **PASS**, exit 0; Git emitted line-ending normalization warnings on existing modified files |
| Authenticated browser route sweep | 14 Teacher routes, including `/teacher/sba/new`, reached expected page/empty/form state without a route error in dev. Production browser exercised dashboard filter, exam-library filter, Question Bank search submission, command palette and appearance save/reload. Dynamic record routes need owned fixtures. |
| Dashboard desktop/mobile geometry | At 1920 px, content x=280–1857 with 48 px right gutter; at 390 px, scroll width 375 px and no horizontal overflow. Production screenshot: `output/teacher-ui-20261102/dashboard-production-wide.png`; development mobile screenshot: `output/teacher-ui-20261102/dashboard-mobile-actual.png`. |

**Repair:** Removed the former 1050 px cap from `.teacher-content` while keeping the current margins, spacing, colours and typography. The integration fixture cleanup now removes notification read rows and announcements authored by its known fixture admin before deleting that admin. This change is limited to the disposable integration fixture path and does not alter application schemas or exam logic.

**Production runtime exception:** `next start` warned that this repository uses `output: standalone`, so the built standalone server was launched. Authenticated pages and preference actions rendered, but the server console emitted React Client Manifest errors for Next's `ViewportBoundary`, `MetadataBoundary` and `IconMark`. Browser console had no captured errors. The production runtime therefore remains **unverified for release** despite the successful build and visible pages. A separate active `next build` process was found during investigation; overlapping processes appear capable of changing `.next` contents, and the pasted user log also shows missing `.next/dev` manifests. A clean single-process production startup is required before attributing the manifest error to application code. Do not run `next dev`, `next build`, `next typegen` and the standalone server against the same `.next` directory concurrently.

**Still not release verified:** live AI generation (previous provider key returned HTTP 401), current exam question review and candidate/marking export, official KCSE/prescribed-text path, question-bank browser lifecycle, textbook/notes source selection, scan image-informed output, SBA media/boundaries, commercial payment, and a clean production runtime. Earlier mocked candidate/marking PDFs and current SBA PDFs were inspected as recorded above; no new exam PDF was generated in this pass.
