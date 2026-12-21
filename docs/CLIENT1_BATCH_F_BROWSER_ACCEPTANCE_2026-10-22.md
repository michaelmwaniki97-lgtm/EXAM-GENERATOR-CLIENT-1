# Client1 Batch F browser acceptance — 22 October 2026

## Scope and isolation

- Disposable PostgreSQL database: `exam_generator_test` only.
- Synthetic Grade 8 Mathematics pages, one ordinary teacher account, and a local mocked Anthropic response. The provider preloader rejects external fetches and uses a mock-only key. No paid AI request or real payment was made.
- The PDF entitlement was a clearly labelled `mock` paid fixture inserted directly into the disposable database after generation. This verifies the teacher PDF path after an entitlement exists; it does not verify a payment callback.

## Browser results

| Check | Result | Evidence |
| --- | --- | --- |
| Sign up and sign in as teacher | PASS | Browser opened teacher dashboard. |
| Upload, correct, select and confirm two photographed pages | PASS | Private Grade 8 Mathematics collection reached confirmed revision 1. Mock OCR explicitly said it had not read the pictures; reviewed text was entered to match the synthetic images. |
| Grade/subject isolation in exam wizard | PASS for this case | The confirmed collection appeared under Grade 8 Mathematics; selection was bound to that grade and subject. Cross-grade/subject manipulation was covered by existing automated tests, not a second browser account in this run. |
| Assign section and question pages; save and reopen | PASS | Q1 retained both pages; Q2 retained page 1; Q3–Q5 retained page 2 after a fresh navigation. Draft `6648e6cf-773e-474f-97fb-4d5beca5505d`. |
| Generate fixed 20-mark paper | PASS after preflight fix | Five questions, 4 marks each, one 20-mark section. Exam `3057955a-199e-43d1-b7c4-183f8f91c6ad`. |
| Review answers against synthetic page facts | PASS for deterministic mock fixture | Perimeter 26 m, mean 8, equation x=5, length 250 cm, triangle area 42 m². This says nothing about live model academic quality. |
| Detailed mark allocation quality | NOT ACCEPTED | The deterministic mock gave each 4-mark calculation a single generic 4-mark step. A teacher must evaluate real provider marking detail before pilot use. |
| Edit, save and reopen | PASS | Q1 wording persisted after reopening the editor. |
| Candidate and marking PDF | PASS with disposable entitlement fixture | Authenticated endpoints returned `application/pdf`, 5,879 and 4,158 bytes. Ordinary teacher controls were hidden before the fixture and visible after it. |
| Responsive marking page | PASS for horizontal fit | At 360, 390 and 768 px, document scroll width equalled viewport width. See `output/acceptance/marking-360.png`, `marking-390.png`, `marking-768.png`. |
| Real payment, live AI academic quality, live provider latency | NOT TESTED | Explicitly prohibited by user. |
| Actual approved visual crop in generated PDF | NOT TESTED | Image capability was unconfigured in this mock server session. The synthetic page included a diagram, but this browser exam used reviewed text only. |
| Older unclassified scans and admin READY textbook publication | NOT TESTED in this browser run | Existing automated tests cover these rules. |

## Acceptance failure fixed

The section preflight treated the scan-only placeholder topic `Reviewed scan evidence` as a literal curriculum topic. It rejected substantive Mathematics passages because those placeholder words did not appear in the pages. The preflight now exempts only the scan-only synthetic scope from that topic-word check. Minimum content diversity, question-level content, stale references and ordinary curriculum topic anchors remain enforced. The new focused test covers a 20-mark synthetic scan and weak repeated text.

## Regressions and scale

- `npm run typecheck`: PASS.
- Focused source, payment and security tests: 45/45 PASS.
- PostgreSQL integration: 38 files run, 36 PASS, 2 SKIPPED, 0 FAIL/BLOCKED.
- PDF/document tests with the required `react-server` condition: 71/71 PASS.
- Mocked fixed-slot assembly: 20, 50, 80 and 100 marks PASS. The 100-mark case rendered both candidate and marking PDFs and parsed them with pdfjs; test duration was about 2.1 s for that case on this machine. This excludes provider latency and payment.
- Interrupted batch resume: PASS; accepted slots were not regenerated.

The disposable database lacks `public.teacher_note_documents`, so the optional teaching-notes panel displayed a load error. It did not block this scan exam. The table is defined in the separate self-hosted notes SQL, not the migrations exercised here; that deployment/migration path still needs reconciliation before declaring the notes workflow accepted.

## Recommendation

- **Supervised teacher pilot: conditional NO-GO** until a human reviews live-generated questions/marking against licensed source pages and the diagram crop path is exercised. This run establishes the browser mechanics with a deterministic mock.
- **Commercial production: NO-GO.** Live provider quality/latency, real payment callback acceptance, production persistence/backups, and remaining compliance checks are outside this test.
