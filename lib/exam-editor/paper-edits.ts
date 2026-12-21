import type { StoredExamContent } from "./core.ts";
import { isSafeEducationalText } from "../assessment/rich-content.ts";
import { assembleQuestionPartContent, type QuestionPartContent } from "../assessment/question-hierarchy.ts";
import { markManualEdit } from "../provenance/question-provenance.ts";

export type PaperEdit = { slotId: string; text: string; options?: string[]; parts?: Array<{ id: string; text: string }> };
export function flattenPaperParts(parts: readonly QuestionPartContent[] = []): Array<{ id: string; text: string }> {
  return parts.flatMap(part => [{ id: part.id, text: part.text }, ...flattenPaperParts(part.children)]);
}
export function applyPaperEdits(exam: StoredExamContent, edits: PaperEdit[]): StoredExamContent {
  const questions = exam.sections.flatMap(section => section.questions);
  const bySlot = new Map(edits.map(edit => [edit.slotId, edit]));
  if (bySlot.size !== questions.length || edits.length !== questions.length || questions.some(question => !bySlot.has(question.slotId))) throw new Error("Review every question before saving.");
  const changed = new Set<string>();
  const states = exam.meta.questionProvenance as Record<string, { lifecycle?: string }> | undefined;
  const sections = exam.sections.map(section => ({ ...section, questions: section.questions.map(question => {
    const edit = bySlot.get(question.slotId)!;
    if (!isSafeEducationalText(edit.text, 8000) || (question.options ? !Array.isArray(edit.options) || edit.options.length !== question.options.length || edit.options.some(option => !isSafeEducationalText(option, 1000)) : edit.options !== undefined)) throw new Error(`Question ${question.number} has incomplete or unsafe text or options.`);
    const contract = exam.meta.blueprint?.questionSlots.find(slot => slot.id === question.slotId)?.partContract;
    if (!contract && edit.parts?.length) throw new Error("Unexpected question parts.");
    const parts = contract ? assembleQuestionPartContent(contract, edit.parts ?? flattenPaperParts(question.parts)) : undefined;
    const next = { ...question, text: edit.text.trim(), ...(question.options ? { options: edit.options!.map(option => option.trim()) } : {}), ...(contract ? { parts } : {}) };
    if (JSON.stringify(next) !== JSON.stringify(question)) {
      if (states?.[question.slotId]?.lifecycle === "locked") throw new Error("Locked questions cannot be edited. Unlock the question first.");
      changed.add(question.slotId);
    }
    return next;
  }) }));
  return { ...exam, sections, meta: { ...exam.meta, ...(exam.meta.questionProvenance ? { questionProvenance: markManualEdit(exam.meta.questionProvenance, [...changed]) } : {}) } };
}

