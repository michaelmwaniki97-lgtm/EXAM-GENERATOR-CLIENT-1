import { isSafeEducationalText } from "./rich-content.ts";
import {
  describeCompetencyTask, scoreCompetencyTask,
  type CompetencyTask, type CompetencyTaskAuthorization,
  type EvidenceRequirement,
} from "./competency-task.ts";
import type { SchoolAssessorScore } from "./school-assessor.ts";

export type RecordedEvidence = {
  id: string;
  requirementId: string;
  medium: EvidenceRequirement["medium"];
  collector: EvidenceRequirement["collector"];
  /** Textual observation or record; never a public asset URL. */
  note: string;
  /** Optional ID of an asset in a teacher-authorized private store. */
  privateAssetId: string | null;
  recordedAt: string;
};
export type SbaRecord = {
  version: 1;
  taskId: string;
  learnerId: string;
  revision: number;
  status: "draft" | "scored";
  evidence: RecordedEvidence[];
  scores: SchoolAssessorScore[];
  teacherFeedback: string | null;
};

const ID = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/;
const validId = (value: unknown): value is string => typeof value === "string" && ID.test(value);
const validDate = (value: unknown) => typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(value) && Number.isFinite(Date.parse(value));

export function createSbaRecord(taskId: string, learnerId: string): SbaRecord {
  if (!validId(taskId) || !validId(learnerId)) throw new Error("A valid task and learner are required.");
  return { version: 1, taskId, learnerId, revision: 1, status: "draft",
    evidence: [], scores: [], teacherFeedback: null };
}

/** Revision-bound immutable edit. Storage must enforce the same revision check atomically. */
export function recordSbaEvidence(task: CompetencyTask, authorization: CompetencyTaskAuthorization,
  record: SbaRecord, expectedRevision: number, evidence: RecordedEvidence): SbaRecord {
  const taskErrors = describeCompetencyTask(task, authorization);
  if (taskErrors.length) throw new Error(taskErrors.join(" "));
  if (record.version !== 1 || record.status !== "draft") throw new Error("Only draft SBA records can be edited.");
  if (record.revision !== expectedRevision) throw new Error("The SBA record changed. Refresh before editing.");
  if (!validId(evidence.id) || !validId(evidence.requirementId) ||
      !validDate(evidence.recordedAt) || !isSafeEducationalText(evidence.note, 2_000) ||
      (evidence.privateAssetId !== null && !validId(evidence.privateAssetId)))
    throw new Error("Evidence needs a valid identity, date and bounded observation.");
  const requirement = task.evidenceRequirements.find(item => item.id === evidence.requirementId);
  if (!requirement || evidence.medium !== requirement.medium || evidence.collector !== requirement.collector)
    throw new Error("Evidence does not match a required medium and collector.");
  if (["photo", "video", "audio"].includes(evidence.medium) && !evidence.privateAssetId)
    throw new Error("Digital media evidence needs an authorized private asset.");
  if (record.evidence.some(item => item.id === evidence.id))
    throw new Error("Evidence identity is already used; edit the existing item by revision.");
  return { ...record, revision: record.revision + 1,
    evidence: [...record.evidence, { ...evidence }] };
}

export function replaceSbaEvidence(task: CompetencyTask, authorization: CompetencyTaskAuthorization,
  record: SbaRecord, expectedRevision: number, evidence: RecordedEvidence): SbaRecord {
  if (record.revision !== expectedRevision) throw new Error("The SBA record changed. Refresh before editing.");
  const index = record.evidence.findIndex(item => item.id === evidence.id);
  if (index < 0) throw new Error("The evidence to edit was not found.");
  const without = { ...record, evidence: record.evidence.filter(item => item.id !== evidence.id) };
  const validated = recordSbaEvidence(task, authorization, without, expectedRevision, evidence);
  const next = [...record.evidence];
  next[index] = { ...evidence };
  return { ...validated, evidence: next };
}

export function removeSbaEvidence(record: SbaRecord, expectedRevision: number, evidenceId: string): SbaRecord {
  if (record.version !== 1 || record.status !== "draft") throw new Error("Only draft SBA records can be edited.");
  if (record.revision !== expectedRevision) throw new Error("The SBA record changed. Refresh before editing.");
  if (!validId(evidenceId) || !record.evidence.some(item => item.id === evidenceId))
    throw new Error("The evidence to remove was not found.");
  return { ...record, revision: record.revision + 1,
    evidence: record.evidence.filter(item => item.id !== evidenceId) };
}

export function scoreSbaRecord(task: CompetencyTask, authorization: CompetencyTaskAuthorization,
  record: SbaRecord, expectedRevision: number, scores: readonly SchoolAssessorScore[],
  teacherFeedback: string): SbaRecord {
  if (record.version !== 1 || record.status !== "draft") throw new Error("Only draft SBA records can be scored.");
  if (record.revision !== expectedRevision) throw new Error("The SBA record changed. Refresh before scoring.");
  if (!isSafeEducationalText(teacherFeedback, 2_000)) throw new Error("Provide bounded teacher feedback.");
  const assessed = scoreCompetencyTask(task, authorization, scores);
  verifyScoreEvidence(task, record, assessed.scores);
  return { ...record, revision: record.revision + 1, status: "scored",
    scores: scores.map(item => ({ ...item, evidenceRefs: [...item.evidenceRefs] })),
    teacherFeedback };
}

function verifyScoreEvidence(task: CompetencyTask, record: SbaRecord,
  scores: Array<{ criterionId: string; evidenceRefs: string[] }>) {
  const evidenceById = new Map(record.evidence.map(item => [item.id, item]));
  if (evidenceById.size !== record.evidence.length)
    throw new Error("The SBA record contains duplicate evidence identities.");
  for (const criterion of scores) {
    for (const evidenceId of criterion.evidenceRefs) {
      const evidence = evidenceById.get(evidenceId);
      if (!evidence) throw new Error(`Criterion ${criterion.criterionId} cites evidence that was not recorded.`);
      const requirement = task.evidenceRequirements.find(item => item.id === evidence.requirementId);
      if (!requirement?.criterionIds.includes(criterion.criterionId))
        throw new Error(`Criterion ${criterion.criterionId} cites evidence for another criterion.`);
    }
  }
}

/** Reporting omits private asset identities and the assessor's task guidance. */
export function learnerSbaReport(task: CompetencyTask, authorization: CompetencyTaskAuthorization,
  record: SbaRecord) {
  if (record.status !== "scored" || !record.teacherFeedback)
    throw new Error("The SBA record is not fully scored.");
  const assessed = scoreCompetencyTask(task, authorization, record.scores);
  verifyScoreEvidence(task, record, assessed.scores);
  return {
    learnerId: record.learnerId, taskId: record.taskId,
    taskTitle: task.assessment.title, learningAreaName: task.learningAreaName,
    grade: task.grade, method: task.method,
    awardedMarks: assessed.awardedMarks, attainableMarks: assessed.attainableMarks,
    criteria: assessed.scores.map(item => ({
      criterionId: item.criterionId, criterion: item.criterion,
      awardedMarks: item.awardedMarks, maxMarks: item.maxMarks, feedback: item.feedback,
    })),
    teacherFeedback: record.teacherFeedback,
  };
}
