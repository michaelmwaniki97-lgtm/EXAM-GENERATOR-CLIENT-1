import assert from "node:assert/strict";
import test from "node:test";
import { offlineBlueprint, offlineGrounding } from "./offline-production-pipeline.fixture.ts";
import { generateQuestionContentWithCompletion, type ServerQuestionContent } from "./generation-core.ts";

const names = ["fraction parts", "garden perimeter", "mean score", "linear equation", "unit conversion", "fraction notation"];
const prompts = [
  "Find one half of eight counters and show the division.",
  "A rectangular garden is eight metres long and five metres wide. Calculate its perimeter.",
  "Three quiz scores are six, eight and ten. Calculate their mean.",
  "Solve the equation three times x plus five equals twenty.",
  "Convert a ribbon of two metres into centimetres.",
  "Write the fraction one quarter as a decimal number.",
];
function rows(ids: string[]) {
  return JSON.stringify({ questions: ids.map(id => {
    const index = Number(id.slice(-2)) - 1;
    return { slotId: id, text: prompts[index], topic: names[index], options: [], parts: [], selectedVisualId: null, visual: null };
  }) });
}

test("an interrupted batch resumes without regenerating accepted slots and assembles exact marks", async () => {
  const blueprint = offlineBlueprint();
  let saved: Record<string, ServerQuestionContent> = {};
  const input = { blueprint, topics: [], textbookContext: offlineGrounding, maxAttempts: 1 as const,
    onBatchAccepted: async ({ content }: { content: Record<string, ServerQuestionContent> }) => { saved = structuredClone(content); } };
  let firstCalls = 0;
  await assert.rejects(() => generateQuestionContentWithCompletion(input, async () => {
    firstCalls++;
    if (firstCalls === 1) return rows(["slot-01", "slot-02"]);
    throw new Error("synthetic network interruption");
  }), /synthetic network interruption/);
  assert.equal(firstCalls, 2);
  assert.deepEqual(Object.keys(saved), ["slot-01", "slot-02"]);
  let resumedCalls = 0;
  const assembled = await generateQuestionContentWithCompletion({ ...input, acceptedContent: saved }, async () => {
    resumedCalls++;
    return resumedCalls === 1 ? rows(["slot-03", "slot-04"]) : rows(["slot-05", "slot-06"]);
  });
  assert.equal(resumedCalls, 2, "the successful first batch is not sent again");
  assert.deepEqual(assembled.flatMap(section => section.questions.map(question => question.slotId)), blueprint.questionSlots.map(slot => slot.id));
  assert.equal(assembled.flatMap(section => section.questions).reduce((sum, question) => sum + question.marks, 0), 30);
  await assert.rejects(() => generateQuestionContentWithCompletion({ ...input, acceptedContent: { foreign: saved["slot-01"] } }, async () => rows([])), /fixed question slots/);
});
