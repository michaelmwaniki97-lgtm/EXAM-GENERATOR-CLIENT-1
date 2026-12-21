import type { SelectionRule } from "./profiles.ts";

export type OfferedQuestion = { id: string; marks: number };
export type CandidateChoiceSummary = {
  printedMarks: number;
  attainableMarks: number;
  offeredQuestionIds: readonly string[];
  requiredQuestionIds: readonly string[];
  answerCount: number;
};

/** A section can be generated only when its printed offers have unambiguous integer marks. */
export function planUniformSectionChoice(rule: SelectionRule, attainableMarks: number, exactQuestionCount: number | undefined): { offeredCount: number; marksPerQuestion: number; printedMarks: number } | null {
  if (!Number.isInteger(attainableMarks) || attainableMarks < 1 || !Number.isInteger(exactQuestionCount) || !exactQuestionCount || exactQuestionCount < 1) return null;
  let offeredCount: number;
  let answerCount: number;
  if (rule.kind === "ANSWER_N_OF_M") {
    offeredCount = rule.candidateCount;
    answerCount = rule.answerCount;
  } else if (rule.kind === "ANSWER_ANY_N") {
    offeredCount = exactQuestionCount;
    answerCount = rule.answerCount;
  } else if (rule.kind === "ANSWER_SPECIFIC_PLUS_N_OF_M") {
    offeredCount = rule.requiredNodeIds.length + rule.candidateCount;
    answerCount = rule.requiredNodeIds.length + rule.answerCount;
  } else return null;
  if (offeredCount !== exactQuestionCount || answerCount < 1 || answerCount > offeredCount || attainableMarks % answerCount !== 0) return null;
  const marksPerQuestion = attainableMarks / answerCount;
  if (marksPerQuestion < 1) return null;
  return { offeredCount, marksPerQuestion, printedMarks: offeredCount * marksPerQuestion };
}

export function candidateChoiceInstruction(rule: SelectionRule, questions: readonly { id: string; number: number }[]): string | null {
  if (!questions.length) return null;
  const offered = questions.map(item => `Question ${item.number}`).join(", ");
  if (rule.kind === "ANSWER_N_OF_M" || rule.kind === "ANSWER_ANY_N") return `Answer any ${rule.answerCount} of: ${offered}.`;
  if (rule.kind === "ANSWER_SPECIFIC_PLUS_N_OF_M") {
    const required = new Set(rule.requiredNodeIds);
    const requiredNumbers = questions.filter(item => required.has(item.id)).map(item => `Question ${item.number}`);
    const optionalNumbers = questions.filter(item => !required.has(item.id)).map(item => `Question ${item.number}`);
    if (requiredNumbers.length !== required.size || optionalNumbers.length !== rule.candidateCount) return null;
    return `Answer ${requiredNumbers.join(" and ")}, then answer any ${rule.answerCount} of: ${optionalNumbers.join(", ")}.`;
  }
  return null;
}

/** Reject a choice whose attainable total depends on which option is taken. */
export function summarizeCandidateChoice(rule: SelectionRule, offered: readonly OfferedQuestion[]): CandidateChoiceSummary | null {
  if (!offered.length || new Set(offered.map(item => item.id)).size !== offered.length || offered.some(item => !Number.isInteger(item.marks) || item.marks <= 0)) return null;
  const printedMarks = offered.reduce((sum, item) => sum + item.marks, 0);
  if (rule.kind === "ALL_COMPULSORY") return { printedMarks, attainableMarks: printedMarks, offeredQuestionIds: offered.map(item => item.id), requiredQuestionIds: offered.map(item => item.id), answerCount: offered.length };
  if (rule.kind === "ANSWER_N_OF_M" || rule.kind === "ANSWER_ANY_N") {
    if (rule.kind === "ANSWER_N_OF_M" && rule.candidateCount !== offered.length) return null;
    if (rule.answerCount < 1 || rule.answerCount > offered.length || new Set(offered.map(item => item.marks)).size !== 1) return null;
    return { printedMarks, attainableMarks: offered[0].marks * rule.answerCount, offeredQuestionIds: offered.map(item => item.id), requiredQuestionIds: [], answerCount: rule.answerCount };
  }
  if (rule.kind === "ANSWER_SPECIFIC_PLUS_N_OF_M") {
    const required = new Set(rule.requiredNodeIds);
    if (required.size !== rule.requiredNodeIds.length || ![...required].every(id => offered.some(item => item.id === id))) return null;
    const elective = offered.filter(item => !required.has(item.id));
    if (elective.length !== rule.candidateCount || rule.answerCount < 1 || rule.answerCount > elective.length || new Set(elective.map(item => item.marks)).size !== 1) return null;
    return { printedMarks, attainableMarks: offered.filter(item => required.has(item.id)).reduce((sum, item) => sum + item.marks, 0) + elective[0].marks * rule.answerCount, offeredQuestionIds: offered.map(item => item.id), requiredQuestionIds: rule.requiredNodeIds, answerCount: required.size + rule.answerCount };
  }
  return null; // Nested/conditional groups need their own graph and cannot be inferred from a flat list.
}

export function validateCandidateAnswers(rule: SelectionRule, offered: readonly OfferedQuestion[], selectedIds: readonly string[]): boolean {
  const summary = summarizeCandidateChoice(rule, offered);
  if (!summary || new Set(selectedIds).size !== selectedIds.length || selectedIds.length !== summary.answerCount) return false;
  const available = new Set(summary.offeredQuestionIds);
  const selected = new Set(selectedIds);
  return selectedIds.every(id => available.has(id)) && summary.requiredQuestionIds.every(id => selected.has(id));
}
