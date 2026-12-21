import type { ExamBlueprint } from "./types.ts";

/** Only attribute a whole compulsory slot to one topic. Choice and shared slots
 * are reported separately because their topic allocation depends on the learner
 * or covers multiple topics and cannot be added to every topic without inflation. */
export function topicDistribution(blueprint: Pick<ExamBlueprint, "sections" | "questionSlots" | "topicAllocations">) {
  const actual = new Map(blueprint.topicAllocations.map(topic => [topic.curriculumId, 0]));
  const uncertain = new Set<string>();
  for (const slot of blueprint.questionSlots) {
    const section = blueprint.sections.find(item => item.id === slot.sectionId);
    const rule = section?.selectionRule ?? { kind: "ALL_COMPULSORY" as const };
    const required = rule.kind === "ALL_COMPULSORY" || (rule.kind === "ANSWER_SPECIFIC_PLUS_N_OF_M" && rule.requiredNodeIds.includes(slot.id));
    if (required && slot.curriculumTargetIds.length === 1 && actual.has(slot.curriculumTargetIds[0])) {
      const id = slot.curriculumTargetIds[0];
      actual.set(id, actual.get(id)! + slot.targetMarks);
    } else {
      for (const id of slot.curriculumTargetIds) uncertain.add(id);
    }
  }
  return { actual, uncertain };
}
