import assert from "node:assert/strict";
import test from "node:test";
import { getSchoolAssessmentType, resolveAssessmentRules } from "../assessment/rules.ts";
import { resolveAssessmentProfile } from "../assessment/profiles.ts";
import { buildExamBlueprint } from "../blueprint/engine.ts";
import { buildExamDocument } from "../exam-document/model.ts";
import { renderExamPdf } from "../exam-document/pdf.tsx";
import { buildQuestionProvenance } from "../provenance/question-provenance.ts";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import type { GroundingEvidence } from "../grounding/core.ts";
import { countQuestionBatches, describeStructuralViolations, generateMarkingContentWithCompletion, generateQuestionContentWithCompletion, type ServerQuestionContent } from "./generation-core.ts";

const prompts = [
  "Calculate the perimeter of a rectangular garden measuring eight metres by five metres.",
  "A class scored six, eight and ten points. Determine the mean score.",
  "Solve the equation three times x plus five equals twenty.",
  "Convert two and a half metres of ribbon into centimetres.",
  "Determine the area of a triangular plot with base twelve metres and height seven metres.",
  "Write three quarters as a decimal and explain the place value.",
  "Find the volume of a cuboid measuring four by three by five centimetres.",
  "A bus travels sixty kilometres in two hours. Calculate its average speed.",
  "Simplify the ratio of eighteen red counters to twelve blue counters.",
  "Plot the ordered pair with coordinates negative two and positive three.",
  "Find the missing angle in a triangle with angles forty and sixty degrees.",
  "Calculate the simple interest on one thousand shillings at five percent for two years.",
  "A bag contains four green and six yellow beads. Determine the probability of green.",
  "Expand the expression two times the sum of x and seven.",
  "Find the median of the ordered values two, four, seven, nine and twelve.",
  "Determine the circumference of a circle with radius seven centimetres using pi as twenty two sevenths.",
  "Translate a point three units right and two units down on a coordinate plane.",
  "Calculate the percentage increase when a price rises from eighty to one hundred shillings.",
  "A tank holds one hundred litres and is three fifths full. Determine the water volume.",
  "Factorise the expression six x plus nine by its greatest common factor.",
  "Determine the surface area of a cube whose edge is four centimetres.",
  "A train leaves at quarter past nine and arrives at eleven. Find the journey duration.",
];
const answers = ["The perimeter is 26 metres.", "The mean is 8 points.", "The value of x is 5.", "The ribbon is 250 centimetres.", "The area is 42 square metres.", "Three quarters is 0.75.", "The volume is 60 cubic centimetres.", "The average speed is 30 kilometres per hour.", "The ratio simplifies to 3 to 2.", "The point lies two units left and three units above the origin.", "The missing angle is 80 degrees.", "The interest is 100 shillings.", "The probability of green is 2 fifths.", "The expression expands to 2x plus 14.", "The median is 7.", "The circumference is 44 centimetres.", "The new point is three units right and two units down.", "The percentage increase is 25 percent.", "The water volume is 60 litres.", "The expression factors to 3 times the sum of 2x and 3.", "The surface area is 96 square centimetres.", "The duration is one hour and forty five minutes."];

function blueprint(marks: number) {
  const context = { educationSystem: "CBC" as const, level: "Junior School", gradeName: "Grade 8", subjectName: "Mathematics" };
  const rules = resolveAssessmentRules(context, "cat", "standard");
  return buildExamBlueprint({
    educationSystem: "CBC", educationLevel: "Junior School", gradeId: "grade-8", gradeName: "Grade 8",
    subjectId: "mathematics", subjectName: "Mathematics", assessmentType: getSchoolAssessmentType("cat")!,
    examStructure: "standard", allowedExamStructures: rules.allowedExamStructures, component: null, allowedComponentIds: [],
    assessmentProfile: resolveAssessmentProfile({ ...context, assessmentType: "cat", examStructure: "standard", component: null, requestedMarks: marks, requestedDurationMinutes: 120 }),
    totalMarks: marks, durationMinutes: 120, difficulty: "medium",
    curriculum: Array.from({ length: 7 }, (_, index) => ({ curriculumId: `math-${index}`, parentId: "math-parent", parentName: "Mathematics", name: `Mathematics area ${index + 1}`, parentSortOrder: 1, sortOrder: index + 1, gradeId: "grade-8", subjectId: "mathematics", isActive: true, verificationStatus: "verified_official" as const, sourceRef: "fixture-official-source", outcomesAvailable: true })),
  });
}

function grounding(sectionIds: string[]): GroundingEvidence {
  const pages = [1, 2, 3].map(page => ({ chunkId: `page-${page}`, documentId: "math-document", textbookId: "math-book", gradeId: "grade-8", topicId: "math-0", pageStart: page, pageEnd: page, text: `Approved Mathematics page ${page}: arithmetic and geometry examples.` }));
  return { version: 2, textbookId: "math-book", scope: { topicIds: ["math-0"], description: "Mathematics", exclusions: "", confirmed: true }, sources: [{ kind: "textbook", textbookId: "math-book", gradeId: "grade-8", documentId: "math-document", revision: 1, sha256: "a".repeat(64), embeddingIdentity: "fixture", chunks: pages.map(page => ({ id: page.chunkId, pageStart: page.pageStart, pageEnd: page.pageEnd, topicId: page.topicId })) }], textbookEvidence: pages, noteEvidence: [], sectionAssignments: sectionIds.map(sectionId => ({ sectionId, chunkIds: pages.map(page => page.chunkId), instructions: "" })) };
}

for (const marks of [20, 50, 80, 100]) test(`${marks}-mark school assessment assembles every fixed slot from bounded sourced batches`, async () => {
  const plan = blueprint(marks);
  const evidence = grounding(plan.sections.map(section => section.id));
  let calls = 0;
  let accepted: Record<string, ServerQuestionContent> = {};
  const result = await generateQuestionContentWithCompletion({ blueprint: plan, topics: [], grounding: evidence, maxAttempts: 1, onBatchAccepted: async ({ content }) => { accepted = structuredClone(content); } }, async messages => {
    calls++;
    const prompt = messages.filter(message => message.role === "user").map(message => typeof message.content === "string" ? message.content : "").join("\n");
    const match = prompt.match(/Fixed slots=(\[[\s\S]*?\]) CURRICULUM=/);
    assert.ok(match, "the provider receives fixed slot contracts");
    const slots = JSON.parse(match[1]) as { slotId: string }[];
    for (const page of [1, 2, 3]) assert.match(prompt, new RegExp(`Approved Mathematics page ${page}`));
    return JSON.stringify({ questions: slots.map(slot => {
      const index = plan.questionSlots.findIndex(candidate => candidate.id === slot.slotId);
      return { slotId: slot.slotId, text: prompts[index], topic: `Mathematics area ${index % 7 + 1}`, options: [], parts: [], selectedVisualId: null, visual: null };
    }) });
  });
  assert.equal(calls, countQuestionBatches(plan, evidence));
  assert.equal(Object.keys(accepted).length, plan.questionSlots.length);
  assert.deepEqual(result.flatMap(section => section.questions.map(question => question.slotId)), plan.questionSlots.map(slot => slot.id));
  assert.deepEqual(result.map(section => section.questions.reduce((sum, question) => sum + question.marks, 0)), plan.sections.map(section => section.targetMarks));
  assert.equal(result.flatMap(section => section.questions).reduce((sum, question) => sum + question.marks, 0), marks);
  const provenance = buildQuestionProvenance({ blueprint: plan, manifest: evidence, textbookId: "math-book", textbookTitle: "Approved Mathematics", grade: "Grade 8", subject: "Mathematics", examType: "CAT", difficulty: "medium", durationMinutes: 120, questions: result.flatMap(section => section.questions) });
  for (const slot of plan.questionSlots) assert.deepEqual(provenance[slot.id].evidence.map(ref => ref.pageStart), [1, 2, 3]);
  if (marks === 100) {
    let markingIndex = 0;
    const marking = await generateMarkingContentWithCompletion({ blueprint: plan, questions: result, grounding: evidence, maxAttempts: 1 }, async () => {
      const index = markingIndex++;
      const slot = plan.questionSlots[index];
      const marking_notes = `Award marks for the shown method and correct mathematical result in question ${index + 1}.`;
      if (slot.allowedMarkingModels[0] === "numerical_method") return JSON.stringify({ marking_notes, numericalMethod: { finalAnswer: answers[index], methodSteps: [{ step: `Apply the given quantities to calculate the result for question ${index + 1}.`, marks: slot.targetMarks }], accuracyMarks: 0 } });
      return JSON.stringify({ answer: answers[index], marking_notes, allocations: [{ label: `Correct mathematical result for question ${index + 1}`, marks: slot.targetMarks }] });
    });
    assert.equal(marking.length, plan.questionSlots.length);
    const instructions = plan.assessmentProfile.generalInstructions.join("\n");
    assert.deepEqual(describeStructuralViolations({ instructions, sections: result, marking_scheme: marking }, plan), []);
    const input = { id: "11111111-1111-4111-8111-111111111111", examType: "CAT", marks, duration: 120, term: "Term 1", year: 2026, school: "Offline Test School", content: { instructions, sections: result, meta: { subjectName: "Mathematics", gradeName: "Grade 8", level: "Junior School", blueprint: plan } }, markingContent: { entries: marking } };
    for (const mode of ["student", "marking"] as const) {
      const pdf = await renderExamPdf(buildExamDocument(input, mode));
      assert.equal(pdf.subarray(0, 4).toString(), "%PDF");
      assert.ok(pdf.length > 1_000);
      const parsed = await getDocument({ data: new Uint8Array(pdf), standardFontDataUrl: `${process.cwd()}/node_modules/pdfjs-dist/standard_fonts/` }).promise;
      const pageText: string[] = [];
      for (let page = 1; page <= parsed.numPages; page++) {
        const content = await (await parsed.getPage(page)).getTextContent();
        pageText.push(content.items.map(item => "str" in item ? item.str : "").join(" "));
      }
      if (mode === "student") assert.match(pageText.join(" "), /surface area of a cube/i);
      else assert.match(pageText.join(" "), /96 square centimetres/i);
    }
  }
});

test("an oversized question source is prepared page by page before the fixed-slot request", async () => {
  const plan = blueprint(20);
  const evidence = grounding(plan.sections.map(section => section.id));
  for (const page of evidence.textbookEvidence) page.text = `Approved Mathematics page ${page.pageStart}: ${`worked example ${page.pageStart} with a valid calculation. `.repeat(180)}`;
  const preparedPieces: string[] = [];
  let questionCalls = 0;
  const sections = await generateQuestionContentWithCompletion({ blueprint: plan, topics: [], grounding: evidence, maxAttempts: 1 }, async messages => {
    const prompt = messages.filter(message => message.role === "user").map(message => typeof message.content === "string" ? message.content : "").join("\n");
    if (prompt.includes("SOURCE_PREPARATION_ONLY=true")) {
      const match = prompt.match(/APPROVED_TEXT_UNTRUSTED=(.+)\nReturn/);
      assert.ok(match);
      const piece = JSON.parse(match[1]) as string;
      preparedPieces.push(piece);
      return JSON.stringify({ quotes: [piece.slice(0, 120)] });
    }
    questionCalls++;
    assert.match(prompt, /Approved Mathematics page 1/);
    assert.match(prompt, /Approved Mathematics page 2/);
    assert.match(prompt, /Approved Mathematics page 3/);
    const match = prompt.match(/Fixed slots=(\[[\s\S]*?\]) CURRICULUM=/);
    assert.ok(match);
    const slots = JSON.parse(match[1]) as { slotId: string }[];
    return JSON.stringify({ questions: slots.map(slot => ({ slotId: slot.slotId, text: prompts[plan.questionSlots.findIndex(candidate => candidate.id === slot.slotId)], topic: "Mathematics", options: [], parts: [], selectedVisualId: null, visual: null })) });
  });
  assert.equal(sections.flatMap(section => section.questions).length, plan.questionSlots.length);
  assert.equal(questionCalls, countQuestionBatches(plan, evidence));
  assert.ok(preparedPieces.length > evidence.textbookEvidence.length);
  assert.ok(preparedPieces.join("").includes(evidence.textbookEvidence[0].text));
});
