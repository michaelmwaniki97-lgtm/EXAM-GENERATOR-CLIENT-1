import type { ExamQuestion, MarkingSchemeEntry } from "../ai/generation-core.ts";
import { validateQuestionResourceIntegrity } from "../assessment/resources.ts";
import { describeExplicitGroundingRejections } from "../ai/semantic-quality.ts";

export type BankVersionSnapshot = { question: ExamQuestion; marking: MarkingSchemeEntry; provenance: unknown; bankItemId: string; bankVersionId: string };
export function assertBankable(question: ExamQuestion, marking: MarkingSchemeEntry): void {
  if (question.slotId !== marking.slotId || question.number !== marking.number || question.marks !== marking.marks)
    throw new Error("Question and marking entry are not synchronized.");
  if (describeExplicitGroundingRejections({ sections: [{ questions: [question] }],
    marking_scheme: [marking] }).length)
    throw new Error("This question or marking entry reports insufficient source evidence. Correct it before approval or reuse.");
  const hasAnswer = Boolean(marking.answer?.trim() || marking.numericalMethod?.finalAnswer?.trim() ||
    marking.rubric?.length || marking.partMarking?.length || marking.allocations?.length ||
    (Number.isInteger(marking.correctOptionIndex) && marking.correctOptionIndex! >= 0 &&
      marking.correctOptionIndex! < (question.options?.length ?? 0)));
  if (!hasAnswer) throw new Error("Complete the marking answer or rubric before approval or reuse.");
  if (marking.allocations?.length && marking.allocations.reduce((sum, item) => sum + item.marks, 0) !== question.marks)
    throw new Error("Question and marking allocation totals are inconsistent.");
  const integrity = validateQuestionResourceIntegrity(question);
  if (integrity.errors.length) throw new Error(`Question resources are invalid: ${integrity.errors.join("; ")}`);
}
export function assertCompatible(input: { version: { gradeId: string; subjectId: string; curriculumIds: string[]; marks: number; family: string; assessmentProfileId?: string; assessmentProfileVersion?: string; componentId?: string | null; resourceIntent?: string }; slot: { gradeId: string; subjectId: string; curriculumIds: string[]; marks: number; family: string; assessmentProfileId?: string; assessmentProfileVersion?: string; componentId?: string | null; resourceIntent?: string } }) {
  const { version, slot } = input;
  if (version.gradeId !== slot.gradeId) throw new Error("Bank item grade is incompatible with this exam slot.");
  if (version.subjectId !== slot.subjectId) throw new Error("Bank item subject is incompatible with this exam slot.");
  if (version.marks !== slot.marks) throw new Error("Bank item marks are incompatible with this exam slot.");
  if (version.family !== slot.family) throw new Error("Bank item question family is incompatible with this exam slot.");
  if (!version.curriculumIds.some(id => slot.curriculumIds.includes(id))) throw new Error("Bank item curriculum scope is incompatible with this exam slot.");
  // Legacy snapshots have no profile fields and remain reusable under the original checks.
  if (version.assessmentProfileId && slot.assessmentProfileId && version.assessmentProfileId !== slot.assessmentProfileId) throw new Error("Bank item assessment profile is incompatible with this exam slot.");
  if (version.assessmentProfileVersion && slot.assessmentProfileVersion && version.assessmentProfileVersion !== slot.assessmentProfileVersion) throw new Error("Bank item assessment profile version is incompatible with this exam slot.");
  if (version.componentId !== undefined && slot.componentId !== undefined && version.componentId !== slot.componentId) throw new Error("Bank item component is incompatible with this exam slot.");
  if (version.resourceIntent && slot.resourceIntent && version.resourceIntent !== slot.resourceIntent) throw new Error("Bank item resource requirement is incompatible with this exam slot.");
}
export function immutableSnapshot(question: ExamQuestion, marking: MarkingSchemeEntry, provenance: unknown, bankItemId: string, bankVersionId: string): BankVersionSnapshot {
  assertBankable(question, marking);
  return structuredClone({ question, marking, provenance, bankItemId, bankVersionId });
}
