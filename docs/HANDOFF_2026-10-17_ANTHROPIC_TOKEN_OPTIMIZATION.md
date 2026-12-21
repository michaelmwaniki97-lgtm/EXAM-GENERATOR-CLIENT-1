# Anthropic exam-generation token investigation — 17 October 2026

## Incident trace

The local `01:56–01:57 UTC` development trace and saved failure snapshot were read offline. The paper had ten one-mark MCQs, five question batches, and eleven retrieved chunks. The provider reported no cache reads or writes.

The trace can be reproduced locally with `node --import tsx scripts/analyze-generation-log.ts .client1-generation-diagnostics.log 2026-10-17T01:56:16.419Z`; the visual and final-validation categories can be replayed with `node --conditions=react-server --import tsx scripts/analyze-october-failure.ts tmp/ai-generation-debug/failed-exam-2026-10-17T01-57-40-834Z.json`. These development files are local and are not required for the synthetic benchmark.

| Stage | Successful provider responses | Reported input | Reported output | Prompt text per request |
| --- | ---: | ---: | ---: | ---: |
| Questions, five two-slot batches | 5 | 68,564 | 4,333 | 25,152–25,183 characters |
| Marking, first nine entries | 9 | 87,318 | 2,285 | 19,831–20,073 characters |
| Tenth marking entry and repair | 0 | no usage reported | no usage reported | three HTTP 400 calls |
| **Total reported** | **14** | **155,882** | **6,618** | — |

The five question batches used 13,703–13,718 input tokens each. The nine marking calls used 9,678–9,753 each. There were **17 provider requests**: 14 completed, then a first HTTP 400 for entry ten, an avoidable retry, and an avoidable final repair. The provider error body reported insufficient credits; the old code classified those failures as marking response validation. No provider usage was reported for the three rejected requests, so the reported total excludes any provider-side work not represented in usage.

At Claude Sonnet 5's published $2/M input and $10/M output rates, the reported noncached tokens correspond to **about $0.378 USD**. This is a rate calculation from recorded usage, not a provider invoice. [Claude Sonnet 5 pricing](https://platform.claude.com/docs/en/docs/about-claude/models/whats-new-sonnet-5), [prompt-cache pricing](https://platform.claude.com/docs/en/about-claude/pricing).

The old prompt code repeated the full grounding evidence, all selected curriculum topics, style/rules and blueprint slots for each question batch; marking repeated the full grounding evidence and rules for every entry. It also paid the structured-output schema overhead for each of ten separate MCQ marking calls. The old trace recorded total prompt text characters, not component sizes or schema-injected tokens, so exact historical component token attribution cannot be reconstructed. New `prompt_component_sizes`, `prompt_components`, `provider_usage`, and `anthropicStageUsage` events provide per-stage, per-attempt component character counts, estimated input, actual provider token categories, and cache read/write counts for future runs without logging source text.

## Implemented changes

- Question batches select complete evidence chunks matching their curriculum targets, preserving chunk/document/page provenance, scope exclusions and the untrusted-data boundary. An unmatched mapping conservatively falls back to available evidence. A matched multi-topic request must carry at least one complete excerpt for each target; an oversized MCQ marking batch falls back to individual entries. Curriculum topic text is filtered to matching slot names with a full fallback.
- One-mark all-MCQ papers mark up to five finalized questions per call. The server owns the correct option text, one-mark allocation, slot IDs and final validation. A malformed batch retries once, then unresolved items use the existing individual path. Other question/marking families retain their individual academic contracts.
- Anthropic 5-minute caching is applied to a stable, sufficiently long **user** evidence block for supported Sonnet models. Source material remains untrusted user content. Cache hits depend on identical prefixes, model/schema settings and the provider's minimum length; no live hit is claimed. The provider's `cache_read_input_tokens` and `cache_creation_input_tokens` are recorded. [Messages API block contract](https://platform.claude.com/docs/en/api/messages/create), [prompt caching limits](https://platform.claude.com/docs/en/build-with-claude/prompt-caching), [structured-output cache invalidation](https://platform.claude.com/docs/en/build-with-claude/structured-outputs).
- `AI_PAPER_MAX_INPUT_TOKENS`, `AI_PAPER_MAX_OUTPUT_TOKENS`, and `AI_PAPER_MAX_ESTIMATED_USD` guard each Anthropic call before it is sent. Cost rates are configurable per model; defaults match Sonnet 5. The preflight assumes uncached input and reserved maximum output. Actual cost estimates distinguish ordinary input, output, cache writes, and cache reads.
- Billing HTTP errors stop immediately and give a credit-specific teacher message. The October snapshot's visual-reference mismatch was a false positive for **“image of A”** in reflection geometry. The validator now recognizes that narrow mathematical usage and still rejects unattached “image shown below”, graphs, tables, and other unsupported visual claims. Offline replay now reports only the missing tenth marking answer following the credit failure.

## Offline measurement and acceptance limit

`node --conditions=react-server --import tsx scripts/benchmark-ai-prompts.ts` constructs a fixed ten-MCQ, eleven-chunk fixture and measures prompt text plus serialized schema with the same character-to-token estimator on both paths. It reports **98,575 estimated input tokens / 15 calls** for the former prompt shape and **31,620 / seven calls** for the scoped-and-batched path: **67.9% fewer estimated input tokens**. This is a deterministic comparison, not a measured Anthropic reduction. The estimate excludes provider-injected schema tokens, cache outcomes, and model-specific tokenization. The observed 155,882-token failed paper cannot be directly equated to this synthetic fixture, and no successful live paper has been run under the new path.

The focused regression run passed **99 tests with one local-database test skipped**; TypeScript typecheck and targeted lint passed. The full nonintegration run reached **819 tests: 817 passed, one skipped, one failed**. The remaining failure is the existing textbook filesystem-storage hard-link test: Windows returned `EPERM` when it attempted `link()` in the sandbox temporary directory, including after `TEMP`/`TMP` were pointed at the workspace. This is outside the AI generation path; the full-suite gate remains red in this environment. Academic answer-key accuracy and cache hit rates still require an explicitly authorized, budgeted provider pilot with teacher review. No paid API call was made during this work.
