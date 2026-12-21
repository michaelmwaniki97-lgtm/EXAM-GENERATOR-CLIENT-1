# Milestone 4B universal-subject reliability plan

Milestone 4A verifies paper architecture where public rules permit it. It does **not** establish that generated questions are accurate or that every configured subject has an authorized source. Milestone 4B should make those claims measurable without treating a passing synthetic provider fixture as academic review.

## Test population and evidence ledger

1. Freeze the 51-name local subject catalogue and the 151 grade-specific curriculum candidates from `ASSESSMENT_4A_CONFIGURED_COVERAGE_2026-10-13.csv`. Add a catalogue contract test so a newly configured subject cannot disappear from coverage reporting. For 25 catalogue-only names, require an explicit grade/official-design mapping before selecting a national profile.
2. For each actual grade-subject pair, record KICD design edition and URL, local import version, authorized textbook coverage by grade/strand/outcome, and language/response modality. A local JSON candidate or external URL is not sufficient proof of a live ready source. Do not run paid generation on uncovered pairs.
3. Record each national rule as `(authority, document edition, effective years, subject, component, section, response contract, marking contract, PDF contract)`. Keep `verified`, `school convention`, `historical`, `access restricted`, and `unknown` separate. Add expiry/review triggers when KNEC publishes a new circular or paper specification.

## Deterministic offline gate

1. Build every **supported** configuration's canonical blueprint from representative authorized curriculum fixtures, including multiple source grades, selected strands, excluded topics and a narrow scan-only source. Verify exact IDs and grade provenance in each slot.
2. For each verified component, exercise fixed counts, marks, duration, section order, allowed question families, objective keys, printed versus attainable totals, `ANSWER_ANY` selection, marking allocation, candidate/marking PDF consistency, editor reload and persistence mapping. Include a negative fixture for each gated component to prove it cannot be represented as an official paper.
3. Use deterministic mock provider outputs that vary meaningfully by slot and subject, including calculations, comprehension with actual passages, data tables, graphs, diagrams, essays, practical observations and language-specific tasks. Seed duplicate, ungrounded, wrong-key, wrong-units and incorrect-total cases; assert bounded slot-level repair preserves valid content and stops when the error is genuinely blocking.
4. Rasterize representative candidate and marking PDFs per response family and paper convention; visually inspect answer space, booklet/OMR distinction, page breaks, diagram association, Unicode, candidate choice and absence of answer space in schemes. Keep image baselines reviewable and tied to paper/profile versions.

## Human academic and paid-provider gate

1. Prepare a teacher-reviewed truth set across **all supported subjects**, grades, languages and paper families. Qualified teachers independently score source faithfulness, answer correctness, mathematical method/units, curriculum alignment, marking fairness, option plausibility, bias and age suitability. A second reviewer adjudicates disputed items. Record corrections without storing copyrighted source pages in public fixtures.
2. Only after offline fixtures and source authorization pass, run a small, explicitly budgeted provider pilot. Log provider/model/version, input/output tokens, price estimate, paid repair count, latency and question-level acceptance. Cap retries before the first call. Never retry a whole paper because one marking entry failed.
3. Repeat with a held-out source set and at least one real signed-in teacher journey per stage: school-written, KPSEA school practice, supported KJSEA written, Senior teacher-defined, and KCSE-style legacy mock. Require teacher review/authorization before export or paid actions and retain private scan/source protections.
4. Define release thresholds before measuring: zero unsafe grounding or authorization failures; zero wrong attainable totals or wrong MCQ keys in accepted papers; no unreconciled marking/PDF mismatch; teacher-rated academic correctness and adequacy targets set by the academic owner. Publish per-subject sample sizes and uncertainty rather than a single overall pass percentage.

## Exit and blocked modes

Promote a subject-component only when current official structure, renderer/response modality, source coverage, deterministic tests and teacher quality review all pass. KNEC CBA-portal projects, accessible KSL variants, 2026 KCSE historical-format conflict, KPSEA detailed item contracts, and Grade 12 summative specifications remain gated until their exact evidence is available. School-created assessments can proceed under explicit teacher choices without claiming those national formats.
