# Image-to-Exam Batch D handoff — 2026-10-20

## Implemented

- Reviewed exact scan crops retain page-version and evidence-revision identity. Excluded or stale crops are rejected. Private crop bytes are reauthorized and hash-checked before provider use or PDF export.
- Section assignments can select reviewed crops and place one on a server-owned question slot. Text and image evidence remain distinct, with crop-only generation gated on an enabled image-capable Anthropic configuration. The provider request contains only crops assigned to the active question batch; marking receives only the question's crop.
- Source crop resources persist with questions, survive editor and regeneration paths, and render in candidate and marking previews/PDFs after authorized hydration. Missing or mismatched images block PDF export.
- A validated candidate paper survives marking-stage failure without an invalid marking-scheme row. Teachers can reopen/edit the paper and download its candidate PDF while a warning offers bounded marking-only retry. Question-level semantic issues keep the draft from candidate export until corrected. The marking PDF remains unavailable until a valid scheme is committed.
- Marking retry preserves accepted entries, does not regenerate the paper, uses its own two-attempt reservation cap, records provider usage through existing telemetry, and does not consume another full generation reservation.

## Verification

- Focused scan, section, generation and paper-only tests: **75 passed**.
- Full offline non-integration suite: **949 passed, 1 skipped, 0 failed**. This passed outside the Windows sandbox because its existing private textbook-storage atomic hard-link test receives `EPERM` inside the sandbox. No security or test bypass was added.
- TypeScript: `npx tsc --noEmit --pretty false` passed.
- Disposable local PostgreSQL suite: **29 passed, 2 skipped, 4 failed** across 35 files. The new paper-only persistence/retry test and scan repository test passed. The four failures are existing Better Auth identity-cutover/finalization tests expecting foreign keys moved from `auth.users` to `better_auth.users` in the disposable test database. They are not Batch D regressions and must not be represented as passing.
- Authenticated wizard review with an existing confirmed scan session showed saved section assignments. Its review page had no horizontal overflow at 360, 390 or 768 pixels. Existing session had no approved crops and insufficient source text, so image selection and a full browser scan-to-PDF journey were not exercised.
- Synthetic candidate and marking PDFs with a reviewed crop resource were rendered and visually inspected. The diagram stayed with its question; the candidate paper retained answer lines; the marking PDF kept teacher-only marking content. These are layout fixtures, not academic validation of the synthetic question.

## Remaining limits

- Local `AI_ENABLE_IMAGE_INPUT` is not enabled, so real image-capable provider generation and an authenticated crop-to-PDF browser journey remain unverified. No paid provider calls were made.
- A crop's semantic relevance and the academic correctness of interpretation require model output validation and teacher review. The deterministic checks establish exact source identity, section isolation, blueprint structure, source references and image availability; they cannot prove visual meaning from pixels alone.
- Unsupported image/model combinations, missing approved crops, and unrepresentable or inconsistent diagrams remain safely gated.
- The four Better Auth cutover tests remain a separate local database-state blocker.
