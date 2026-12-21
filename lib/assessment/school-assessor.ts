import { isSafeEducationalText } from "./rich-content.ts";

/** School-defined assessor tasks only; never a KNEC portal task or official rubric. */
export type SchoolAssessorTask = {
  version: 1;
  category: "INVESTIGATION" | "EXPERIMENT" | "PROJECT" | "DEMONSTRATION" | "PERFORMANCE" | "OBSERVATION" | "PORTFOLIO";
  title: string;
  candidateTask: string;
  evidenceInstructions: string[];
  teacherGuidance: string;
  criteria: Array<{
    id: string;
    label: string;
    observableEvidence: string;
    levels: Array<{ score: number; descriptor: string }>;
    maxMarks: number;
  }>;
  totalMarks: number;
};

export type SchoolAssessorScore = {
  criterionId: string;
  awardedMarks: number;
  evidenceRefs: string[];
  feedback: string;
};

const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const criterionId = /^[a-z][a-z0-9_-]{0,63}$/;
const evidenceId = /^[a-z0-9][a-z0-9_-]{0,119}$/i;

export function describeSchoolAssessorTask(input: unknown): string[] {
  if (!record(input)) return ["A school assessor task is required."];
  const errors: string[] = [];
  if (input.version !== 1 || !["INVESTIGATION", "EXPERIMENT", "PROJECT", "DEMONSTRATION", "PERFORMANCE", "OBSERVATION", "PORTFOLIO"].includes(String(input.category))) errors.push("Unsupported school assessor task category or version.");
  if (!isSafeEducationalText(input.title, 160) || !isSafeEducationalText(input.candidateTask, 3_000)) errors.push("Provide a concrete, safe candidate task and title.");
  if (!Array.isArray(input.evidenceInstructions) || input.evidenceInstructions.length < 1 || input.evidenceInstructions.length > 12 || input.evidenceInstructions.some(item => !isSafeEducationalText(item, 400))) errors.push("State how candidate evidence will be collected.");
  if (!isSafeEducationalText(input.teacherGuidance, 2_000)) errors.push("Provide private assessor guidance.");
  if (!Number.isInteger(input.totalMarks) || Number(input.totalMarks) < 1 || Number(input.totalMarks) > 100) errors.push("Use 1–100 task marks.");
  if (!Array.isArray(input.criteria) || input.criteria.length < 1 || input.criteria.length > 16) return [...errors, "Provide 1–16 scored criteria."];
  const ids = new Set<string>();
  let sum = 0;
  for (const criterion of input.criteria) {
    if (!record(criterion) || typeof criterion.id !== "string" || !criterionId.test(criterion.id) || ids.has(criterion.id) ||
        !isSafeEducationalText(criterion.label, 160) || !isSafeEducationalText(criterion.observableEvidence, 400) ||
        !Number.isInteger(criterion.maxMarks) || Number(criterion.maxMarks) < 1 || Number(criterion.maxMarks) > 50) {
      errors.push("Each criterion needs a unique ID, observable evidence and positive marks.");
      continue;
    }
    ids.add(criterion.id);
    sum += Number(criterion.maxMarks);
    const levels = criterion.levels;
    if (!Array.isArray(levels) || levels.length < 2 || levels.length > 12 ||
        levels.some(level => !record(level) || !Number.isInteger(level.score) || Number(level.score) < 0 || Number(level.score) > Number(criterion.maxMarks) || !isSafeEducationalText(level.descriptor, 300)) ||
        new Set(levels.map(level => record(level) ? level.score : null)).size !== levels.length ||
        !levels.some(level => record(level) && level.score === 0) ||
        !levels.some(level => record(level) && level.score === criterion.maxMarks)) {
      errors.push(`Criterion ${criterion.id} needs distinct scored descriptors from zero to its maximum.`);
    }
  }
  if (Number.isInteger(input.totalMarks) && sum !== input.totalMarks) errors.push("Criterion maxima must equal task marks.");
  return errors;
}

export function candidateSchoolTask(input: SchoolAssessorTask) {
  const errors = describeSchoolAssessorTask(input);
  if (errors.length) throw new Error(errors.join(" "));
  return {
    version: input.version, category: input.category, title: input.title,
    candidateTask: input.candidateTask, evidenceInstructions: [...input.evidenceInstructions],
    totalMarks: input.totalMarks,
    criteria: input.criteria.map(({ id, label, maxMarks }) => ({ id, label, maxMarks })),
  };
}

/** Computes a complete saved assessment record; no partial or over-max score can be accepted. */
export function scoreSchoolAssessorTask(task: SchoolAssessorTask, entries: readonly SchoolAssessorScore[]) {
  const taskErrors = describeSchoolAssessorTask(task);
  if (taskErrors.length) throw new Error(taskErrors.join(" "));
  if (entries.length !== task.criteria.length) throw new Error("Score every criterion exactly once.");
  const scored = new Map<string, SchoolAssessorScore>();
  for (const entry of entries) {
    const criterion = task.criteria.find(item => item.id === entry.criterionId);
    if (!criterion || scored.has(entry.criterionId)) throw new Error("Score every known criterion exactly once.");
    if (!criterion.levels.some(level => level.score === entry.awardedMarks)) throw new Error(`Choose a defined score level for ${criterion.id}.`);
    if (!Array.isArray(entry.evidenceRefs) || entry.evidenceRefs.length < 1 || entry.evidenceRefs.length > 12 ||
        entry.evidenceRefs.some(ref => typeof ref !== "string" || !evidenceId.test(ref)) ||
        new Set(entry.evidenceRefs).size !== entry.evidenceRefs.length) throw new Error(`Attach valid evidence references for ${criterion.id}.`);
    if (!isSafeEducationalText(entry.feedback, 1_000)) throw new Error(`Provide bounded feedback for ${criterion.id}.`);
    scored.set(entry.criterionId, entry);
  }
  return {
    awardedMarks: [...scored.values()].reduce((sum, item) => sum + item.awardedMarks, 0),
    attainableMarks: task.totalMarks,
    scores: task.criteria.map(criterion => ({ ...scored.get(criterion.id)!, criterion: criterion.label, maxMarks: criterion.maxMarks })),
  };
}
