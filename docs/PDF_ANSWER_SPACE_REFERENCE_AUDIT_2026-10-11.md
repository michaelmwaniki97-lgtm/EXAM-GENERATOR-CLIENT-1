# Kenyan paper answer-space audit — 2026-10-11

All files inspected here were already under `tmp/assessment-style-reference/`. No reference original was modified or downloaded. Page numbers below are PDF pages. These are observations for school-generated print defaults, not claims that a fixed number of lines is prescribed by KNEC.

| Local reference | Pages inspected | Candidate response convention | Renderer implication |
| --- | --- | --- | --- |
| `kcse/.../Mathematics/2024/Question-papers/2024-KCSE-MATHS-P1-TEACHER_CO_KE.pdf` | 1–3 | Instructions require working in spaces below each question. Three-mark items occupy large **unruled** gaps; two questions on page 2, three on page 3. | KCSE-style Maths 121/1 calculations use broad open working blocks and keep question with block. |
| `kcse/.../Mathematics/2024/Question-papers/2024-KCSE-MATHS-P2-TEACHER_CO_KE.pdf` | 9, 13, 18 | Plotting and geometry questions place a large, dense grid directly beside the question; later parts follow that grid. | Maths 121/2 plotting uses a dense grid near its question. A drawing requested *on the grid* uses grid, not plain blank space. |
| `kcse/.../Biology/2024/Question-papers/2024-KCSE-BIOLOGY-P2-TEACHER_CO_KE.pdf` | 1 | Candidates write directly on dotted lines. Naming has one line; three-mark suggestions have three; an explanation can have an additional line. | KCSE-style Biology 231/2 uses ruled short-response lines with space for explanatory text. |
| `kcse/.../Physics/2024/Question-papers/2024-KCSE-PHYSICS-P2-TEACHER_CO_KE.pdf` | 9 (printed page 10) | Figure and its questions stay together. Written answers have lines; a sketch prompt has a large **blank** area rather than graph paper. | Physics sketches use blank response area unless a grid is explicitly required. |
| `kcse/.../English/2022/Question-papers/2022-KCSE-English-Paper-3-Teacher_co_ke.pdf` | 1–3 | Instructions say essays are written in this question paper. Page 2 lists three 20-mark essays; subsequent pages are almost entirely ruled lines. | KCSE-style English 101/3 20-mark essays receive several pages of ruled space, flowing without clipping. |
| `school/rebuild/actual-exams/Grade-6-KPSEA/{Mathematics,English}/2026/question-paper.pdf` | 1–2 each | These are **school trial** papers with two-column multiple choice layouts and no working space on the question pages. The inspected pages do not identify a separate answer sheet. | Multiple choice items receive no candidate writing blocks. No OMR or official KPSEA answer-sheet rule is inferred from these trials. |
| `school/rebuild/actual-exams/Grade-9-KJSEA/Mathematics/2026/question-paper.pdf` | 2–4 | This is a **school prediction** paper: multiple choice Section A has no answer spaces; structured Section B has smaller open, unruled gaps below 1–5 mark maths parts. | KJSEA-style school Maths structured responses get shorter working blocks than KCSE 121/1; objective items get none. |
| `school/rebuild/actual-exams/Grade-9-KJSEA/English/2026/question-paper.pdf` | 2 | This school Paper 1 uses multiple choice comprehension, no written-answer lines on this page. | Its objective items get no writing blocks. This does not establish the layout of KJSEA English Paper 2. |
| `school/rebuild/actual-exams/Grade-8/Integrated-Science/2026/question-paper.pdf` | 1–3 | KNEC school-based assessment instructs learners to answer in the spaces provided. Figures appear adjacent to subquestions. A one-mark identification has one line; a two-mark explanation has two lines. | CBC school science uses concise ruled responses and keeps the source figure with its question. |
| `kcse/.../Geography/2024/Question-papers/2024-KCSE-GEOGRAPHY-P2-TEACHER_CO_KE.pdf` | 1–2 | Instructions say responses go in spaces after question 10. Local file has only five PDF pages although the instructions say twenty printed pages. | **Excluded from spacing rules** because the local copy is incomplete. Consolidated end-of-paper response pages require a complete reference before claiming parity. |

No inspected paper explicitly directed candidates to a separate answer booklet. The renderer honors an explicit `answer_booklet` or `omr` response medium by omitting in-paper answer space; the local samples do not justify assigning that medium to other components.

Later source reconciliation: the [KNEC 2025 KPSEA/KJSEA user guide](https://www.knec.ac.ke/wp-content/uploads/2026/02/KPSEA-KJSEA-USER-GUIDE-1.pdf), §§11.4–11.5, separately establishes personalized OMR for KPSEA MCQs and OMR plus personalized answer sheets for KJSEA MCQ/structured responses. This national response convention is distinct from the local school prediction/trial papers above. Client1 now records OMR/answer-sheet media for registered KJSEA profile sections and suppresses in-paper answer areas for those sections; it does not generate KNEC-personalized forms.

## Generated comparison files

- `tmp/pdfs/reference-informed-kcse-math.pdf`: two A4 pages; large unruled blocks similar to the 121/1 sample.
- `tmp/pdfs/reference-informed-kcse-grid.pdf`: one A4 page; question and dense graph response surface together, similar to 121/2 plotting pages.
- `tmp/pdfs/reference-informed-kcse-essay.pdf`: four A4 pages; ruled response area across pages, similar to 101/3 essay pages.
- `tmp/pdfs/reference-informed-grade8-student.pdf`: three A4 pages; source graph and its response stay together, calculations use open working space.
- `tmp/pdfs/reference-informed-grade8-marking.pdf`: two A4 pages; no candidate answer surfaces.

The comparison PDFs are synthetic school-generated fixtures using local test questions. They do not reproduce or redistribute reference-paper questions.
