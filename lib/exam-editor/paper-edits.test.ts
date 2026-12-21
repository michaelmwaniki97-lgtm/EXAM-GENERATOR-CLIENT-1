import test from "node:test";
import assert from "node:assert/strict";
import { createOfflineProductionExam } from "../ai/offline-production-pipeline.fixture.ts";
import { applyPaperEdits, flattenPaperParts } from "./paper-edits.ts";
import { assessPaperWithoutMarking } from "../ai/paper-only.ts";

test("paper edits preserve sources, record manual history, and enforce locks", async () => {
  const { documentInput } = await createOfflineProductionExam();
  const exam = structuredClone(documentInput.content) as import("./core.ts").StoredExamContent;
  const slot = exam.sections[0].questions[0].slotId;
  exam.meta.questionProvenance = { [slot]: { lifecycle: "generated", history: [], attempt: 1 } };
  const edits = exam.sections.flatMap(s => s.questions.map(q => ({ slotId: q.slotId, text: q.text, options: q.options })));
  edits[0].text += " Show your working.";
  const next = applyPaperEdits(exam, edits);
  assert.equal((next.meta.questionProvenance as any)[slot].lifecycle, "manually_edited");
  assert.deepEqual(next.sections[0].questions[0].resources, exam.sections[0].questions[0].resources);
  (exam.meta.questionProvenance as any)[slot].lifecycle = "locked";
  assert.throws(() => applyPaperEdits(exam, edits), /Locked/);
});

test("nested content is validated before marking and individual parts remain editable", async () => {
  const { exam, blueprint } = await createOfflineProductionExam();
  const slot = blueprint.questionSlots[0];
  slot.partContract = [{ id: "a", label: "a", order: 1, marks: slot.targetMarks }];
  const q = exam.sections[0].questions[0];
  q.parts = [{ id: "a", text: "Calculate the required result." }];
  const stored = { instructions: exam.instructions, sections: exam.sections, meta: { blueprint } };
  const edits = stored.sections.flatMap(s => s.questions.map(q => ({ slotId: q.slotId, text: q.text, options: q.options, ...(q.parts ? { parts: flattenPaperParts(q.parts) } : {}) })));
  edits[0].parts![0].text = "Calculate the perimeter and show your working.";
  assert.equal(applyPaperEdits(stored, edits).sections[0].questions[0].parts![0].text, edits[0].parts![0].text);
  for (const parts of [[], [{ id: "wrong", text: "Calculate the perimeter." }], [{ id: "a", text: "x".repeat(8001) }]]) {
    q.parts = parts;
    assert.ok(assessPaperWithoutMarking(exam, { blueprint }).hard.some(x => /part/.test(x)));
  }
});
