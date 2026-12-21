import type { AssessmentProfile, AssessmentProfileSection, ResponseDefinition } from "./profiles.ts";
import type { ExamBlueprint } from "../blueprint/types.ts";

export type McqApplicability = "REQUIRED" | "ALLOWED" | "PROHIBITED" | "UNVERIFIED";
export type McqEvidence = "VERIFIED_OFFICIAL" | "SCHOOL_DEFINED" | "OFFICIAL_UNVERIFIED";
export type McqContract = {
  applicability: McqApplicability;
  evidence: McqEvidence;
  profileId: string;
  profileVersion: string;
  effectiveFrom: string | null;
  sourceDate: string | null;
  assessmentSystem: AssessmentProfile["assessmentSystem"];
  curriculumSystem: AssessmentProfile["curriculumSystem"];
  level: string;
  subject: string;
  paperCode: string | null;
  sectionId: string | null;
  itemCount: number | null;
  sectionMarks: number | null;
  itemMarks: number | null;
  /** Four choices are a school generation convention, not a verified KNEC option count. */
  generationOptionCount: number | null;
  officialOptionCount: number | null;
  responseMedia: ResponseDefinition["media"] | null;
  sourceUrl: string | null;
  sourceReference: string | null;
};

function objectiveSection(section: AssessmentProfileSection): boolean {
  return section.allowedQuestionFamilies.includes("objective") || (section.fixedFamilyCounts?.objective ?? 0) > 0;
}

export function resolveMcqContracts(profile: AssessmentProfile): McqContract[] {
  const base = {
    profileId: profile.profileId,
    profileVersion: profile.profileVersion,
    effectiveFrom: profile.effectiveFrom,
    sourceDate: profile.authority.sourceDate,
    assessmentSystem: profile.assessmentSystem,
    curriculumSystem: profile.curriculumSystem,
    level: profile.level,
    subject: profile.subject,
    paperCode: profile.paper.paperCode,
    generationOptionCount: 4,
    officialOptionCount: null,
    sourceUrl: profile.authority.sourceUrl,
    sourceReference: profile.authority.reference,
  };
  if (profile.assessmentSystem === "KCSE_STYLE" || profile.ruleStatus === "UNKNOWN") {
    return [{ ...base, generationOptionCount: null, applicability: "UNVERIFIED", evidence: "OFFICIAL_UNVERIFIED", sectionId: null, itemCount: null, sectionMarks: null, itemMarks: null, responseMedia: null }];
  }
  const sections = profile.sections.filter(objectiveSection);
  if (!sections.length) {
    return [{ ...base, generationOptionCount: null, applicability: "PROHIBITED", evidence: profile.assessmentSystem === "KJSEA" ? "VERIFIED_OFFICIAL" : "SCHOOL_DEFINED", sectionId: null, itemCount: 0, sectionMarks: 0, itemMarks: null, responseMedia: null }];
  }
  return sections.map(section => {
    const count = section.fixedFamilyCounts?.objective ?? (section.allowedQuestionFamilies.length === 1 ? section.questionCount?.exact : undefined) ?? null;
    const itemMarks = count && section.marks !== null && section.marks % count === 0 ? section.marks / count : null;
    return {
      ...base,
      applicability: profile.assessmentSystem === "KJSEA" || profile.assessmentType === "kpsea_practice" ? "REQUIRED" : "ALLOWED",
      evidence: profile.assessmentSystem === "KJSEA" ? "VERIFIED_OFFICIAL" : "SCHOOL_DEFINED",
      sectionId: section.id,
      itemCount: count,
      sectionMarks: section.marks,
      itemMarks,
      responseMedia: section.response?.media ?? null,
    };
  });
}

export function describeMcqBlueprintViolations(blueprint: Pick<ExamBlueprint, "assessmentProfile" | "questionSlots" | "profileId" | "component">): string[] {
  const contracts = resolveMcqContracts(blueprint.assessmentProfile);
  const slots = blueprint.questionSlots.filter(slot => slot.questionFamily === "objective");
  const forbidden = contracts[0].applicability === "PROHIBITED" || contracts[0].applicability === "UNVERIFIED";
  if (forbidden && slots.length) return [`MCQs are ${contracts[0].applicability.toLowerCase()} for ${blueprint.profileId} (${blueprint.component?.paperCode ?? "school component"}); remove objective slots or select a verified MCQ profile.`];
  const violations: string[] = [];
  for (const contract of contracts) {
    if (!contract.sectionId) continue;
    const sectionSlots = slots.filter(slot => slot.sectionId === contract.sectionId);
    if (contract.itemCount !== null && sectionSlots.length !== contract.itemCount) violations.push(`MCQ section ${contract.sectionId} requires ${contract.itemCount} items; found ${sectionSlots.length}.`);
    if (contract.sectionMarks !== null && sectionSlots.reduce((sum, slot) => sum + slot.targetMarks, 0) !== contract.sectionMarks) violations.push(`MCQ section ${contract.sectionId} must total ${contract.sectionMarks} marks.`);
    if (contract.itemMarks !== null && sectionSlots.some(slot => slot.targetMarks !== contract.itemMarks)) violations.push(`MCQ section ${contract.sectionId} requires ${contract.itemMarks} mark(s) per item.`);
    if (contract.responseMedia !== null && sectionSlots.some(slot => slot.response.media !== contract.responseMedia)) violations.push(`MCQ section ${contract.sectionId} requires ${contract.responseMedia} response media.`);
    if (sectionSlots.some(slot => slot.markingRequirement.model !== "mcq_key")) violations.push(`MCQ section ${contract.sectionId} requires answer-key marking.`);
  }
  const sectionIds = new Set(contracts.map(contract => contract.sectionId));
  if (slots.some(slot => !sectionIds.has(slot.sectionId))) violations.push("An objective slot appears outside the configured MCQ sections.");
  return violations;
}
