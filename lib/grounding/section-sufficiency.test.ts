import assert from "node:assert/strict";
import test from "node:test";
import type { ExamBlueprint } from "../blueprint/types.ts";
import type { GeneratedExam } from "../ai/generation-core.ts";
import type { GroundingEvidence } from "./core.ts";
import { assertSectionEvidenceSufficiency, describeSectionSourceViolations } from "./section-sufficiency.ts";
import { describeExplicitGroundingRejections } from "../ai/semantic-quality.ts";
import { TEACHER_SCAN_SCOPE_ID } from "../scan-to-exam/scope.ts";

const blueprint = {
  sections: [{ id: "objective", label: "Objective", targetMarks: 4, slotIds: ["q1"] }, { id: "written", label: "Written", targetMarks: 8, slotIds: ["q2"] }],
  questionSlots: [{ id: "q1", sectionId: "objective", curriculumTargetIds: ["plants"] }, { id: "q2", sectionId: "written", curriculumTargetIds: ["water"] }],
  topicAllocations: [{ curriculumId: "plants", displayName: "Plant growth" }, { curriculumId: "water", displayName: "Water cycle" }],
} as ExamBlueprint;
const first = "Plant growth depends on sunlight, healthy soil, suitable temperatures, nutrients and sufficient water. Leaves collect sunlight and roots absorb moisture from soil.";
const second = "Water evaporates from lakes and rivers, condenses into clouds, and falls as rain. The cycle replenishes streams and underground reserves.";
const grounding: GroundingEvidence = {
  version: 1, textbookId: "teacher_scan", scope: { topicIds: ["plants", "water"], description: "", exclusions: "", confirmed: true },
  sources: [{ kind: "teacher_scan", documentId: "session", revision: 2, sha256: "sha", embeddingIdentity: "teacher_scan", chunks: [{ id: "page-1", pageStart: 1, pageEnd: 1, topicId: "teacher_scan" }, { id: "page-2", pageStart: 2, pageEnd: 2, topicId: "teacher_scan" }] }],
  textbookEvidence: [], noteEvidence: [], teacherScanEvidence: [{ chunkId: "page-1", documentId: "session", topicId: "teacher_scan", pageStart: 1, pageEnd: 1, text: first }, { chunkId: "page-2", documentId: "session", topicId: "teacher_scan", pageStart: 2, pageEnd: 2, text: second }],
  sectionAssignments: [{ sectionId: "objective", chunkIds: ["page-1"], instructions: "" }, { sectionId: "written", chunkIds: ["page-2"], instructions: "" }],
};
function exam(questionText: string, answer: string): GeneratedExam {
  return { instructions: "", sections: [{ id: "objective", title: "Objective", questions: [{ slotId: "q1", sectionId: "objective", text: questionText } as GeneratedExam["sections"][number]["questions"][number]] }], marking_scheme: [{ slotId: "q1", number: 1, marks: 4, answer, marking_notes: "Award supported steps." }] };
}

test("section preflight uses content diversity, topic anchors, slots and marks rather than photo count", () => {
  assert.doesNotThrow(() => assertSectionEvidenceSufficiency(blueprint, grounding));
  const weak = { ...grounding, teacherScanEvidence: grounding.teacherScanEvidence!.map(item => item.chunkId === "page-2" ? { ...item, text: "Water. Water. Water." } : item) };
  assert.throws(() => assertSectionEvidenceSufficiency(blueprint, weak), /Written: approved source text.*8 marks/);
  const wrong = { ...grounding, teacherScanEvidence: grounding.teacherScanEvidence!.map(item => item.chunkId === "page-2" ? { ...item, text: "Cars buses trains roads engines wheels fuel drivers traffic transport vehicle" } : item) };
  assert.throws(() => assertSectionEvidenceSufficiency(blueprint, wrong), /Written: the assigned text does not show/);
});

test("synthetic scan scope does not require its placeholder words in substantive mathematics evidence", () => {
  const scanBlueprint = {
    sections: [{ id: "math", label: "Core mathematical skills", targetMarks: 20, slotIds: ["q1", "q2", "q3", "q4", "q5"] }],
    questionSlots: ["q1", "q2", "q3", "q4", "q5"].map(id => ({ id, sectionId: "math", targetMarks: 4, curriculumTargetIds: [TEACHER_SCAN_SCOPE_ID] })),
    topicAllocations: [{ curriculumId: TEACHER_SCAN_SCOPE_ID, displayName: "Reviewed scan evidence" }],
  } as ExamBlueprint;
  const scanGrounding: GroundingEvidence = {
    ...grounding,
    sources: [{ kind: "teacher_scan", documentId: "session", revision: 1, sha256: "sha", embeddingIdentity: "teacher_scan", chunks: [{ id: "math-page", pageStart: 1, pageEnd: 1, topicId: TEACHER_SCAN_SCOPE_ID }] }],
    teacherScanEvidence: [{ chunkId: "math-page", documentId: "session", topicId: TEACHER_SCAN_SCOPE_ID, pageStart: 1, pageEnd: 1,
      text: "A rectangular garden is eight metres long and five metres wide. Calculate its perimeter using twice the sum of length and width. Find the mean of six, eight and ten. Solve the equation three times x plus five equals twenty. Convert two and a half metres into centimetres. A triangle with base twelve and height seven has area forty two square units." }],
    sectionAssignments: [{ sectionId: "math", chunkIds: ["math-page"], instructions: "" }],
  };
  assert.doesNotThrow(() => assertSectionEvidenceSufficiency(scanBlueprint, scanGrounding));
  assert.throws(() => assertSectionEvidenceSufficiency(scanBlueprint, { ...scanGrounding, teacherScanEvidence: scanGrounding.teacherScanEvidence!.map(item => ({ ...item, text: "Math math math." })) }), /approved source text has only/);
});

test("final output rejects fabricated page citations and exclusive cross-section text", () => {
  assert.deepEqual(describeSectionSourceViolations(exam("What supports plant growth?", "Sunlight and nutrients."), grounding), []);
  assert.match(describeSectionSourceViolations(exam("Use textbook page 9 to answer.", "Sunlight."), grounding).join(" "), /q1 cites page 9/);
  assert.match(describeSectionSourceViolations(exam("What supports growth?", "Water evaporates from lakes and rivers, condenses into clouds, and falls as rain."), grounding).join(" "), /q1 repeats text assigned only to another section/);
  assert.match(describeExplicitGroundingRejections(exam("What supports growth?", "Cannot be generated because the reviewed source does not contain an answer.")).join(" "), /q1|marking entry/);
});

test("question-level page citations and answers cannot borrow another page in the same section", () => {
  const scoped: GroundingEvidence = { ...grounding, sectionAssignments: [
    { sectionId: "objective", chunkIds: ["page-1", "page-2"], questionSources: [{ slotId: "q1", chunkIds: ["page-1"] }], instructions: "" },
    { sectionId: "written", chunkIds: ["page-2"], instructions: "" },
  ] };
  assert.match(describeSectionSourceViolations(exam("Use page 2 to answer.", "Sunlight."), scoped).join(" "), /q1 cites page 2/);
  assert.match(describeSectionSourceViolations(exam("What supports growth?", "Water evaporates from lakes and rivers, condenses into clouds, and falls as rain."), scoped).join(" "), /q1 repeats text from a page assigned to another question/);
});
