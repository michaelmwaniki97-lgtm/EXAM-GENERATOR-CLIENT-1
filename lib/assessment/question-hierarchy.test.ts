import test from "node:test";
import assert from "node:assert/strict";
import { resolveQuestionHierarchy, validateQuestionPartContent, type QuestionPartContract } from "./question-hierarchy.ts";

const sourceStyleParts: QuestionPartContract[] = [
  { id: "q1-a", label: "a", order: 1, marks: 2 },
  { id: "q1-b", label: "b", order: 2, marks: 3, selectionRule: { kind: "ANSWER_ANY_N", answerCount: 1 }, children: [
    { id: "q1-b-i", label: "i", order: 1, marks: 3 },
    { id: "q1-b-ii", label: "ii", order: 2, marks: 3 },
  ] },
];

test("nested subpart choice preserves printed and attainable marks at every depth", () => {
  const result = resolveQuestionHierarchy(sourceStyleParts);
  assert.deepEqual(result.errors, []);
  assert.deepEqual([result.printedMarks, result.attainableMarks], [8, 5]);
  assert.deepEqual([result.nodes[1].printedMarks, result.nodes[1].attainableMarks], [6, 3]);
  assert.deepEqual(result.nodes[1].children.map(part => [part.id, part.depth, part.required]), [["q1-b-i", 1, false], ["q1-b-ii", 1, false]]);
});

test("answer any two of three nested groups requires equal attainable marks", () => {
  const contract = Array.from({ length: 3 }, (_, index): QuestionPartContract => ({
    id: `part-${index + 1}`, label: String(index + 1), order: index + 1, children: [
      { id: `part-${index + 1}-a`, label: "a", order: 1, marks: 2 },
      { id: `part-${index + 1}-b`, label: "b", order: 2, marks: 3 },
    ],
  }));
  const result = resolveQuestionHierarchy(contract, { kind: "ANSWER_N_OF_M", answerCount: 2, candidateCount: 3 });
  assert.deepEqual(result.errors, []);
  assert.deepEqual([result.printedMarks, result.attainableMarks], [15, 10]);
  contract[2] = { ...contract[2], children: [contract[2].children![0], { id: "part-3-b", label: "b", order: 2, marks: 4 }] };
  assert.match(resolveQuestionHierarchy(contract, { kind: "ANSWER_N_OF_M", answerCount: 2, candidateCount: 3 }).errors.join(" "), /ambiguous candidate choice/);
});

test("subpart content and marking require every leaf with its exact marks", () => {
  const content = [
    { id: "q1-a", text: "Record the measured length in centimetres." },
    { id: "q1-b", text: "Use the observations to explain the pattern.", children: [
      { id: "q1-b-i", text: "Explain the first observation." },
      { id: "q1-b-ii", text: "Explain the second observation." },
    ] },
  ];
  const marking = [
    { id: "q1-a", answer: "12 cm", guidance: "Award one mark for 12 and one for cm.", marks: 2 },
    { id: "q1-b-i", answer: "The reading rises.", guidance: "Award the stated pattern and evidence.", marks: 3 },
    { id: "q1-b-ii", answer: "The reading falls.", guidance: "Award the stated pattern and evidence.", marks: 3 },
  ];
  assert.deepEqual(validateQuestionPartContent(sourceStyleParts, content, marking), []);
  assert.match(validateQuestionPartContent(sourceStyleParts, content, marking.slice(0, 2)).join(" "), /does not cover every leaf/);
  assert.match(validateQuestionPartContent(sourceStyleParts, content, [{ ...marking[0], marks: 1 }, ...marking.slice(1)]).join(" "), /wrong marks/);
});
