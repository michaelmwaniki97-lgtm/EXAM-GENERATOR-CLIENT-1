import assert from "node:assert/strict";
import test from "node:test";
import { incorrectIntegerEqualities, repeatedArithmeticScenario } from "./deterministic-quality.ts";
import { describeDeterministicQualityViolations } from "./semantic-quality.ts";

test("detects the isolated paper's repeated bottle-top scenario", () => {
  assert.equal(repeatedArithmeticScenario("A class collects 24 bottle tops on Monday and 18 on Tuesday. Write the addition sentence and find the total number of bottle tops collected.", "A class collects 24 bottle tops on Monday and 18 on Tuesday. How many bottle tops does the class collect altogether? Show your working."), true);
  assert.equal(repeatedArithmeticScenario("A class collects 24 bottle tops on Monday and 18 on Tuesday.", "A teacher has 56 pencils and gives 19 to learners."), false);
});

test("rejects wrong explicit arithmetic without guessing from prose", () => {
  assert.deepEqual(incorrectIntegerEqualities("Add tens: 2 + 1 = 4"), ["2 + 1 = 4"]);
  assert.deepEqual(incorrectIntegerEqualities("Add tens: 2 + 1 (carried) = 4"), ["2 + 1 (carried) = 4"]);
  assert.deepEqual(incorrectIntegerEqualities("2 + 1 + 1 = 4"), []);
  assert.deepEqual(incorrectIntegerEqualities("24 + 18 = 42"), []);
});

test("final deterministic check catches the observed marking error and repeated question", () => {
  const exam = { sections: [{ questions: [
    { slotId: "a", text: "A class collects 24 bottle tops on Monday and 18 on Tuesday. Write the addition sentence and find the total number of bottle tops collected.", marks: 3, type: "calculation", questionFamily: "structured_calculation" },
    { slotId: "b", text: "A class collects 24 bottle tops on Monday and 18 on Tuesday. How many bottle tops does the class collect altogether? Show your working.", marks: 3, type: "calculation", questionFamily: "short_computation" },
  ] }], marking_scheme: [{ slotId: "a", marking_notes: "Add tens: 2 + 1 = 4", numericalMethod: { finalAnswer: "42", methodSteps: [{ step: "2 + 1 = 4" }] } }] };
  assert.equal(describeDeterministicQualityViolations(exam).length, 2);
});
