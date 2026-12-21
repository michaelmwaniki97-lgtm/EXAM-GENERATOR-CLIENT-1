# Assessment-engine traceability and handoff

Updated: 9 October 2026. Status reflects the real Client1 flow, not the
existence of isolated helpers.

| Requirement | Existing implementation reused | Current integration / coverage | Status |
| --- | --- | --- | --- |
| School-custom CAT, Midterm, End Term and Mock | Existing wizard, curriculum/RAG, blueprint and generation paths | Preserved as `SCHOOL_HEURISTIC`; normal marks/duration remain teacher-configured | COMPLETE |
| Component applicability | `resolveAssessmentRules` and canonical server validation | New `resolveApplicableAssessmentComponents` drives the existing wizard list; forged/wrong-context IDs are rejected server-side | COMPLETE |
| Combined paper + delivery identity | `OfficialComponent.paperCode`, `paperNumber`, component metadata | Added explicit `officialName` and `deliveryMode`; selector displays one option such as `Biology — Paper 3 (Practical)` | COMPLETE for activated registry entries |
| KJSEA Grade 9 components | KJSEA profile and blueprint definitions | 901/1, 901/2, 902/1, 902/2, 903, 905/1, 905/2, 907 and 908 resolve into fixed profiles; Mathematics 903 has enforced 100/120 and 20/80 structure | COMPLETE within recorded evidence bounds |
| KCSE-style components | KCSE component registry | Exact Form/subject/assessment applicability, combined practical Paper 3 identities and duration are selectable; unsupported marks/sections remain school-configured | PARTIAL |
| CBC/CBE Senior School, KPSEA, SBA and SNE national profiles | Curriculum availability data | No generic national component is surfaced without a verified profile | BLOCKED_BY_EVIDENCE |
| Recursive sections, slots and choice rules | `AssessmentNode`, blueprint types and validation | Immutable server blueprint persists selection rules and derives attainable marks | COMPLETE infrastructure |
| Claude Sonnet integration | `lib/ai/anthropic.ts`, `lib/ai/generate-exam.ts`, `lib/ai/generation-core.ts` | Server-compiled blueprint is projected into the existing Claude prompt; test asserts practical component/code/constraints reach it | COMPLETE offline |
| Textbook RAG and Scan-to-Exam evidence | Existing grounding, visual evidence and Scan-to-Exam resolver | Continued through the same generation parameters and final grounding guard; no provider/config change | COMPLETE offline |
| Practical task/resource model | Canonical `AssessmentResource` contract, rich stimuli and visual renderers | Ordered multi-resource collections, panels, shared references, response surfaces and six-resource regression test | COMPLETE infrastructure |
| Candidate/teacher separation | Resource contract and PDF projection | New `visibility: teacher` excludes confidential preparation material from candidate projection; marking projection retains it | COMPLETE offline |
| Practical-specific apparatus/specimens/readings | Resource contract only | No component profile asserts a generic list; profile-specific requirements await primary component guides | BLOCKED_BY_EVIDENCE |
| Marking / rubric consistency | Existing staged marking generation and final validation | Allowed marking models and exact slot marks validated before persistence | COMPLETE offline |
| Prescribed-text registry and selection | Existing textbook evidence, literature families | There is no versioned component/year prescribed-text selector yet; no text is claimed official | NOT_IMPLEMENTED |
| Editor, regeneration, Question Bank, provenance | Existing immutable blueprint, resource persistence and compatibility checks | Component/profile snapshot and resource contract survive those existing paths; no live post-change generation performed | PARTIAL |
| Candidate/marking PDFs | Existing React PDF document + shared resource projection | Candidate filters teacher-only resources; marking retains them; projection tests pass | COMPLETE offline |
| Accessibility variants | Resource accessibility metadata and visual descriptions | Metadata exists; component-specific variants have not been verified | PARTIAL |
| Browser wizard completion | Existing Create Exam route | Browser verification loaded 8-4-4 → Secondary → Forms 1–4 → Form 4 subjects. Chemistry then correctly reported no ready textbook and disabled continuation, so the assessment step could not be reached without adding data | PARTIAL (blocked by missing ready textbook, not class hydration) |

## Current vertical slice

Teacher selection is resolved as:

`system + grade/form + subject + assessment type + structure → one canonical component → immutable profile + blueprint → existing Claude Sonnet prompt → staged question and marking validation → existing persistence/editor/PDF/Question Bank paths`.

The selected component is not a second workflow and its paper number and delivery
mode are never separate choices. The same canonical server resolver used to
populate the wizard is used when the exam action rebuilds and validates the
selection.

## Evidence and activation boundary

See [the source inventory](ASSESSMENT_COMPONENT_SOURCE_INVENTORY.md) for the
official URLs actually accessed and the exact blocked areas. The complete KJSEA
profiles and KCSE identity/duration entries are deliberately distinct: a KCSE
identity/duration entry is not represented as a verified national paper
structure.

## Next priority

Obtain one primary KNEC/KICD component guide with page-level task, resource,
choice and marking requirements, then implement that single profile (including
any prescribed-text rule) and execute the existing browser flow after its class
data endpoint is available. No paid provider call is required for this work.
