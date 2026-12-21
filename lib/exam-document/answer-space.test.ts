import test from "node:test";
import assert from "node:assert/strict";
import { planAnswerSpace } from "./answer-space.ts";

const base = { text: "Explain the result.", marks: 2, type: "structured", questionFamily: "short_response" };

test("Grade 8 school science follows observed one-line and two-line written answers", () => {
  const context = { assessmentSystem: "SCHOOL_CUSTOM", subject: "Integrated Science" };
  assert.deepEqual(planAnswerSpace({ ...base, text: "Identify the curve.", marks: 1 }, undefined, context), { kind: "ruled", lines: 1, height: 0 });
  assert.deepEqual(planAnswerSpace(base, undefined, context), { kind: "ruled", lines: 2, height: 0 });
});

test("KCSE Biology uses short ruled responses, while KCSE Maths uses broad unruled working", () => {
  const biology = { assessmentSystem: "KCSE_STYLE", subject: "Biology", paperCode: "231/2" };
  const maths = { assessmentSystem: "KCSE_STYLE", subject: "Mathematics", paperCode: "121/1" };
  assert.deepEqual(planAnswerSpace({ ...base, text: "Name the organelle.", marks: 1 }, undefined, biology), { kind: "ruled", lines: 1, height: 0 });
  assert.deepEqual(planAnswerSpace(base, undefined, biology), { kind: "ruled", lines: 3, height: 0 });
  const kcseWorking = planAnswerSpace({ ...base, text: "Solve the equation.", marks: 3 }, undefined, maths);
  assert.equal(kcseWorking.kind, "working");
  assert.equal(kcseWorking.height, 175);
  const cbcWorking = planAnswerSpace({ ...base, text: "Solve the equation.", marks: 3 }, undefined, { assessmentSystem: "KJSEA", subject: "Mathematics", paperCode: "903" });
  assert.equal(cbcWorking.kind, "working");
  assert.ok(cbcWorking.height < kcseWorking.height);
});

test("KCSE English Paper 3 essays have multiple pages of ruled answer area", () => {
  const essay = planAnswerSpace({ ...base, text: "Write an imaginative composition.", marks: 20, questionFamily: "creative_composition" }, undefined, { assessmentSystem: "KCSE_STYLE", subject: "English", paperCode: "101/3" });
  assert.deepEqual(essay, { kind: "extended", lines: 110, height: 0 });
  const cbcEssay = planAnswerSpace({ ...base, text: "Write a composition.", marks: 20, questionFamily: "creative_composition" }, undefined, { assessmentSystem: "KJSEA", subject: "English", paperCode: "901/2" });
  assert.ok(cbcEssay.lines < essay.lines);
});

test("objective and separate response media do not receive candidate space", () => {
  const objective = { ...base, type: "objective", options: ["A", "B", "C", "D"] };
  assert.equal(planAnswerSpace(objective, undefined, { assessmentSystem: "KPSEA", subject: "Mathematics" }).kind, "none");
  assert.equal(planAnswerSpace(base, { questionFamily: "short_response", response: { media: "answer_booklet" }, resourceRequirement: { intent: "none", required: false } }).kind, "none");
  assert.equal(planAnswerSpace(base, { questionFamily: "short_response", response: { media: "answer_sheet" }, resourceRequirement: { intent: "none", required: false } }).kind, "none");
  assert.equal(planAnswerSpace(base, { questionFamily: "short_response", response: { media: "omr" }, resourceRequirement: { intent: "none", required: false } }).kind, "none");
});

test("plotting and diagram response surfaces use the response requirement", () => {
  assert.equal(planAnswerSpace({ ...base, text: "Draw a conclusion from the results." }).kind, "ruled");
  assert.equal(planAnswerSpace(base, { questionFamily: "short_response", response: { media: "graph_drawing" }, resourceRequirement: { intent: "plotting", required: true } }).kind, "grid");
  assert.equal(planAnswerSpace({ ...base, text: "Draw and label a diagram." }).kind, "blank");
});
