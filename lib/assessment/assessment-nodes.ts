import type { SelectionRule } from "./profiles.ts";

export type AssessmentNodeKind = "component" | "section" | "question_group" | "question" | "subquestion";
export type AssessmentNodeMarks = { mode: "direct"; attainableMarks: number } | { mode: "derived" } | { mode: "absent" };
export type AssessmentNode = {
  id: string; parentId: string | null; kind: AssessmentNodeKind; order: number; marks: AssessmentNodeMarks;
  questionFamily?: string; responseMedia?: string; selectionRule?: SelectionRule; resourceIds?: readonly string[];
  curriculumIds?: readonly string[]; blueprintSlotId?: string; markingRequirement?: string; evidenceRefs?: readonly string[];
};

export function validateAssessmentNodes(nodes: readonly AssessmentNode[]): string[] {
  const errors: string[] = []; const byId = new Map(nodes.map(node => [node.id, node]));
  if (byId.size !== nodes.length) errors.push("assessment nodes must have unique IDs");
  for (const node of nodes) {
    if (!node.id || (node.parentId !== null && !byId.has(node.parentId))) errors.push(`node ${node.id} has an unknown parent`);
    if (node.parentId === node.id) errors.push(`node ${node.id} cannot parent itself`);
    if (node.marks.mode === "direct" && (!Number.isInteger(node.marks.attainableMarks) || node.marks.attainableMarks < 0)) errors.push(`node ${node.id} has invalid direct marks`);
  }
  for (const node of nodes) { const seen = new Set<string>(); let current: AssessmentNode | undefined = node; while (current?.parentId) { if (seen.has(current.parentId)) { errors.push(`assessment hierarchy cycle at ${node.id}`); break; } seen.add(current.parentId); current = byId.get(current.parentId); } }
  const children = new Map<string, AssessmentNode[]>(); for (const node of nodes) if (node.parentId) children.set(node.parentId, [...(children.get(node.parentId) ?? []), node]);
  for (const node of nodes) if (node.marks.mode === "derived") { const childMarks = (children.get(node.id) ?? []).reduce((sum, child) => sum + (child.marks.mode === "direct" ? child.marks.attainableMarks : 0), 0); if (!children.get(node.id)?.length || childMarks < 0) errors.push(`derived node ${node.id} must have children`); }
  return errors;
}

export function selectionAttainableMarks(rule: SelectionRule, candidateMarks: readonly number[], requiredMarks = 0): number | null {
  if (candidateMarks.some(marks => !Number.isInteger(marks) || marks <= 0)) return null;
  if (rule.kind === "ALL_COMPULSORY") return candidateMarks.reduce((sum, marks) => sum + marks, 0);
  if (rule.kind === "ANSWER_N_OF_M" && candidateMarks.length !== rule.candidateCount) return null;
  if (rule.kind === "ANSWER_SPECIFIC_PLUS_N_OF_M" && (candidateMarks.length !== rule.candidateCount || !Number.isInteger(requiredMarks) || requiredMarks <= 0)) return null;
  if (rule.kind === "ANSWER_N_OF_M" || rule.kind === "ANSWER_ANY_N" || rule.kind === "ANSWER_SPECIFIC_PLUS_N_OF_M") {
    if (rule.answerCount < 1 || rule.answerCount > candidateMarks.length || new Set(candidateMarks).size !== 1) return null;
    return (rule.kind === "ANSWER_SPECIFIC_PLUS_N_OF_M" ? requiredMarks : 0) + rule.answerCount * candidateMarks[0];
  }
  return null; // Nested or conditional choices need a grouped graph; a flat mark list is insufficient.
}
