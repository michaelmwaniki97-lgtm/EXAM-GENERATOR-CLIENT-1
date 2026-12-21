# Assessment component source inventory

Last verified: 9 October 2026. This is an evidence inventory, not a second
runtime registry. The wizard's component list is derived from
`resolveApplicableAssessmentComponents` in `lib/assessment/rules.ts`, which in
turn uses the canonical server rule resolver.

## Active, complete KJSEA practice profiles

| System / level | Subject component | What is activated | Primary source | Effective year | Evidence boundary |
| --- | --- | --- | --- | --- | --- |
| KJSEA Grade 9 | 901/1, 901/2 English | paper identity, marks, duration, registered sections and language/literature families | KNEC, *KJSEA Regulations*, subject and paper-format schedules, <https://www.knec.ac.ke/wp-content/uploads/2026/02/KJSEA-REGULATIONS.pdf> | 2026 | School-generated practice only; not a KNEC-issued paper. |
| KJSEA Grade 9 | 902/1, 902/2 Kiswahili | paper identity, marks, duration, registered sections and language/literature families | Same KNEC regulations and schedules | 2026 | School-generated practice only. No prescribed-text claim is activated. |
| KJSEA Grade 9 | 903 Mathematics | 100 marks, 120 minutes, Section A 20 objective marks and Section B 80 marks | Same KNEC regulations and schedules | 2026 | The profile deliberately does not assert rules beyond the recorded structure. |
| KJSEA Grade 9 | 905/1, 905/2 Integrated Science; 907 Social Studies; 908 CRE | component identity, marks, duration and the recorded component-specific sections | Same KNEC regulations and schedules | 2026 | 905/2 is a written practical-skills profile. No apparatus, specimen, readings or safety procedure is fabricated. |

## KCSE-style school profiles with limited activation

The following can be selected only in the exact Form/subject/assessment
contexts enforced by the server. The KNEC timetable verifies component identity,
mode and duration. It does **not** supply a full question-paper specification in
the evidence reviewed here, so their activation state is `RESEARCH`: marks,
sections, counts, choice and set-text rules remain teacher-configured and are
not presented as official.

| System / subject | Components available | Primary source | Effective year |
| --- | --- | --- | --- |
| KCSE-style Mathematics Alt. A | 121/1, 121/2 | KNEC, *2026 KCSE Examination Timetable, Instructions and Guidelines*, `KNEC/TD/SE/KCSE/TT/26/005`, <https://www.knec.ac.ke/wp-content/uploads/2026/02/2026-KCSE-Timetable.pdf> | 2026 |
| KCSE-style English | 101/1, 101/2, 101/3 | Same KNEC timetable | 2026 |
| KCSE-style Kiswahili | 102/1, 102/2, 102/3 | Same KNEC timetable | 2026 |
| KCSE-style Chemistry | 233/1, 233/2, 233/3 Practical | Same KNEC timetable | 2026 |
| KCSE-style Biology | 231/1, 231/2, 231/3 Practical | Same KNEC timetable | 2026 |
| KCSE-style Physics | 232/1, 232/2, 232/3 Practical | Same KNEC timetable | 2026 |
| KCSE-style CRE | 313/1, 313/2 | Same KNEC timetable | 2026 |

## Intentionally blocked

- CBC/CBE Senior School, KPSEA, SBA, SNE and KCSE project/oral/performance
  components are not activated unless their exact grade, subject and component
  requirements have primary-source support.
- KCSE Computer Studies 451/3 is not added: the timetable identifies a project
  component, but the repository has no verified project-stage, resource,
  candidate-instruction and marking-rule profile.
- No 2026–2030 Senior School prescribed-text entry is activated. KICD's
  [CBC materials index](https://kicd.ac.ke/cbc-materials/) confirms a separate
  official materials/curriculum route, but that is not evidence of a
  component-specific prescribed-text rule.

## Architecture and limits

The current resource contract supports ordered, shared multi-resource
collections, candidate response surfaces, teacher-only/external materials and
stable references through editor and PDF projections. It only requires an
individual resource when a verified profile says it is required. No current
primary source in this inventory supports inventing a universal Biology,
Chemistry or Physics practical resource list.

The next safe expansion is to ingest a specific KNEC/KICD component regulation
or assessment guide with page-level requirements, then add one versioned
subject-component profile and its focused resource/marking tests.
