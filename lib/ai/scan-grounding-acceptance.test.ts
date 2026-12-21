import assert from "node:assert/strict";
import test from "node:test";
import { FinalExamValidationError, validateFinalStagedExam } from "./generate-exam.ts";
import { createOfflineProductionExam, offlineGrounding } from "./offline-production-pipeline.fixture.ts";
import { describeExplicitGroundingRejections } from "./semantic-quality.ts";

function exam(question: string, marking: string) {
  return {
    sections: [{ questions: [{ slotId: "slot-01-01", text: question, marks: 5, type: "calculation", questionFamily: "short_computation" }] }],
    marking_scheme: [{ slotId: "slot-01-01", marking_notes: marking, numericalMethod: { finalAnswer: marking, methodSteps: [] } }],
  };
}

test("fractions evidence cannot save an algebra question whose marking declares insufficient evidence", () => {
  const violations = describeExplicitGroundingRejections(exam(
    "Write and simplify an algebraic expression involving y.",
    "Insufficient evidence to support marking this question. The teacher scan covers fractions, not algebra.",
  ));
  assert.deepEqual(violations, ["marking entry slot-01-01 explicitly reports unsupported or insufficiently grounded content"]);
});

test("a supported fractions question and substantive marking remain acceptable", () => {
  assert.deepEqual(describeExplicitGroundingRejections(exam(
    "Calculate 2/7 + 3/7.",
    "Award 3 marks for adding the numerators and 2 marks for retaining denominator 7; final answer 5/7.",
  )), []);
});

test("marking guidance about unsupported alternative answers is not a source refusal", () => {
  assert.deepEqual(describeExplicitGroundingRejections(exam(
    "Evaluate (24 + 12) ÷ 6.",
    "The answer is 6. Award the bracket step first; do not award marks for unsupported alternative answers without working.",
  )), []);
  assert.deepEqual(describeExplicitGroundingRejections(exam(
    "Evaluate (24 + 12) ÷ 6.",
    "This question is unsupported by the confirmed scope.",
  )), ["marking entry slot-01-01 explicitly reports unsupported or insufficiently grounded content"]);
});

test("the final server-side acceptance gate rejects explicit insufficient-grounding marking before persistence", async () => {
  const { exam: generated, blueprint } = await createOfflineProductionExam();
  generated.marking_scheme[0].marking_notes = "Insufficient evidence to support marking this question.";
  assert.throws(
    () => validateFinalStagedExam(generated, blueprint, offlineGrounding),
    (error) => error instanceof FinalExamValidationError && error.diagnostics.categories.includes("grounding_validation"),
  );
});
