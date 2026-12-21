import type { GroundingEvidence } from "../grounding/core.ts";
import { AI_ABUSE_LIMITS } from "./abuse-controls-core.ts";
import { describeExplicitGroundingRejections } from "./semantic-quality.ts";
import { describeSectionSourceViolations } from "../grounding/section-sufficiency.ts";
import {
  describeStructuralViolations,
  generateMarkingContentWithCompletion,
  generateQuestionContentWithCompletion,
  type Completion,
  type GenerateExamCoreParams,
  type GeneratedExam,
  type StagedGenerationTelemetry,
} from "./generation-core.ts";

export const MAX_FINAL_REPAIR_SLOTS = 2;
export const MAX_FINAL_REPAIR_PROVIDER_CALLS = AI_ABUSE_LIMITS.finalRepairProviderCalls;

export function describeUnusableMarkingEntries(exam: GeneratedExam): string[] {
  return exam.marking_scheme
    .filter(entry =>
      /\bteacher review required\b/i.test(entry.answer ?? "") ||
      /\bteacher review required: the automated marking content\b/i.test(entry.marking_notes) ||
      /\bteacher review required\b/i.test(entry.numericalMethod?.finalAnswer ?? "") ||
      entry.rubric?.some(criterion => /\bteacher review required\b/i.test(criterion.criterion))
    )
    .map(entry => `marking entry ${entry.slotId} has no usable model answer`);
}

export type FinalRepairPlan = { kind: "question_and_marking" | "marking_only"; slotId: string }[];

/** Only isolated slot failures are repairable. Global structure and marks stay blocking. */
export function planFinalRepairs(exam: GeneratedExam, blueprint: GenerateExamCoreParams["blueprint"], grounding?: GroundingEvidence): FinalRepairPlan {
  const structural = describeStructuralViolations(exam, blueprint);
  const groundingViolations = [...describeExplicitGroundingRejections(exam), ...describeSectionSourceViolations(exam, grounding)];
  const unusable = describeUnusableMarkingEntries(exam);
  const all = [...structural, ...groundingViolations, ...unusable];
  if (!all.length) return [];
  const slotIds = new Set(blueprint.questionSlots.map(slot => slot.id));
  const plan = new Map<string, "question_and_marking" | "marking_only">();
  for (const violation of all) {
    const slotId = [...slotIds].find(id => violation.includes(id));
    if (!slotId) return [];
    const questionScope = groundingViolations.includes(violation) || violation.startsWith(`${slotId} explicitly`);
    const markingScope = /^(?:marking entry|marking allocations|point-based marking entry|numerical marking entry|rubric marking entry|objective marking entry)/i.test(violation);
    if (!questionScope && !markingScope) return [];
    const desired = questionScope ? "question_and_marking" : "marking_only";
    if (desired === "question_and_marking" || !plan.has(slotId)) plan.set(slotId, desired);
  }
  if (plan.size > MAX_FINAL_REPAIR_SLOTS) return [];
  return [...plan].map(([slotId, kind]) => ({ slotId, kind }));
}

export async function repairStagedExamWithCompletion(
  exam: GeneratedExam,
  params: GenerateExamCoreParams,
  complete: Completion,
  telemetry?: StagedGenerationTelemetry,
): Promise<{ exam: GeneratedExam; repairedSlots: string[]; providerCalls: number; interruptedReason?: string }> {
  const plan = planFinalRepairs(exam, params.blueprint, params.grounding);
  if (!plan.length) return { exam, repairedSlots: [], providerCalls: 0 };
  let current = exam;
  let providerCalls = 0;
  const countedComplete: Completion = async (...args) => {
    providerCalls++;
    if (providerCalls > MAX_FINAL_REPAIR_PROVIDER_CALLS) throw new Error("Final repair provider budget exhausted.");
    return complete(...args);
  };
  const repairedSlots: string[] = [];
  for (const item of plan) {
    try {
      let sections = current.sections;
      if (item.kind === "question_and_marking") {
        sections = await generateQuestionContentWithCompletion({
          ...params,
          existingSections: current.sections,
          targetSlotIds: [item.slotId],
          avoidQuestions: current.sections.flatMap(section => section.questions).filter(question => question.slotId !== item.slotId).map(question => question.text),
          maxAttempts: 1,
        }, countedComplete, telemetry);
      }
      const entries = await generateMarkingContentWithCompletion({
        blueprint: params.blueprint,
        questions: sections,
        grounding: params.grounding as GroundingEvidence | undefined,
        multimodalVisualEvidence: params.multimodalVisualEvidence,
        targetSlotIds: [item.slotId],
        maxAttempts: 1,
        throwOnProviderTransportFailure: true,
      }, countedComplete, telemetry);
      if (describeUnusableMarkingEntries({ ...current, marking_scheme: entries }).length) return { exam: current, repairedSlots, providerCalls, interruptedReason: "marking_content_unusable" };
      current = { ...current, sections, marking_scheme: current.marking_scheme.map(entry => entry.slotId === item.slotId ? entries[0] : entry) };
      repairedSlots.push(item.slotId);
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      const interruptedReason = /\b(?:ECONNRESET|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|fetch failed)\b/i.test(message) || (error instanceof Error && error.cause && /\b(?:ECONNRESET|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|fetch failed)\b/i.test(String(error.cause))) ? "provider_transport_failure" : "targeted_repair_failed";
      return { exam: current, repairedSlots, providerCalls, interruptedReason };
    }
  }
  return { exam: current, repairedSlots, providerCalls };
}
