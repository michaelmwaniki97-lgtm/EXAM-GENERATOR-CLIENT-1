# Client1 Batch E acceptance — 20 October 2026

**Decision: NO-GO for delivery.** The offline engine and disposable PostgreSQL rehearsal pass, but the requested authenticated scan-to-PDF acceptance with a mocked Anthropic provider has not been completed. The local development server is configured for Anthropic and image input is disabled. Clicking Generate on that server could make a paid request, so it was not attempted. No paid call, real payment, deployment or production change was made.

## Test results

| Check | Result | Evidence |
| --- | --- | --- |
| Complete offline non-integration suite | 949 passed, 1 skipped, 0 failed | `.next/batch-e-offline.log`; 850 ordinary tests, 73 generation-to-PDF matrix fixtures, 21 PDF renderer tests, 2 visual asset PDF tests, 3 CBC/SBA PDF tests |
| Disposable PostgreSQL integration suite | 33 passed, 2 skipped, 0 failed across 35 files | `.next/batch-e-postgres-final.log` |
| Database runner contract | 4 passed | `node --test scripts/run-postgres-integration-tests.test.mjs` |
| Security suite | 18 passed | `.next/batch-e-security.log` |
| Payment core/Daraja/abuse tests | 74 passed | `.next/batch-e-payment.log` |
| Self-hosted readiness, deployment and cutover contract tests | 5 + 6 + 7 passed | `.next/batch-e-selfhosted.log` |
| TypeScript | Passed | `npm run typecheck`; `.next/batch-e-typecheck.log` |

The full offline suite ran outside the Windows sandbox because the existing private textbook-storage atomic hard-link test receives `EPERM` within it. The test and storage security contract were not weakened. The four prior Better Auth failures arose because the old runner used a pre-cutover database for tests whose prerequisites are the one-way identity cutover. The runner now creates disposable loopback `_test` databases, seeds parity, executes the reviewed cutover SQL, and uses a separate pre-cutover database for the rollback-window rehearsal. All four passed; this does not authorize or prove a production cutover.

## Authenticated photographed-source journey

The one supplied file, `C:\Users\USER\Downloads\African Nationalism Textbook Spread.png`, is a single composite photograph of three physical Grade 10 History and Citizenship pages (112, 113 and 115). It was uploaded three times into an existing empty local teacher-owned draft session because the application had reached its five-session limit. This exercises the multi-page session flow with one source photograph; it is **not** evidence of three independent camera uploads. The original file was not modified. The teacher reviewed and corrected each page's text, approved three page selections, saved and previewed a private crop of the Kenya map from page 115, and confirmed evidence revision 1. The interface reported three reviewed text passages and zero authorized exact crops, as expected with image input disabled. The repository has a five-active-session cap but no teacher archive action; a teacher with five nonempty sessions currently has no way to create a new one without reusing and changing an existing source. This is a confirmed user-facing workflow defect, not merely test-state setup.

The authenticated wizard selected CBC/CBE → Senior School → Grade 10 → History & Citizenship → scanned source → the confirmed session → school CAT, Term 2, 30 marks, 45 minutes. Its server-owned application plan resolved two groups: Core understanding (15 marks, five slots) and Application (15 marks, two slots). Pages 112–113 were assigned only to Core understanding; page 115 was assigned only to Application, each with a bounded teacher instruction. `Save section source plan` persisted draft `95c60d24-5539-4b48-b342-f2c5cb2f5716`; reloading the URL restored all three checks and both instructions. The scan and section-assignment views had no document-level horizontal overflow at 360, 390, 768 or 1280 px. These are school CAT groups, not claimed KNEC Senior School paper requirements.

Authenticated screenshots: [scan review](../output/batch-e-scan-review.png) and [restored section assignments](../output/batch-e-section-assignments.png).

The local interface explicitly blocked exact crop authorization because its configured model path has no enabled image input. The saved map crop remained private and did not appear as an assignable generation asset. No image-only generation was silently enabled. The authenticated Generate button was **not** clicked because the running server points at Anthropic. Thus provider request construction, generated question placement of this photograph, editor changes, database persistence of the resulting exam, candidate/marking PDF download, and the marking-failure browser scenario remain **untested through this real-photo browser journey**. Batch D mocked unit/integration fixtures cover those contracts offline, including exam-first failure, but they are not a substitute for this acceptance gate.

## PDF and release checks

The existing Batch D candidate and marking PDF fixtures were visually inspected again: the crop image appears with its question, the candidate has response lines, and the marking document contains the answer/rubric without candidate answer space. They have 3 and 2 pages respectively. Their SVG-derived triangle is synthetic and does not prove the photographed Kenya map's academic or print correctness. Branding is legible on these fixtures. No real-photo exam PDF was produced.

Payment and entitlement tests, callback contracts, tenant-scoped scan repository tests, private storage controls, self-hosted backup/migration contracts and the Better Auth local cutover rehearsal pass. No real Daraja transaction, external callback delivery, production restore, second-tenant browser probe, live Anthropic generation, or production deployment was performed. The tests establish local contract behavior, not operational readiness of external services.

## Release blockers and next acceptance action

1. **Authenticated mocked provider journey:** launch an isolated local server process with an Anthropic request interceptor that cannot forward to the network, enable the matching image-capable test configuration, and complete the saved photographed-source draft through generation, editor, persistence, candidate/marking PDFs and the marking-failure branch. This was not completed in Batch E. No paid request should be used for this check.
2. **Scan session lifecycle:** provide a safe teacher-owned archive path, including protection for drafts that reference a session, or revise the cap with a justified retention control. The current five-session cap and missing archive control block a teacher whose five sessions all contain work.
3. **External configuration and live acceptance:** a separately authorized, budgeted Anthropic pilot is needed before claiming the live provider works; Daraja callback and transaction acceptance, SMTP recovery, private production mounts/backups, and the reviewed auth cutover also remain outside this local run.
4. **Academic acceptance:** qualified review is still needed for generated historical claims, the cropped map's interpretation, marking answers and all intended subject/component combinations. An offline structural pass does not establish academic validity.

Batch E changed only the disposable PostgreSQL integration rehearsal, its rollback-window test setup, and acceptance documentation. Existing A–D features and the dirty working tree were preserved.
