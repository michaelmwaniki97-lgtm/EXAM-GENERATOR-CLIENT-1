import type { ExamQuestion, MarkingSchemeEntry } from "../ai/generation-core.ts";
import type { ExamBlueprint } from "../blueprint/types.ts";
import { INVALID_STORED_CONTENT_MESSAGE, storedContentForDisplayOrThrow } from "../exam-editor/core.ts";
import { isSafeEducationalText } from "../assessment/rich-content.ts";
import type { SchoolBrandingSnapshot } from "../school-branding/core.ts";
import { planAnswerSpace, type AnswerSpacePlan } from "./answer-space.ts";
import { resolveQuestionHierarchy, validateQuestionPartContent, type QuestionPartContract, type QuestionPartContent } from "../assessment/question-hierarchy.ts";
import { describeExplicitGroundingRejections } from "../ai/semantic-quality.ts";

export const PRINT_LIMITS = { questions: 200, sections: 30, serializedCharacters: 1_000_000 } as const;
export const INCOMPLETE_STORED_MARKING_MESSAGE = "This exam has an unanswered or insufficiently grounded marking entry. Review and correct that question and its marking scheme before payment or PDF export.";

export type ExamDocumentKind = "student" | "marking";
export type ExamDocumentInput = {
  id: string; examType: string; marks: number; duration: number; term: string | null; year: number | null;
  school: string | null; content: unknown; markingContent?: unknown; branding?: SchoolBrandingSnapshot | null; badgeDataUri?: string | null;
};
export type ExamDocumentSection = {
  id: string; title: string; instructions: string[]; questions: ExamQuestion[];
  marks: number; markAuthority: "OFFICIAL_EXACT" | "GENERATION_FLEXIBLE" | "LEGACY";
  printedMarks?: number;
  displaySectionMarks: boolean;
};
export type ExamDocument = {
  id: string; kind: ExamDocumentKind; school: string | null; title: string; assessmentLabel: string;
  subject: string; grade: string; level: string; term: string | null; year: number | null;
  durationMinutes: number; totalMarks: number; component: string | null; paperCode: string | null;
  printedMarks?: number;
  schoolMcqAnswerSheet?: boolean;
  instructions: string[]; compactCandidateFields: boolean; authorityNotice: string | null;
  sections: ExamDocumentSection[]; markingEntries: MarkingSchemeEntry[]; branding: SchoolBrandingSnapshot | null; badgeDataUri: string | null;
  answerSpacePlans?: Record<string, AnswerSpacePlan>;
  partContracts?: Record<string, QuestionPartContract[]>;
  partAnswerSpacePlans?: Record<string, AnswerSpacePlan>;
  visualImages?: Record<string, import("./visual-assets.ts").PrintableVisualImage>;
};

function record(value: unknown): value is Record<string, unknown> { return !!value && typeof value === "object" && !Array.isArray(value); }
function cleanLine(value: string): string[] { return value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean); }
function blueprintFrom(meta: Record<string, unknown>): ExamBlueprint | null {
  const value = meta.blueprint;
  if (value === undefined) return null;
  if (!record(value) || !Number.isInteger(value.totalMarks) || !Number.isInteger(value.durationMinutes) || !Array.isArray(value.sections) || !Array.isArray(value.questionSlots) || !record(value.assessmentProfile) || !record(value.examStructure) || !isSafeEducationalText(value.examStructure.structureOrigin, 120) || !record(value.assessmentType) || !isSafeEducationalText(value.assessmentType.id, 120)) throw new Error(INVALID_STORED_CONTENT_MESSAGE);
  if (value.component !== null && value.component !== undefined && (!record(value.component) || !isSafeEducationalText(value.component.displayName, 500) || (value.component.paperCode !== null && value.component.paperCode !== undefined && !isSafeEducationalText(value.component.paperCode, 120)))) throw new Error(INVALID_STORED_CONTENT_MESSAGE);
  if (!record(value.assessmentProfile.paper) || (value.assessmentProfile.paper.paperCode !== null && value.assessmentProfile.paper.paperCode !== undefined && !isSafeEducationalText(value.assessmentProfile.paper.paperCode, 120)) || !["OFFICIAL_VERIFIED", "SCHOOL_HEURISTIC", "UNKNOWN"].includes(String(value.assessmentProfile.ruleStatus))) throw new Error(INVALID_STORED_CONTENT_MESSAGE);
  for (const section of value.sections) {
    if (!record(section) || !isSafeEducationalText(section.id, 120) || !Number.isInteger(section.targetMarks) || (section.printedMarks !== undefined && (!Number.isInteger(section.printedMarks) || Number(section.printedMarks) < Number(section.targetMarks))) || !["OFFICIAL_EXACT", "GENERATION_FLEXIBLE"].includes(String(section.markAuthority)) || !Array.isArray(section.instructions) || section.instructions.length > 20 || !section.instructions.every((instruction) => isSafeEducationalText(instruction, 500))) throw new Error(INVALID_STORED_CONTENT_MESSAGE);
  }
  for (const slot of value.questionSlots) {
    if (!record(slot) || !isSafeEducationalText(slot.id, 120) || !Number.isInteger(slot.targetMarks) || Number(slot.targetMarks) <= 0 || (slot.printedMarks !== undefined && (!Number.isInteger(slot.printedMarks) || Number(slot.printedMarks) < Number(slot.targetMarks)))) throw new Error(INVALID_STORED_CONTENT_MESSAGE);
  }
  return value as unknown as ExamBlueprint;
}
function text(meta: Record<string, unknown>, key: string, fallback: string): string { return typeof meta[key] === "string" && meta[key] ? String(meta[key]) : fallback; }

export function parseExamDocumentKind(searchParams: URLSearchParams): ExamDocumentKind {
  const values = searchParams.getAll("kind");
  if (values.length === 0) return "student";
  if (values.length !== 1 || (values[0] !== "student" && values[0] !== "marking")) throw new Error("Invalid document kind.");
  return values[0];
}

export function safePdfFilename(parts: Array<string | number | null | undefined>, marking = false): string {
  const base = parts.filter((part) => part !== null && part !== undefined && String(part).trim()).map((part) => String(part).normalize("NFKD").replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, " ").replace(/[^a-zA-Z0-9._ -]+/g, " ").trim().replace(/[ .]+/g, "_")).filter(Boolean).join("_").slice(0, marking ? 150 : 170) || "Exam";
  return `${base}${marking ? "_Marking_Scheme" : ""}.pdf`;
}

export function buildExamDocument(input: ExamDocumentInput, kind: ExamDocumentKind): ExamDocument {
  if (!isSafeEducationalText(input.id, 120) || !isSafeEducationalText(input.examType, 160) || !Number.isInteger(input.marks) || input.marks <= 0 || !Number.isInteger(input.duration) || input.duration <= 0 || (input.term !== null && !isSafeEducationalText(input.term, 120)) || (input.year !== null && !Number.isInteger(input.year)) || (input.school !== null && !isSafeEducationalText(input.school, 500))) throw new Error(INVALID_STORED_CONTENT_MESSAGE);
  let size = 0;
  try { size = JSON.stringify([input.content, input.markingContent]).length; } catch { throw new Error(INVALID_STORED_CONTENT_MESSAGE); }
  if (size > PRINT_LIMITS.serializedCharacters) throw new Error(INVALID_STORED_CONTENT_MESSAGE);
  const stored = storedContentForDisplayOrThrow(input.content, input.markingContent);
  if (stored.marking && describeExplicitGroundingRejections({
    sections: stored.exam.sections.map(section => ({ questions: section.questions.map(question => ({
      slotId: question.slotId ?? `number-${question.number}`, text: question.text,
      marks: question.marks, type: question.type ?? "", questionFamily: question.questionFamily ?? "",
      stimuli: question.stimuli, visual: question.visual,
    })) })),
    marking_scheme: stored.marking.entries,
  }).length) throw new Error(INCOMPLETE_STORED_MARKING_MESSAGE);
  if (stored.exam.sections.length > PRINT_LIMITS.sections) throw new Error(INVALID_STORED_CONTENT_MESSAGE);
  const questions = stored.exam.sections.flatMap((section) => section.questions);
  if (questions.length > PRINT_LIMITS.questions) throw new Error(INVALID_STORED_CONTENT_MESSAGE);
  const meta = stored.exam.meta;
  for (const key of ["subjectName", "gradeName", "level"] as const) if (meta[key] !== undefined && !isSafeEducationalText(meta[key], 500)) throw new Error(INVALID_STORED_CONTENT_MESSAGE);
  const blueprint = blueprintFrom(meta);
  if (blueprint) {
    const questionTotal = questions.reduce((sum, question) => sum + (question.printedMarks ?? question.marks), 0);
    const printedMarks = blueprint.printedMarks ?? blueprint.totalMarks;
    if (input.marks !== blueprint.totalMarks || questionTotal !== printedMarks || input.duration !== blueprint.durationMinutes) throw new Error(INVALID_STORED_CONTENT_MESSAGE);
    if (questions.some((question, index) => question.number !== index + 1)) throw new Error(INVALID_STORED_CONTENT_MESSAGE);
    if (blueprint.questionSlots.length) {
      const expected = new Map(blueprint.questionSlots.map((slot) => [slot.id, slot]));
      if (questions.length !== expected.size || questions.some((question, index) => question.slotId !== blueprint.questionSlots[index].id || expected.get(question.slotId)?.targetMarks !== question.marks || (expected.get(question.slotId)?.printedMarks ?? question.marks) !== (question.printedMarks ?? question.marks))) throw new Error(INVALID_STORED_CONTENT_MESSAGE);
      for (const [index, question] of questions.entries()) {
        const contract = blueprint.questionSlots[index].partContract;
        if (contract) {
          const summary = resolveQuestionHierarchy(contract);
          const entry = stored.marking?.entries[index];
          if (summary.errors.length || summary.attainableMarks !== question.marks || summary.printedMarks !== (question.printedMarks ?? question.marks) || (kind === "marking" && !entry?.partMarking) || validateQuestionPartContent(contract, question.parts ?? [], entry?.partMarking).length) throw new Error(INVALID_STORED_CONTENT_MESSAGE);
        } else if (question.parts?.length || stored.marking?.entries[index]?.partMarking?.length) throw new Error(INVALID_STORED_CONTENT_MESSAGE);
      }
    }
    if (blueprint.sections.length !== stored.exam.sections.length || blueprint.sections.some((section, index) => stored.exam.sections[index].id !== section.id || stored.exam.sections[index].questions.some((question) => question.sectionId !== undefined && question.sectionId !== section.id) || stored.exam.sections[index].questions.reduce((sum, question) => sum + (question.printedMarks ?? question.marks), 0) !== (section.printedMarks ?? section.targetMarks))) throw new Error(INVALID_STORED_CONTENT_MESSAGE);
  }
  const profile = blueprint?.assessmentProfile;
  const structure = blueprint?.examStructure.structureOrigin;
  const isKjsea = structure === "KJSEA_STYLE_PRACTICE";
  const isKcse = structure?.startsWith("KCSE_STYLE_") ?? false;
  const customized = meta.assessmentGenerationMode === "teacher_customized";
  const assessmentId = blueprint?.assessmentType.id;
  const authorityNotice = customized
    ? "Teacher-Customized Assessment. This is not an official KNEC-format examination."
    : assessmentId === "kpsea_practice"
    ? "School-generated KPSEA MCQ practice. Item count, four options and the practice answer sheet are school choices, not KNEC specifications."
    : isKjsea
    ? "School-generated KJSEA-style practice material. This paper is not issued or endorsed by KNEC."
    : isKcse ? "School-generated KCSE-style practice material. Component identity and duration may be verified; this paper is not issued or endorsed by KNEC." : null;
  const compactCandidateFields = assessmentId === "quiz" || assessmentId === "cat" || assessmentId === "assignment";
  const component = blueprint?.component?.displayName ?? null;
  const paperCode = blueprint?.component?.paperCode ?? profile?.paper.paperCode ?? null;
  const sections: ExamDocumentSection[] = stored.exam.sections.map((section, index) => {
    const canonical = blueprint?.sections[index];
    const marks = section.questions.reduce((sum, question) => sum + question.marks, 0);
    const authority = canonical?.markAuthority ?? "LEGACY";
    const visibleQuestions = kind === "student" ? section.questions.map(question => ({...question, ...(question.resources ? {resources:question.resources.filter(resource => resource.visibility !== "teacher")} : {}), markingResourceReferences:undefined})) : section.questions;
    return { id: section.id ?? canonical?.id ?? `section-${index + 1}`, title: section.title, instructions: canonical?.instructions ?? [], questions: visibleQuestions, marks: canonical?.targetMarks ?? marks, ...(canonical?.printedMarks ? { printedMarks: canonical.printedMarks } : {}), markAuthority: authority, displaySectionMarks: authority === "OFFICIAL_EXACT" || profile?.ruleStatus === "SCHOOL_HEURISTIC" || !blueprint };
  });
  if (kind === "marking") {
    if (!stored.marking || stored.marking.entries.length !== questions.length) throw new Error(INVALID_STORED_CONTENT_MESSAGE);
    const marksBySlot = new Map(questions.map((question) => [question.slotId || `number-${question.number}`, question.marks]));
    if (marksBySlot.size !== questions.length) throw new Error(INVALID_STORED_CONTENT_MESSAGE);
    for (const [index, entry] of stored.marking.entries.entries()) {
      const key = entry.slotId || `number-${entry.number}`; const marks = marksBySlot.get(key);
      if (marks === undefined || entry.marks !== marks || (entry.printedMarks ?? entry.marks) !== (questions[index].printedMarks ?? marks) || entry.number !== questions[index].number || key !== (questions[index].slotId || `number-${questions[index].number}`)) throw new Error(INVALID_STORED_CONTENT_MESSAGE);
      if (!entry.partMarking?.length && entry.allocations && entry.allocations.reduce((sum, allocation) => sum + allocation.marks, 0) !== marks) throw new Error(INVALID_STORED_CONTENT_MESSAGE);
    }
  }
  const subject = text(meta, "subjectName", "Subject"); const grade = text(meta, "gradeName", "Class");
  const title = typeof meta.paperTitle === "string" && meta.paperTitle.trim() && isSafeEducationalText(meta.paperTitle, 120) ? meta.paperTitle.trim() : `${input.examType}${paperCode ? ` — ${paperCode}` : ""}`;
  const answerSpacePlans = Object.fromEntries(questions.map((question, index) => [question.slotId || `number-${question.number}`, planAnswerSpace(question, blueprint?.questionSlots[index], {
    assessmentSystem: profile?.assessmentSystem,
    subject,
    paperCode,
  })]));
  const partContracts = Object.fromEntries((blueprint?.questionSlots ?? []).filter(slot => slot.partContract).map(slot => [slot.id, slot.partContract!]));
  const partAnswerSpacePlans: Record<string, AnswerSpacePlan> = {};
  function planParts(question: ExamQuestion, parts: readonly QuestionPartContent[], contract: readonly QuestionPartContract[], slotIndex: number) {
    parts.forEach((part, index) => {
      const expected = contract[index];
      if (expected.children?.length) planParts(question, part.children ?? [], expected.children, slotIndex);
      else partAnswerSpacePlans[`${question.slotId}:${part.id}`] = planAnswerSpace({ text: part.text, marks: expected.marks ?? 1, type: question.type, questionFamily: question.questionFamily, options: undefined }, blueprint?.questionSlots[slotIndex], { assessmentSystem: profile?.assessmentSystem, subject, paperCode });
    });
  }
  questions.forEach((question, index) => { if (question.parts && blueprint?.questionSlots[index]?.partContract) planParts(question, question.parts, blueprint.questionSlots[index].partContract!, index); });
  return {
    id: input.id, kind, school: input.school?.trim() || null, title, assessmentLabel: input.examType,
    subject, grade, level: text(meta, "level", ""), term: input.term, year: input.year,
    durationMinutes: blueprint?.durationMinutes ?? input.duration, totalMarks: blueprint?.totalMarks ?? input.marks, ...(blueprint?.printedMarks ? { printedMarks: blueprint.printedMarks } : {}),
    component, paperCode, schoolMcqAnswerSheet: profile?.profileId?.startsWith("school-mcq-") ?? false, instructions: isKjsea && kind === "student"
      ? [...cleanLine(stored.exam.instructions), "Record answers on the attached school practice response sheets. These are not KNEC personalized answer materials."]
      : cleanLine(stored.exam.instructions), compactCandidateFields,
    authorityNotice, sections, markingEntries: stored.marking?.entries ?? [], branding: input.branding?.enabled ? input.branding : null, badgeDataUri: input.badgeDataUri ?? null, answerSpacePlans, partContracts, partAnswerSpacePlans,
  };
}

export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60); const remainder = minutes % 60;
  if (!hours) return `${remainder} minutes`;
  return `${hours} hour${hours === 1 ? "" : "s"}${remainder ? ` ${remainder} minutes` : ""}`;
}
