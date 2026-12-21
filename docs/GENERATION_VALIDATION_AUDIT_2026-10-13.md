# Generation, marking and PDF validation audit — 13 October 2026

## Observed failures and classification

| Observation | Exact gate | Classification | Result |
| --- | --- | --- | --- |
| A narrow, reviewed scan taught addition, but generated question 5 asked for `(14 + 23) ÷ 3`; its marking answer explicitly said division was not evidenced. | Final `grounding_validation` / explicit grounding refusal for the affected slot. | Genuine grounding violation. | Kept blocking. The scan grounding prompt now says the reviewed selection alone establishes taught methods. A bounded repair can replace only that question and marking entry when the source can support a valid replacement. |
| The rich-scan generation encountered `ECONNRESET` and `ENOTFOUND` while completing marking entries. Two entries fell back to “Teacher review required.” | Final semantic marking validation; previously the placeholder could pass structural shape checks. | Provider transport failure plus unusable marking, not a valid answer. | Kept blocking. Targeted marking repair stops on transport failure and retains every already valid question and marking entry. The teacher gets a connection/affected-question message. |
| A marking note could discuss an “unsupported alternative” without refusing the actual question. | `describeExplicitGroundingRejections` matched the bare word “unsupported.” | Overly strict diagnostic. | Narrowed to explicit source-refusal language; focused regression added. |
| A fully validated rich-scan exam could not be saved. | `public.persist_client1_grounding()` raised `grounding_outside_curriculum` because a reviewed scan's synthetic scope ID was checked as a real curriculum `sub_strands` ID. | Persistence contract mismatch. | Local migration `20261013110000_fix_scan_grounding_persistence.sql` permits only a current, owned, reviewed scan scope with matching revision, selected chunk IDs and real evidence SHA-256. Forged scope, hash, selection and revision remain rejected. |
| The saved candidate PDF dropped visible working space after its last calculation and PDF core fonts omitted Unicode mathematical minus signs. | PDF pagination and font encoding. | Renderer defect; mathematical content risk. | Working blocks now have a subtle outline that reserves their height. PDF-only text normalization maps U+2212 to printable ASCII minus. The saved two-page candidate and two-page marking PDFs were rasterized and visually checked. |

## Repair boundary

- Existing deterministic normalization only reconciles unambiguous representation details such as server-owned slot marks, point-allocation totals and missing optional marking notes. It does not create a mathematical answer or broaden the source.
- Final repair is limited to two isolated slots and four provider calls. An explicit grounding refusal targets its question and marking entry; a usable question with a failed marking entry targets marking only. Untouched slots are carried forward in memory byte-for-byte at the object level.
- Global structure, candidate-choice totals, unverified official formats, provenance, unsafe content, and unresolved or ambiguous answers remain blocking. A final deterministic gate runs after repair. There is no full-exam retry inside final repair.
- Provider token usage is logged by request and stage. Four user-authorized live development generation attempts consumed 121,191 input and 30,082 output tokens in total. The first was blocked by grounding, the second by interrupted marking completion, the third passed validation but hit the persistence trigger, and the fourth saved exam `067c11f1-d55e-4c7e-9059-b509cce699dc`. No further paid retry was made after that success. These are token counts, not a currency estimate.

## Saved development exam and PDF evidence

- The authenticated local teacher created, corrected, confirmed and approved a private Grade 11 Core Mathematics scan revision through the mock vision provider. The live exam-generation provider then produced a six-question, 20-mark quiz. Candidate and marking entries both total 20, with entry marks 4, 4, 3, 3, 3, 3. The checked answers include 15% of KSh 650 = KSh 97.50; `(16 + 8) ÷ 4 = 6`; `54 ÷ 9 × 3 = 18`; simultaneous equations yielding `x = 6, y = 3`; roots `2, 5`; and `3x + 11 = 26` yielding `x = 5`.
- Offline rendering from the **saved loopback development database record** produced `tmp/pdfs/scan-live-student.pdf` and `tmp/pdfs/scan-live-marking.pdf`, both two pages. The candidate PDF has working areas after all six questions; the marking PDF contains answers and no candidate response areas. Raster images were visually inspected after correcting the terminal working block and minus signs.
- The application download action remained behind its KES 100 entitlement; the local browser did not perform a payment and did not exercise an entitled download route. Thus this proves saved-document rendering, not a paid-download journey.
- Two percentage-discount questions in the live paper are distinct but repetitive. Teacher review remains appropriate. The synthetic worksheet was a local test fixture, not an official or production source.

## Remaining limit

Targeted repair retains valid slots within one generation request. A new browser submission still starts a new full generation; it does not resume a failed request from a durable per-slot checkpoint. The current teacher message explains the affected question and whether the failure concerns grounding, marking or provider connection. Production quality/cost sampling, entitled download, and migration deployment remain outside this local acceptance run.
