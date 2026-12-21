# Client1 zero-paid-API reliability and academic validation — 25 October 2026

## Scope and evidence standard

This audit used synthetic source pages, a fail-closed mock Anthropic preload, offline test fixtures, and disposable PostgreSQL databases. No paid AI call, real payment, public deployment, production database write, or application database migration was made. The existing working tree was preserved. A passing mock test establishes the mechanical contract only; it cannot establish the academic quality, latency, or behavior of a live provider.

## Production-like Linux runtime

| Check | Result | Evidence and limit |
| --- | --- | --- |
| Linux image build | **PASS** | `docker build -f Dockerfile.selfhosted --target runner -t client1-audit-local:20261025 .` completed on the Linux Docker engine with Next.js 16.3, TypeScript, 29 static pages and the standalone route trace. The initial build context exceeded 646 MB because generated/private local outputs were not excluded. `.dockerignore` now excludes `.local`, `.next-acceptance`, generated `.next-*`, `output`, `artifacts`, `tmp`, backups and dumps; the revised context was about 7 MB. No private local storage was copied. |
| Non-root runtime, assets and offline processing | **PASS** | The runner executes as UID 10001. Inside the image, Canvas produced a PNG, Tesseract recognized `MATHEMATICS 123` from a synthetic PNG with its bundled English model, PDF.js loaded, and React PDF produced a valid `%PDF-` buffer. These are offline runtime checks, not an uploaded photographed-diagram test. |
| Health, unauthorized access and restart | **PASS, isolated container** | An app container on the Docker internal network returned `/api/health` 200; unauthenticated `/teacher/dashboard` redirected to login and the candidate PDF endpoint returned 401. After a container restart, health again returned 200. The internal network prevented external provider access. Host port publishing was unavailable on that internal-only network, so this is a container HTTP check rather than a host-browser test of the Linux image. |
| Private file persistence | **PASS, synthetic files** | Five sentinel files across textbooks, notes, scans, branding and SBA remained after restarting the app container. The example environment now uses distinct private directories below the one backed-up `/data/textbooks` volume. Real uploaded files and host/VPS filesystem permissions remain unverified. |
| Missing/invalid runtime configuration | **PASS, contract tests; not exhaustive in container** | The runtime entrypoint requires a readable secret file and constrains the textbook root. Deployment contracts passed. A full matrix of missing environment settings was not exercised against the final Linux process. |

The image's `npm ci` reported **7 dependency advisories (6 high, 1 critical)**. After the user authorized read-only registry access, the full and production-only audits classified them in [the dependency security audit](CLIENT1_DEPENDENCY_SECURITY_AUDIT.md). Five affected packages remain in the production dependency tree, including the pinned Next.js version. No dependency was changed; reviewed remediation and regression tests remain a production blocker.

## Disposable backup and restore rehearsal

The existing local application database was never contacted. A new Docker PostgreSQL 17/pgvector instance used `exam_generator_audit_test` and a separate integration database `exam_generator_ci_test` on loopback port 55434. The repository migration runner applied 60 checksummed migrations to the latter and the integration fixtures supplied six teachers, one exam and one textbook.

| Check | Result | Evidence |
| --- | --- | --- |
| Database backup integrity | **PASS** | `pg_dump -Fc` of `exam_generator_ci_test`; `pg_restore -l` parsed the dump; SHA-256 is in `output/zero-api-backup/SHA256SUMS`. |
| Private storage backup integrity | **PASS** | A gzip tar of the disposable volume parsed successfully and included the five private-root sentinels; its SHA-256 is in the same checksum file. |
| Database restore into a separate server | **PASS, with documented role prerequisite** | Restored into a new PostgreSQL container and empty database. The final restore retained grants and required the source owner name as a **no-login role** because PostgreSQL default privileges in the dump refer to that role. No existing database was cleaned or overwritten. Source and restored ledgers both had 60 records with the same aggregate hash; teachers 6, exams 1, textbooks 1, checkpoints 0. |
| Restored authorization | **PASS, SQL role check** | With the intended `exam_app_runtime → authenticated` role and synthetic teacher claims, the exam owner saw one restored exam and a different teacher saw zero. The trusted service-role path could read the restored teacher/exam/textbook rows. The runtime role correctly could not read the migration ledger directly. |
| Restored private files | **PASS** | Extracted the tar into a second fresh volume with networking disabled; all five sentinels were present. |
| Restored authenticated PDF download | **NOT TESTED** | The separate restore server was not used for a signed-in browser/PDF export. The backup/restore result proves record, grant and file recovery, not the complete post-restore app workflow. |

The two early restore attempts were diagnostic: one intentionally omitted grants and therefore was unsuitable for application use; another retained grants but stopped on the missing source-owner role. Both targeted new disposable databases. The successful procedure restores grants after creating that role with `NOLOGIN`. An operator restore runbook should encode this dependency and then run authenticated application smoke tests.

## Reliability and academic gates

| Check | Result | Evidence and limit |
| --- | --- | --- |
| Bounded generation and source volume | **PASS, mocked** | The offline assembly suite constructed verified-blueprint 20, 50, 80 and **100-mark** school assessments from bounded sourced batches. The 100-mark mock case completed in about 2.6 seconds locally; this is not a provider latency estimate. Oversized assigned evidence was prepared page by page without dropping a page. |
| Checkpoint and reservation recovery | **PASS, PostgreSQL/mocks** | The checkpoint integration test saved a validated first batch, resumed a failed reservation once per attempt, retained two slots, denied a different teacher and stale plan hash, stopped after three continuations, and kept one reservation. Generation claim/idempotency, timeout, duplicate-click/concurrent-initiation, and targeted marking retry tests passed. App process termination during an actual provider call and two browser teachers racing the same exam were not exercised. |
| Structural validity | **PASS, deterministic** | Invalid synthetic outputs for missing/extra/duplicate slots, wrong order/section/marks, incompatible type, missing/duplicate marking entries, wrong allocation totals, stale source revisions and fabricated page citations were rejected. Exam-first marking failure tests retain a usable paper and target only the failed marking entry. |
| Source and grade isolation | **PASS, automated; browser sample limited** | Tests reject cross-tenant scan/textbook references, unapproved or stale selections and wrong question-level page citations. The authenticated browser created and confirmed a Grade 8 Mathematics scan collection. A fresh browser attempt to pair it with Grade 10 History was not repeated here; the earlier source-isolation regression remains the evidence for that case. |
| OCR and human review | **PASS for workflow, quality limited** | The browser uploaded one synthetic mathematics image, `Extract Text` populated the **existing** transcription box, an edit persisted after refresh, and only a separate teacher approval/confirmation made it reviewed evidence. The OCR misread a division symbol as addition in the synthetic arithmetic sentence; the teacher corrected it manually. OCR output must never be treated as academically confirmed by itself. |
| Live academic correctness | **NOT TESTED** | No paid provider request or independent teacher review of a live generated paper/marking scheme against licensed pages occurred. The earlier deterministic textbook mock put some non-Area wording in an Area plan; server-owned curriculum IDs and structural validation do not prove semantic alignment of question wording. |

## Regressions

- `npm run typecheck`: **PASS** after the focused changes.
- `npm run test:nonintegration`: **PASS** on the final tree outside the Windows sandbox: primary group 870 tests, 869 pass, 1 skip, 0 fail; separate groups 5/5, 73/73, 22/22, 2/2 and 3/3. The initial sandboxed run had one `EPERM` on a hard-link fixture, which passed unchanged when run with normal local filesystem permissions.
- Focused generation/source tests: **90/90 PASS** with the repository's `react-server` condition. The first direct invocation omitted that condition and failed at `server-only` import; the corrected command passed.
- `npm run test:postgres-integration`: **40/40 files PASS**, 38 tests passed, 2 skipped, 0 failed, on the disposable `_test` database using separate owner and limited runtime roles. The initial superuser-as-runtime run failed permission assertions; two fixture tests then exposed a hardcoded port and a hardcoded curriculum pair. Those test assumptions were corrected and the complete suite passed.
- `npm run test:selfhosted-deployment`: **8/8 PASS** after private-root and Docker-context contract changes.
- `npm run test:selfhosted-readiness`: **5/5 PASS**; `npm run test:selfhosted-cutover-ops`: **7/7 PASS**. These are contracts, not a deployed cutover.
- Focused PDF renderer suite after pagination repair: **22/22 PASS**. The offline PDF matrix passed **73/73**.
- Final current-tree Linux runner build: **PASS** after the PDF and Question Bank edits, tagged `client1-audit-local:20261025-final`. An offline image check confirmed the standalone server and static assets exist and `.env.local`, `.local`, `output`, `artifacts` and `tmp` are absent.

## Changes made in this audit

- `.dockerignore`: exclude generated output, local private storage and backup files from image context.
- `deploy/selfhosted.env.example` and `lib/self-hosted/deployment-contract.test.ts`: separate and contract-test the private roots on the backed-up volume.
- `lib/scan-to-exam/grounding-persistence.integration.test.ts` and `lib/teacher-notes/notes-schema.integration.test.ts`: make disposable integration fixtures independent of one hardcoded port and one historical curriculum ID pair.
- `lib/exam-document/pdf.tsx` and `lib/exam-document/pdf.test.tsx`: keep a practice written-answer section heading with its first response question and cover that pagination case.
- `app/teacher/question-bank/page.tsx`: provide the existing question-detail/provenance route from each listed item (see orphan audit).

## Remaining blockers

1. Human academic review of live model questions and marking against licensed source pages, including multi-page grounding and numeric/symbol correctness. No paid provider use was authorized.
2. A real approved photographed diagram through image-capable generation, persistence and candidate PDF. The current browser mock is text-only.
3. Staging/VPS backup restore with actual private uploads, authenticated reopen and PDF export, plus alerting, capacity and restart/failover checks.
4. Remediation and regression testing for the production dependency advisories documented in [the dependency security audit](CLIENT1_DEPENDENCY_SECURITY_AUDIT.md).
5. Merchant-configured payment acceptance and operational/legal launch checks remain outside this no-payment audit.

**Supervised teacher pilot: NO-GO** for claims of academically validated AI output. **Commercial production: NO-GO** pending the above, payment and deployment acceptance.
