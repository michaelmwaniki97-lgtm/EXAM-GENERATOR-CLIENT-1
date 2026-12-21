import { strict as assert } from "node:assert";
import { test } from "node:test";
import { topicDistribution } from "./topic-distribution.ts";
import type { ExamBlueprint } from "./types.ts";

test("actual topic marks reflect assigned slots rather than target estimates", () => {
  const blueprint = { topicAllocations: [{ curriculumId: "probability", targetMarks: 16 }, { curriculumId: "real", targetMarks: 11 }], sections: [{ id: "a" }], questionSlots: [
    ...[4, 3, 3].map(targetMarks => ({ sectionId: "a", curriculumTargetIds: ["probability"], targetMarks })),
    ...[3, 9].map(targetMarks => ({ sectionId: "a", curriculumTargetIds: ["real"], targetMarks })),
  ] } as unknown as ExamBlueprint;
  const result = topicDistribution(blueprint);
  assert.equal(result.actual.get("probability"), 10);
  assert.equal(result.actual.get("real"), 12);
});

test("shared and optional marks are not added to multiple topic totals", () => {
  const blueprint = { topicAllocations: [{ curriculumId: "a" }, { curriculumId: "b" }], sections: [{ id: "s", selectionRule: { kind: "ANSWER_N_OF_M", answerCount: 1, candidateCount: 2 } }], questionSlots: [
    { id: "1", sectionId: "s", curriculumTargetIds: ["a", "b"], targetMarks: 10 },
    { id: "2", sectionId: "s", curriculumTargetIds: ["a"], targetMarks: 10 },
  ] } as unknown as ExamBlueprint;
  const result = topicDistribution(blueprint);
  assert.equal(result.actual.get("a"), 0);
  assert.equal(result.actual.get("b"), 0);
  assert.deepEqual([...result.uncertain].sort(), ["a", "b"]);
});
