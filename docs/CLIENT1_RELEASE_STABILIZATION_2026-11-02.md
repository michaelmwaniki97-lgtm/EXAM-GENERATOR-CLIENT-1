# Client1 release stabilization — 2 November 2026

## Standalone runtime

The prior local standalone artifact contained server-side React Client Manifest files, but no staged `.next/static` directory. Its JavaScript and CSS URLs returned HTTP 404. [Next's standalone guide](https://nextjs.org/docs/app/api-reference/config/next-config-js/output) says static and public assets are not copied automatically. A clean Next 16.4.3 build plus `scripts/stage-standalone-assets.mjs` now stages them after `npm run build`; the existing Dockerfile already copies both directories into the runner.

The reported React Client Manifest error could not be reproduced against the clean build. Both the isolated `.next-acceptance` and standard `.next` builds passed and their standalone servers rendered authenticated Teacher routes. On the standard build, Chrome client navigation settled successfully through Dashboard, My Exams, Teaching Notes, Scan to Exam, Create Exam, an existing saved exam and its marking preview. The browser console and production server showed no manifest error. The current JS and CSS URLs each returned HTTP 200.

The old generated outputs were moved intact under ignored `.local/` forensics after their processes stopped. No Git reset or deletion of saved data was used.

## Standalone privacy

The previous Turbopack standalone trace also copied development-only material, including a backup and two private Teaching Notes files under `tmp/`. They returned HTTP 404, but must not ship in an artifact. The runtime storage path resolutions now carry Next's `turbopackIgnore` tracing hint without changing their runtime values. `outputFileTracingExcludes` excludes private/local folders and test source files. The staging script fails a build if forbidden top-level directories appear in standalone output.

The clean default and isolated artifacts contain 43 staged static files each and contain no `.env.local`, `.local`, `backups`, `artifacts`, `output`, `tmp`, `data`, or tested backup patch. The prior broad tracing warnings disappeared. An unauthenticated backup URL returned HTTP 404.

## Provider authentication

The configured provider is Anthropic, with the documented Messages endpoint and [`claude-sonnet-5` model ID](https://platform.claude.com/docs/en/docs/about-claude/models/whats-new-sonnet-5). A single read-only GET to the configured model endpoint using the existing local key returned HTTP **401**, type `authentication_error`, message `invalid x-api-key` (request ID `req_011CgczNtihpruyEQgBywgMS`). The key is present, trimmed, and identical to `.env.local.bak`; its value was never printed. This establishes a credential authentication problem before model-access or generation checks. [Anthropic documents](https://platform.claude.com/docs/en/api/errors) 401 as key authentication failure and billing issues separately as 402. The user will update provider access later; no mock response or replacement key was used.

## Workflow, OCR, diagrams, and access

- The original authenticated account still displayed 18 teacher-owned exams. An existing exam and marking preview reopened in the standalone browser. PDF download links remained gated by the existing payment state, and the M-Pesa control was disabled pending provider configuration. No generation, save, candidate PDF, or marking PDF was claimed for a new live exam.
- Focused nonintegration checks: 26 passed under `react-server`; the visual PDF test file required the normal React DOM condition and passed separately (2/2). They cover a real local Tesseract worker on a synthetic printed page, OCR integrity and review boundaries, exact reviewed crop selection, source visual hydration, and candidate/marking PDF bytes. These establish deterministic mechanics and local OCR behavior on a fixture, not real-model academic or handwriting/diagram interpretation accuracy.
- Six focused PostgreSQL integration tests passed with URLs explicitly retargeted to disposable `127.0.0.1:15433/exam_generator_test`, without migrations. They cover cross-teacher access for exams, payments, scans, OCR review/revisions, Teaching Notes and workspace preferences/notifications. The original `exam_generator` at 15434 was not used for test writes.
- Unauthenticated candidate and marking PDF endpoints returned HTTP 401 with `Cache-Control: no-store`; a private backup URL returned 404. A read-only payment-count query against the original database was denied by its restricted role. No original-database test write was attempted.
- `npm run build` passed in both isolated and default modes; TypeScript and 34 static pages completed. Focused ESLint on changed files passed.

## Remaining release blockers

1. Replace the invalid Anthropic key with a valid workspace key, then repeat the read-only model check and a live generation request. The current 401 does not establish model access or output quality.
2. Complete one authorized live teacher journey: generate, review, save, reopen, candidate PDF and marking PDF. Payment entitlement and the disabled M-Pesa provider currently block PDF downloads on the original account; use an approved paid path or disposable fixture, never a fabricated production payment.
3. Validate real diagram interpretation and OCR on representative teacher-reviewed source pages. Current tests use synthetic material; mathematical symbols, handwriting and diagram meaning require manual review.
4. Production storage roots for school branding and SBA are absent from local `.env.local`. The standalone browser check used the existing private branding directory via a process-local environment variable. Configure persistent production storage roots before cutover; do not point them at generated build directories.
5. The Docker image's Webpack build was not rerun in this pass. The verified build and browser runtime were the standard local Turbopack standalone output; the Dockerfile's static/public copy steps were inspected but not executed.
