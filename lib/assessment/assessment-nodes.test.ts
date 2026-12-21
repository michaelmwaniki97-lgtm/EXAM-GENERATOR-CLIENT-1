import assert from "node:assert/strict";
import test from "node:test";
import { selectionAttainableMarks, validateAssessmentNodes } from "./assessment-nodes.ts";

test("recursive nodes reject cycles and keep direct marks separate from derived parents", () => {
  const nodes = [
    { id: "component", parentId: null, kind: "component" as const, order: 0, marks: { mode: "derived" as const } },
    { id: "section", parentId: "component", kind: "section" as const, order: 1, marks: { mode: "derived" as const } },
    { id: "q", parentId: "section", kind: "question" as const, order: 1, marks: { mode: "direct" as const, attainableMarks: 2 } },
  ];
  assert.deepEqual(validateAssessmentNodes(nodes), []);
  assert.match(validateAssessmentNodes([{ ...nodes[0], parentId: "q" }, ...nodes.slice(1)]).join(" "), /cycle/);
});

test("selection routes calculate candidate-attainable marks without confusing MCQ options", () => {
  assert.equal(selectionAttainableMarks({ kind: "ALL_COMPULSORY" }, [2, 3]), 5);
  assert.equal(selectionAttainableMarks({ kind: "ANSWER_N_OF_M", answerCount: 2, candidateCount: 3 }, [5, 5, 5]), 10);
  assert.equal(selectionAttainableMarks({ kind: "ANSWER_N_OF_M", answerCount: 2, candidateCount: 3 }, [2, 5, 4]), null);
  assert.equal(selectionAttainableMarks({ kind: "ANSWER_N_OF_M", answerCount: 2, candidateCount: 3 }, [5, 5]), null);
});
