import { isSafeEducationalText } from "./rich-content.ts";
import {
  candidateSchoolTask,
  describeSchoolAssessorTask,
  scoreSchoolAssessorTask,
  type SchoolAssessorScore,
  type SchoolAssessorTask,
} from "./school-assessor.ts";
import {
  describeLaboratoryPracticalContract,
  projectLaboratoryPracticalContract,
  type LaboratoryPracticalContract,
} from "./practical-contract.ts";

export type CompetencyMethod = Lowercase<SchoolAssessorTask["category"]>;
export type CbcStage = "lower_primary" | "upper_primary" | "junior_school" | "senior_school";
export type CurriculumProvenance = {
  strandId: string;
  subStrandId: string;
  sourceGrade: number;
  sourceGradeId: string;
  sourceRef: string | null;
  verificationStatus: "verified_official" | "textbook_verified_kicd_pending" | "unverified";
};
export type CompetencyOutcome = {
  id: string;
  text: string;
  curriculum: CurriculumProvenance;
};
export type EvidenceRequirement = {
  id: string;
  label: string;
  medium: "written_record" | "recording_table" | "artifact" | "photo" | "video" | "audio" | "observation_note" | "portfolio_entry";
  criterionIds: string[];
  collector: "learner" | "teacher";
  optional?: boolean;
};
/** Supplied by the authenticated, grade-specific teacher configuration. */
export type CompetencyTaskAuthorization = {
  grade: number;
  learningAreaId: string;
  learningAreaName: string;
  outcomes: readonly CompetencyOutcome[];
  methods: readonly CompetencyMethod[];
};

/**
 * A teacher-defined CBC/CBE school task. National tasks need a separately
 * verified component profile and are deliberately outside this contract.
 * The authorized curriculum list must come from the teacher's current,
 * server-validated selection, never from the submitted task itself.
 */
export type CompetencyTask = {
  version: 1;
  source: "teacher_defined";
  educationSystem: "CBC";
  grade: number;
  stage: CbcStage;
  learningAreaId: string;
  learningAreaName: string;
  method: CompetencyMethod;
  outcomes: CompetencyOutcome[];
  competencies: Array<{ id: string; description: string }>;
  assessment: SchoolAssessorTask;
  evidenceRequirements: EvidenceRequirement[];
  laboratory: LaboratoryPracticalContract | null;
};

const ID = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/;
const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const METHODS = new Set<CompetencyMethod>([
  "investigation", "experiment", "project", "demonstration",
  "performance", "observation", "portfolio",
]);
const MEDIA = new Set<EvidenceRequirement["medium"]>([
  "written_record", "recording_table", "artifact", "photo", "video",
  "audio", "observation_note", "portfolio_entry",
]);
const stageForGrade = (grade: number): CbcStage | null =>
  grade >= 1 && grade <= 3 ? "lower_primary" :
  grade <= 6 && grade >= 4 ? "upper_primary" :
  grade <= 9 && grade >= 7 ? "junior_school" :
  grade <= 12 && grade >= 10 ? "senior_school" : null;
const sameCurriculum = (a: CurriculumProvenance, b: CurriculumProvenance) =>
  a.strandId === b.strandId && a.subStrandId === b.subStrandId &&
  a.sourceGrade === b.sourceGrade && a.sourceGradeId === b.sourceGradeId &&
  a.sourceRef === b.sourceRef && a.verificationStatus === b.verificationStatus;

export function describeCompetencyTask(input: unknown, authorization: CompetencyTaskAuthorization): string[] {
  if (!record(input)) return ["A structured CBC/CBE task is required."];
  const errors: string[] = [];
  if (input.version !== 1 || input.source !== "teacher_defined" || input.educationSystem !== "CBC")
    errors.push("Use a teacher-defined CBC/CBE school task; official components require a verified profile.");
  const grade = input.grade;
  if (!Number.isInteger(grade) || !stageForGrade(Number(grade)) || input.stage !== stageForGrade(Number(grade)))
    errors.push("Choose the correct CBC stage for Grade 1–12.");
  if (typeof input.learningAreaId !== "string" || !ID.test(input.learningAreaId) ||
      !isSafeEducationalText(input.learningAreaName, 160))
    errors.push("Pin a valid learning-area identity and name.");
  if (input.grade !== authorization.grade ||
      input.learningAreaId !== authorization.learningAreaId ||
      input.learningAreaName !== authorization.learningAreaName)
    errors.push("The task grade and learning area must match the authorized teacher selection.");
  if (typeof input.method !== "string" || !METHODS.has(input.method as CompetencyMethod) ||
      !record(input.assessment) || input.assessment.category !== input.method.toUpperCase())
    errors.push("The explicit competency method must match the assessment rubric.");
  if (typeof input.method !== "string" || !authorization.methods.includes(input.method as CompetencyMethod))
    errors.push("This method is not authorized for the selected learning area and grade.");
  errors.push(...describeSchoolAssessorTask(input.assessment));

  if (!Array.isArray(input.outcomes) || input.outcomes.length < 1 || input.outcomes.length > 20) {
    errors.push("Select 1–20 specific learning outcomes.");
  } else {
    const ids = new Set<string>();
    for (const outcome of input.outcomes) {
      if (!record(outcome) || typeof outcome.id !== "string" || !ID.test(outcome.id) ||
          ids.has(outcome.id) || !isSafeEducationalText(outcome.text, 500) || !record(outcome.curriculum)) {
        errors.push("Each outcome needs a unique identity, wording and source-grade provenance.");
        continue;
      }
      ids.add(outcome.id);
      const source = outcome.curriculum;
      const provenanceValid = typeof source.strandId === "string" && ID.test(source.strandId) &&
        typeof source.subStrandId === "string" && ID.test(source.subStrandId) &&
        Number.isInteger(source.sourceGrade) && Number(source.sourceGrade) >= 1 &&
        Number(source.sourceGrade) <= Number(grade) &&
        typeof source.sourceGradeId === "string" && ID.test(source.sourceGradeId) &&
        (source.sourceRef === null || isSafeEducationalText(source.sourceRef, 500)) &&
        ["verified_official", "textbook_verified_kicd_pending", "unverified"].includes(String(source.verificationStatus));
      if (!provenanceValid || !authorization.outcomes.some(allowed =>
        allowed.id === outcome.id && allowed.text === outcome.text &&
        sameCurriculum(source as CurriculumProvenance, allowed.curriculum)))
        errors.push(`Outcome ${outcome.id} is outside the authorized curriculum and source-grade selection.`);
    }
  }
  if (!Array.isArray(input.competencies) || input.competencies.length > 20 ||
      input.competencies.some(item => !record(item) || typeof item.id !== "string" ||
        !ID.test(item.id) || !isSafeEducationalText(item.description, 400)) ||
      new Set(input.competencies.map(item => record(item) ? item.id : null)).size !== input.competencies.length)
    errors.push("Use unique, source-supported competency descriptions.");

  if (!Array.isArray(input.evidenceRequirements) || input.evidenceRequirements.length < 1 ||
      input.evidenceRequirements.length > 20) {
    errors.push("Define 1–20 evidence requirements.");
  } else {
    const requirements = input.evidenceRequirements;
    const ids = new Set<string>();
    const criterionIds = new Set(
      record(input.assessment) && Array.isArray(input.assessment.criteria)
        ? input.assessment.criteria.filter(record).map(item => item.id) : [],
    );
    for (const requirement of requirements) {
      if (!record(requirement) || typeof requirement.id !== "string" || !ID.test(requirement.id) ||
          ids.has(requirement.id) || !isSafeEducationalText(requirement.label, 300) ||
          !MEDIA.has(requirement.medium as EvidenceRequirement["medium"]) ||
          !["learner", "teacher"].includes(String(requirement.collector)) ||
          !Array.isArray(requirement.criterionIds) || requirement.criterionIds.length < 1 ||
          requirement.criterionIds.some(id => !criterionIds.has(id)) ||
          new Set(requirement.criterionIds).size !== requirement.criterionIds.length ||
          (requirement.optional !== undefined && typeof requirement.optional !== "boolean")) {
        errors.push("Each evidence requirement needs a unique ID, valid medium, collector and rubric criteria.");
        continue;
      }
      ids.add(requirement.id);
    }
    for (const criterionId of criterionIds) {
      if (!requirements.some(item => record(item) &&
          item.optional !== true && Array.isArray(item.criterionIds) &&
          item.criterionIds.includes(criterionId)))
        errors.push(`Rubric criterion ${String(criterionId)} has no required evidence.`);
    }
    if (input.method === "observation" && !requirements.some(item =>
      record(item) && item.medium === "observation_note" && item.collector === "teacher"))
      errors.push("An observation task needs a teacher-collected observation note.");
    if (input.method === "portfolio" && !requirements.some(item =>
      record(item) && item.medium === "portfolio_entry"))
      errors.push("A portfolio task needs a portfolio entry.");
    if (input.method === "project" && !requirements.some(item =>
      record(item) && item.medium === "artifact"))
      errors.push("A project task needs an artifact.");
  }

  if (input.laboratory !== null) {
    if (input.method !== "investigation" && input.method !== "experiment")
      errors.push("Laboratory work is only a specialized investigation or experiment.");
    const labErrors = describeLaboratoryPracticalContract(input.laboratory);
    errors.push(...labErrors);
    if (record(input.laboratory) && record(input.assessment)) {
      if (input.laboratory.totalMarks !== input.assessment.totalMarks)
        errors.push("Laboratory and task rubric marks must agree.");
      const criteria = Array.isArray(input.assessment.criteria) ? input.assessment.criteria : [];
      const labRubric = Array.isArray(input.laboratory.rubric) ? input.laboratory.rubric : [];
      if (criteria.length !== labRubric.length || labRubric.some(item =>
        !record(item) || !criteria.some(criterion => record(criterion) &&
          criterion.id === item.id && criterion.maxMarks === item.marks)))
        errors.push("Laboratory evidence criteria must match the task rubric.");
    }
  }
  return errors;
}

export function projectCompetencyTask(task: CompetencyTask, authorization: CompetencyTaskAuthorization) {
  const errors = describeCompetencyTask(task, authorization);
  if (errors.length) throw new Error(errors.join(" "));
  const candidate = {
    educationSystem: task.educationSystem, grade: task.grade, stage: task.stage,
    learningAreaName: task.learningAreaName, method: task.method,
    outcomes: task.outcomes.map(item => ({ id: item.id, text: item.text })),
    assessment: candidateSchoolTask(task.assessment),
    evidenceRequirements: task.evidenceRequirements.map(({ id, label, medium, collector, optional }) =>
      ({ id, label, medium, collector, optional })),
    laboratory: task.laboratory ? projectLaboratoryPracticalContract(task.laboratory).candidate : null,
  };
  return {
    candidate,
    teacher: {
      ...candidate,
      source: task.source,
      curriculum: task.outcomes.map(item => ({ id: item.id, ...item.curriculum })),
      competencies: task.competencies.map(item => ({ ...item })),
      assessment: structuredClone(task.assessment),
      evidenceRequirements: task.evidenceRequirements.map(item => ({ ...item, criterionIds: [...item.criterionIds] })),
      laboratory: task.laboratory ? projectLaboratoryPracticalContract(task.laboratory).marking : null,
    },
  };
}

export function scoreCompetencyTask(task: CompetencyTask, authorization: CompetencyTaskAuthorization,
  scores: readonly SchoolAssessorScore[]) {
  const errors = describeCompetencyTask(task, authorization);
  if (errors.length) throw new Error(errors.join(" "));
  return scoreSchoolAssessorTask(task.assessment, scores);
}
