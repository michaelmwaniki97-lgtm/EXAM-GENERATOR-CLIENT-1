# Client1 remaining launch checks — 25 October 2026

This continuation used only synthetic evidence, disposable PostgreSQL databases, and a fail-closed mocked Anthropic response. No paid AI request, real payment, deployment, or application-database migration was made. The earlier authenticated Teaching Notes and textbook-publication checks were retained; they were not repeated.

## Textbook exam acceptance

| Check | Result | Evidence and limit |
| --- | --- | --- |
| Saved textbook plan and generation | **PASS, mocked/browser** | Reopened the saved Grade 8 Mathematics, 20-mark plan, then used the existing mock generation result at exam `0f483f09-1f8c-4586-9476-9864f8efeeac`. The authenticated teacher page reopened with one 20-mark section and five 4-mark questions. |
| Source grounding and question assignment | **PASS for mechanical traceability; live academic quality NOT TESTED** | The persisted grounding manifest pins the READY published textbook revision and two page chunks. Section 1 uses both pages; Question 1 explicitly uses both pages. The teacher's “Why this question?” panel shows the textbook and pages. The synthetic source PDF contains the mock question wording. The selected curriculum topic was Area while the deterministic mock emitted several non-Area questions; this mock run cannot establish curricular or academic correctness. |
| Checkpoints and completion | **PASS, PostgreSQL** | Checkpoint retained 5/5 accepted slots, batch 5/5; the reservation is `completed`. The checkpoint stage remains `preparing_marking`, which is the last defined stage and does not indicate an active reservation. One marking record exists. |
| Save, edit, reopen | **PASS, browser** | Changed Question 1 to add “Show your working.” The editor saved revision 2; refresh/reopen retained the edit and source manifest. |
| Marking scheme | **PASS, mocked/browser** | Reopened the marking page; it displayed five 4-mark entries and expected answers. This is deterministic mock output, not human validation of a live model. |
| Candidate and marking PDFs | **PASS, browser and PDF parser** | A mock-only entitlement in `exam_generator_test` unlocked downloads without a payment request. [Candidate PDF](../output/acceptance-textbook-candidate.pdf) is 2 pages and includes the edit; [marking PDF](../output/acceptance-textbook-marking.pdf) is 1 page and includes the expected answers. [Editor screenshot](../output/acceptance-textbook-editor.png). |
| Teacher ownership | **PASS, browser** | A separate ordinary synthetic teacher received 404 for the exam page and its candidate PDF endpoint. The admin role can read the PDF under the repository's explicit admin access policy. |

The source explanation had incorrectly shown “Pages 2–1” because retrieval order was used as display order. The narrow UI fix now shows “Pages 1, 2”; this was verified in the authenticated editor.

## Diagram placement

| Check | Result | Evidence and limit |
| --- | --- | --- |
| Reviewed crop approval and hydration guards | **PASS, automated fixture** | The complete nonintegration run passed the tests requiring authorized image hydration before export and placing a reviewed scan crop in candidate and marking PDFs only after authorization. |
| Full photographed crop → generated question → reopen → candidate PDF | **BLOCKED** | The acceptance mock model is configured for text only. `providerCapabilities()` requires explicit `AI_ENABLE_IMAGE_INPUT=true` and a matching `ANTHROPIC_IMAGE_MODEL`; the existing mock does not process pixels. Declaring it image capable would fabricate a provider capability. A genuinely image-capable approved test provider or a truthful local vision fixture is needed to exercise the browser path. No crop-only question was generated or claimed. |

## Teaching Notes migration compatibility

- **PASS, fresh disposable database:** `20261024120000_install_private_teacher_notes.sql` ran through the normal migration runner in `exam_generator_notes_fresh_test`; all four required tables exist.
- **PASS, legacy simulation:** In `exam_generator_test`, a transaction temporarily presented the legacy ledger name and executed the compatibility migration. It no-opped, kept the existing note count at 1, and was rolled back. The local application database's actual legacy ledger and tables were checked read-only; no migration was applied there.
- **PASS, PostgreSQL integration:** the focused Teaching Notes owner/schema test passed in the complete integration run.

## Deployment readiness

| Check | Result | Evidence and limit |
| --- | --- | --- |
| Standalone Webpack build | **PASS** | `npx next build --webpack` compiled, typechecked, generated 29 static pages, and produced `.next/standalone/server.js`. The traced output contains PDF.js, Canvas, Tesseract, Tesseract core, and English trained data. |
| Local standalone restart | **PASS, smoke test** | Started the standalone server on loopback port 3001 with the disposable test database; `/api/health` returned 200 `{"status":"ok"}` before and after a process restart. This does not prove container or VPS restart behavior. |
| Private storage configuration | **FIXED and contract tested** | Production Compose already persists `/data/textbooks`, but the example configured only textbooks. Added absolute roots for Teaching Notes, scans, branding, and SBA to that same private persistent volume under distinct key prefixes. The deployment contract now checks all roots. An existing deployment must configure these settings explicitly; this file is a template, not a live secret. |
| PostgreSQL, migration job, private edge | **PASS, contract tests; deployment NOT TESTED** | Deployment and readiness contract tests passed. The migration job uses the checksum ledger; database and app are on the private network. No public deployment, container rollout, actual backup restore, or failover was performed. |
| OCR and PDF in production image | **PARTIAL** | Required packages and English data are present in the local standalone trace; local OCR and PDF regression tests passed. OCR execution inside the final Linux container and image rendering after a deployed restart remain untested. |

## Regression results

- `npm run typecheck`: **PASS**, including after the source-label and deployment changes.
- `npm run test:nonintegration`: **PASS** after rerun outside a Windows sandbox that denied the test fixture's hard link. Primary group: 868 tests, 867 pass, 1 skip, 0 fail; additional grouped suites including large-exam assembly, PDF, visual hydration, and SBA PDF also passed. The first sandboxed run failed with `EPERM` in temporary storage, not an application assertion.
- `npm run test:postgres-integration`: **PASS**, 40/40 files, 38 tests passed, 2 skipped, 0 failed or blocked.
- `npm run test:selfhosted-deployment`: **PASS**, 7 tests after adding the private-root contract.
- `npm run test:selfhosted-readiness`: **PASS**, 5 tests.
- Local production standalone build and restart health check: **PASS** as above.

## Actual remaining blockers

1. **Live academic review:** A teacher must review a generation and marking scheme against licensed source pages with the intended curriculum scope. The deterministic mock proves mechanics only.
2. **Diagram browser acceptance:** Requires an honest image-capable test path and approved photographed crop; the current text-only mock cannot verify pixel understanding, placement, sizing, or privacy end to end.
3. **Deployment acceptance:** Configure the new persistent private roots, run the approved migration job on a staging environment, test Linux container OCR/PDF, restart with persistent uploads, and verify backup restoration. No deployment was attempted here.
4. **Commercial payment and operations:** Merchant configuration, real payment acceptance, production storage/backups, and launch compliance remain outside this no-payment task.

**Recommendation:** supervised teacher pilot remains **NO-GO** until live academic and diagram review; commercial production remains **NO-GO** until those and deployment/payment operations pass.
