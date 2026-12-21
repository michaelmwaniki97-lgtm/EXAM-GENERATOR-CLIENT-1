import assert from "node:assert/strict";
import test from "node:test";
import { validateTeacherPracticalTask } from "./practical-task.ts";

const practical = { teacherCustomized: true, practical: true, reviewedScan: false };

test("teacher-defined practical needs a concrete candidate task before generation", () => {
  assert.match(validateTeacherPracticalTask({ ...practical, candidateTask: "" }) ?? "", /concrete candidate-facing task/);
  assert.match(validateTeacherPracticalTask({ ...practical, candidateTask: "Please generate a practical assessment." }) ?? "", /concrete candidate-facing task/);
  assert.equal(validateTeacherPracticalTask({ ...practical, candidateTask: "Measure the temperature of water at one-minute intervals and record the results in a table." }), null);
});

test("practical task preflight retains reviewed scan and rejects unsafe or oversized text", () => {
  assert.equal(validateTeacherPracticalTask({ ...practical, reviewedScan: true, candidateTask: undefined }), null);
  assert.equal(validateTeacherPracticalTask({ ...practical, practical: false, candidateTask: undefined }), null);
  assert.match(validateTeacherPracticalTask({ ...practical, candidateTask: "Measure and record values. <script>alert(1)</script>" }) ?? "", /safe plain text/);
  assert.match(validateTeacherPracticalTask({ ...practical, candidateTask: "Measure and record the temperature. ".repeat(100) }) ?? "", /2,000 characters/);
});
