import "server-only";

import { describeCompetencyTask, type CompetencyMethod, type CompetencyTask } from "./competency-task.ts";
import { listSchoolSbaCurriculum } from "./sba-postgres.ts";

type DraftCriterion = { label: string; observableEvidence: string; maxMarks: number;
  levels: Array<{ score: number; descriptor: string }>;
  medium: string; collector: string };
type Draft = { gradeId: string; subjectId: string; method: string; outcomeIds: string[];
  title: string; candidateTask: string; evidenceInstruction: string;
  teacherGuidance: string; criteria: DraftCriterion[]; optionalPhoto: boolean };
const methods = new Set(["investigation", "experiment", "project", "demonstration",
  "performance", "observation", "portfolio"]);
const media = new Set(["written_record", "recording_table", "artifact", "photo", "video",
  "audio", "observation_note", "portfolio_entry"]);

/** Build identity and provenance exclusively from current, active database rows. */
export async function buildSchoolSbaDraft(owner: { userId: string; teacherId: string },
  draft: Draft): Promise<CompetencyTask> {
  if (!draft || !methods.has(draft.method) || !Array.isArray(draft.outcomeIds) ||
      draft.outcomeIds.length < 1 || draft.outcomeIds.length > 20 ||
      new Set(draft.outcomeIds).size !== draft.outcomeIds.length ||
      !Array.isArray(draft.criteria) || draft.criteria.length < 1 || draft.criteria.length > 16)
    throw new Error("Choose a method, 1–20 outcomes and 1–16 rubric criteria.");
  const selection = await listSchoolSbaCurriculum(owner, draft.gradeId, draft.subjectId);
  const combination = selection.combinations.find(row => row.grade_id === draft.gradeId && row.subject_id === draft.subjectId);
  if (!combination) throw new Error("Choose a learning area with active curriculum outcomes.");
  const outcomes = draft.outcomeIds.map(outcomeId => selection.outcomes.find(outcome => outcome.id === outcomeId));
  if (outcomes.some(outcome => !outcome)) throw new Error("A selected curriculum outcome is unavailable. Refresh the form.");
  const grade = Number(combination.grade_name.replace(/^Grade /, ""));
  const stage = grade <= 3 ? "lower_primary" : grade <= 6 ? "upper_primary" :
    grade <= 9 ? "junior_school" : "senior_school";
  if (draft.criteria.some(row => !row || !Array.isArray(row.levels) ||
      row.levels.length < 2 || row.levels.length > 12))
    throw new Error("Each rubric criterion needs two to twelve scored descriptors.");
  const criteria = draft.criteria.map((row, index) => ({
    id: `criterion_${index + 1}`, label: row.label, observableEvidence: row.observableEvidence,
    maxMarks: row.maxMarks, levels: row.levels,
  }));
  const evidenceRequirements: CompetencyTask["evidenceRequirements"] = draft.criteria.map((row, index) => ({
    id: `evidence_${index + 1}`, label: row.observableEvidence,
    medium: row.medium as CompetencyTask["evidenceRequirements"][number]["medium"],
    collector: row.collector as "teacher" | "learner", criterionIds: [`criterion_${index + 1}`],
  }));
  if (draft.optionalPhoto) evidenceRequirements.push({
    id: "teacher_photo_optional", label: "Teacher photo documenting this task",
    medium: "photo", collector: "teacher", optional: true,
    criterionIds: criteria.map(item => item.id),
  });
  const task: CompetencyTask = {
    version: 1, source: "teacher_defined", educationSystem: "CBC", grade, stage,
    learningAreaId: draft.subjectId, learningAreaName: combination.subject_name,
    method: draft.method as CompetencyMethod, outcomes: outcomes as CompetencyTask["outcomes"],
    competencies: [], laboratory: null,
    assessment: { version: 1, category: draft.method.toUpperCase() as CompetencyTask["assessment"]["category"],
      title: draft.title, candidateTask: draft.candidateTask,
      evidenceInstructions: [draft.evidenceInstruction], teacherGuidance: draft.teacherGuidance,
      criteria, totalMarks: criteria.reduce((sum, item) => sum + item.maxMarks, 0) },
    evidenceRequirements,
  };
  if (draft.criteria.some(row => !media.has(row.medium) || !["teacher", "learner"].includes(row.collector)))
    throw new Error("Choose valid evidence media and collectors.");
  const errors = describeCompetencyTask(task, {
    grade, learningAreaId: draft.subjectId, learningAreaName: combination.subject_name,
    outcomes: task.outcomes, methods: [task.method],
  });
  if (errors.length) throw new Error(errors.join(" "));
  return task;
}
