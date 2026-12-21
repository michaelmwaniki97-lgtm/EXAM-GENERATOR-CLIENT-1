import assert from "node:assert/strict";
import test from "node:test";
import { buildExamDocument } from "../exam-document/model.ts";
import { validateFinalStagedExam } from "./generate-exam.ts";
import { createOfflineProductionExam, offlineGrounding } from "./offline-production-pipeline.fixture.ts";
import { describeUnusableMarkingEntries, planFinalRepairs, repairStagedExamWithCompletion } from "./final-repair.ts";
import { safeMarkingFailureReason, type GenerateExamCoreParams } from "./generation-core.ts";

test("current scan grounding failure repairs only its question and marking", async () => {
  const { exam, blueprint, documentInput } = await createOfflineProductionExam();
  const rejected = structuredClone(exam);
  rejected.sections[0].questions[4].text = "Calculate the value of (14 + 23) ÷ 3, showing all steps.";
  rejected.marking_scheme[4].answer = "Cannot generate: division is not evidenced in the confirmed scan.";
  rejected.marking_scheme[4].marking_notes = "Insufficient evidence to support this question content. The teacher-confirmed scan shows only addition.";
  assert.deepEqual(planFinalRepairs(rejected, blueprint), [{ slotId: "slot-05", kind: "question_and_marking" }]);
  let calls = 0;
  const repaired = await repairStagedExamWithCompletion(rejected, { blueprint, topics: [], subjectName: "Mathematics", gradeName: "Grade 8", difficulty: "medium" } as GenerateExamCoreParams, async (messages) => {
    calls++;
    if (calls === 1) {
      assert.match(JSON.stringify(messages), /slot-05/);
      return JSON.stringify({ questions: [{ slotId: "slot-05", topic: "Grade 8 Mathematics Topic 5", text: "Calculate 2 + 3 and explain how you checked the total.", options: [], visual: null, selectedVisualId: null }] });
    }
    assert.match(JSON.stringify(messages), /Calculate 2 \+ 3/);
    return JSON.stringify({ answer: "2 + 3 = 5; recounting two objects and three objects gives five.", marking_notes: "Award the addition and a clear check.", allocations: [{ label: "Obtains 5 and explains a recount check", marks: 5 }] });
  });
  assert.equal(calls, 2);
  assert.equal(repaired.providerCalls, 2);
  assert.deepEqual(repaired.repairedSlots, ["slot-05"]);
  for (const index of [0, 1, 2, 3, 5]) {
    assert.deepEqual(repaired.exam.sections[0].questions[index], rejected.sections[0].questions[index]);
    assert.deepEqual(repaired.exam.marking_scheme[index], rejected.marking_scheme[index]);
  }
  assert.doesNotThrow(() => validateFinalStagedExam(repaired.exam, blueprint, offlineGrounding));
  for (const mode of ["student", "marking"] as const) {
    const document = buildExamDocument({ ...documentInput, content: { ...documentInput.content, sections: repaired.exam.sections }, markingContent: { entries: repaired.exam.marking_scheme } }, mode);
    assert.equal(document.totalMarks, blueprint.totalMarks);
  }
});

test("a marking fallback is repaired locally while the question and other entries stay fixed", async () => {
  const { exam, blueprint } = await createOfflineProductionExam();
  const rejected = structuredClone(exam);
  rejected.marking_scheme[2].answer = "Teacher review required.";
  rejected.marking_scheme[2].marking_notes = "Teacher review required: the automated marking content for this question could not be completed reliably.";
  assert.deepEqual(describeUnusableMarkingEntries(rejected), ["marking entry slot-03 has no usable model answer"]);
  assert.deepEqual(planFinalRepairs(rejected, blueprint), [{ slotId: "slot-03", kind: "marking_only" }]);
  let calls = 0;
  const repaired = await repairStagedExamWithCompletion(rejected, { blueprint, topics: [] } as GenerateExamCoreParams, async () => {
    calls++;
    return JSON.stringify({ answer: "(6 + 8 + 10) ÷ 3 = 8.", marking_notes: "Award the correct total, division, and result.", allocations: [{ label: "Totals 24 and divides by 3 to obtain 8", marks: 5 }] });
  });
  assert.equal(calls, 1);
  assert.deepEqual(repaired.exam.sections, rejected.sections);
  assert.deepEqual(repaired.exam.marking_scheme.filter(entry => entry.slotId !== "slot-03"), rejected.marking_scheme.filter(entry => entry.slotId !== "slot-03"));
  assert.doesNotThrow(() => validateFinalStagedExam(repaired.exam, blueprint, offlineGrounding));
});

test("multiple or global failures remain blocking without paid repair", async () => {
  const { exam, blueprint } = await createOfflineProductionExam();
  const rejected = structuredClone(exam);
  for (const entry of rejected.marking_scheme.slice(0, 3)) entry.answer = "Cannot generate: insufficient evidence.";
  assert.deepEqual(planFinalRepairs(rejected, blueprint), []);
  let calls = 0;
  const outcome = await repairStagedExamWithCompletion(rejected, { blueprint, topics: [] } as GenerateExamCoreParams, async () => { calls++; return "{}"; });
  assert.equal(calls, 0);
  assert.equal(outcome.exam, rejected);
});

test("provider DNS failure stops targeted repair and retains every valid entry", async () => {
  const { exam, blueprint } = await createOfflineProductionExam();
  const rejected = structuredClone(exam);
  for (const entry of rejected.marking_scheme.slice(1, 3)) {
    entry.answer = "Teacher review required.";
    entry.marking_notes = "Teacher review required: the automated marking content for this question could not be completed reliably.";
  }
  const transport = Object.assign(new Error("getaddrinfo ENOTFOUND api.anthropic.com"), { code: "ENOTFOUND" });
  assert.equal(safeMarkingFailureReason(transport), "provider_transport_failure");
  let calls = 0;
  const result = await repairStagedExamWithCompletion(rejected, { blueprint, topics: [] } as GenerateExamCoreParams, async () => { calls++; throw transport; });
  assert.equal(calls, 1);
  assert.equal(result.providerCalls, 1);
  assert.equal(result.interruptedReason, "provider_transport_failure");
  assert.deepEqual(result.exam, rejected);
  assert.deepEqual(result.repairedSlots, []);
});
