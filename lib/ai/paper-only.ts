import type { ExamBlueprint } from "../blueprint/types.ts";
import type { GroundingEvidence } from "../grounding/core.ts";
import { describeSectionSourceViolations } from "../grounding/section-sufficiency.ts";
import { describeGroundingProvenanceViolations, describeStructuralViolations, type GeneratedExam, type TextbookGroundingContext } from "./generation-core.ts";
import { describeDeterministicQualityViolations, describeExplicitGroundingRejections, describeSemanticViolations } from "./semantic-quality.ts";

export function assessPaperWithoutMarking(exam: GeneratedExam, context: { blueprint: ExamBlueprint; textbookContext?: TextbookGroundingContext; grounding?: GroundingEvidence }): { hard: string[]; questionIssues: string[] } {
  const paper = { ...exam, marking_scheme: [] };
  const hard = [
    ...describeStructuralViolations(paper, context.blueprint, { skipMarking: true }),
    ...describeDeterministicQualityViolations(paper),
    ...describeGroundingProvenanceViolations(paper, context.textbookContext),
    ...describeExplicitGroundingRejections(paper),
    ...describeSectionSourceViolations(paper, context.grounding),
  ];
  return { hard: [...new Set(hard)], questionIssues: describeSemanticViolations(paper) };
}
