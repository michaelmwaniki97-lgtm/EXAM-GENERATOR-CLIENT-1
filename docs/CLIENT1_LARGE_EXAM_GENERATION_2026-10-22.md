# Client1 large-exam generation verification — 22 October 2026

## Implementation

- The existing server-owned blueprint is generated in section-bounded batches of one or two fixed question slots. A successful batch is validated and saved in a private PostgreSQL checkpoint linked to the teacher's generation reservation and a hash of the fixed plan and evidence. A retried request skips completed batches; failed or expired reservations may resume the same request at most three times. Cross-tenant checkpoint reads and writes are denied.
- If the assigned text for a batch exceeds the 12,000-character question-source stage, every assigned page is read in bounded pieces. Each piece must yield a short verbatim extract validated against the original text. The question batch receives the page-linked extracts; no assigned page is silently dropped. A page that cannot yield an exact extract fails with its page number. This is a lossy source-grounded preparation stage; its academic adequacy still needs review with real provider output.
- The teacher wizard reports preparation, batch count and saved slot count, validation, and marking preparation. The same draft and unchanged wizard data reuse the request ID after an interrupted response. Changes get a fresh request ID.
- Final assembly still uses the original blueprint's slot order, section marks and question types. The existing exam-first marking failure handling and payment flow remain unchanged; batch retries do not initiate a payment or grant an entitlement.

## Verification

| Check | Result |
| --- | --- |
| 20/50/80/100-mark Grade 8 Mathematics **school CAT** blueprints | PASS with injected mocked completions; 5/11/17/21 fixed question slots respectively, exact section and total marks, three assigned textbook pages visible in every batch and retained in provenance. These are school assessment allocations, not invented official formats. |
| Largest full mocked assembly | 100 marks, 21 slots, 11 bounded question requests and 21 validated marking entries. Candidate and marking PDFs both rendered; parsed PDF text contains the final candidate question and final marking answer. Local mock duration of the 100-mark test was about two seconds; this excludes network latency, real model inference and source extraction. |
| Oversized assigned evidence | PASS: page-level pieces were sent to the mock, validated as exact source substrings and projected back to all assigned page identities before fixed-slot generation. Fabricated extracts are rejected. |
| Interrupted batches | PASS: a forced network failure after the first saved two-slot batch resumed from that batch and generated only the remaining two batches. |
| Durable recovery and tenant isolation | PASS on disposable PostgreSQL: checkpoint save/load, foreign-teacher denial, failed reservation reactivation, and fixed-plan hash rejection. |
| TypeScript, focused security, PDF and PostgreSQL regressions | PASS: `npm run typecheck`; focused generation/security suite (91/91); disposable PostgreSQL integration (38 files, 36 tests passed, 2 skipped); `npm run test:nonintegration` after correcting the targeted-repair and PDF-runtime regressions. |

## Remaining limits

- The 100-mark mocked run covers question and marking assembly plus both PDFs. It does not prove an authenticated teacher browser journey, real provider latency/rate behavior, or academic correctness. The deterministic mock answers are test data rather than an academic review.
- A batch with up to four selected crops and 4 MiB of image bytes is supported; five crops or larger payloads fail with an explicit correction message. The old global visual selection limit can prevent some multi-diagram papers from using every desired image, even across separate batches.
- Source preparation preserves one or more exact extracts from every source piece, but does not carry the full original text into the final question request when it exceeds provider limits. A teacher must review the resulting questions and citations. The 80-piece preparation ceiling and three-resume ceiling are explicit; neither was load-tested with a real provider.
- No live provider calls, payments, production migration, deployment, or browser acceptance were performed.
