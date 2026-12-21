import test from "node:test";
import assert from "node:assert/strict";
import { createOfflineProductionExam } from "./offline-production-pipeline.fixture.ts";
import { generateMarkingContentWithCompletion } from "./generation-core.ts";
import { scopedGroundingPrompt, type GroundingEvidence } from "../grounding/core.ts";
test("marking retains complete assigned multi-page evidence accepted by question generation", async () => {
  const { exam, blueprint } = await createOfflineProductionExam();
  const slot = blueprint.questionSlots[0];
  const evidence = [1, 2].map(page => ({ chunkId: `chunk-${page}`, documentId: "book", topicId: slot.curriculumTargetIds[0], pageStart: page, pageEnd: page, text: "Approved synthetic classroom evidence. ".repeat(55) }));
  const grounding = { version: 1, textbookId: "book", sources: [{ kind: "textbook", documentId: "book", revision: 1, sha256: "synthetic", embeddingIdentity: "synthetic", chunks: evidence.map(e => ({ id: e.chunkId, pageStart: e.pageStart, pageEnd: e.pageEnd, topicId: e.topicId })) }], scope: { topicIds: slot.curriculumTargetIds, confirmed: true, description: "Synthetic", exclusions: "" }, textbookEvidence: evidence, noteEvidence: [], sectionAssignments: [{ sectionId: slot.sectionId, chunkIds: evidence.map(e => e.chunkId), instructions: "" }] } as GroundingEvidence;
  assert.throws(() => scopedGroundingPrompt(grounding, slot.curriculumTargetIds, 4000, slot.sectionId, slot.id), /budget/);
  let calls = 0;
  const entries = await generateMarkingContentWithCompletion({ blueprint, questions: exam.sections, grounding, targetSlotIds: [slot.id], maxAttempts: 1 }, async messages => {
    calls++;
    const sent = JSON.stringify(messages);
    for (const chunk of evidence) assert.ok(sent.includes(chunk.chunkId));
    return JSON.stringify({ answer: "According to the graph, the score in session 4 is 8 marks.", marking_notes: "Award five marks for identifying session four and reading eight marks on the vertical axis.", allocations: [{ label: "Reads the fourth session score as eight marks", marks: slot.targetMarks }] });
  });
  assert.equal(calls, 1);
  assert.equal(entries.length, 1);
});

