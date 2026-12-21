import { isSafeEducationalText } from "./rich-content.ts";

/** School-authored laboratory task only. This is not a KNEC practical profile. */
export type LaboratoryPracticalContract = {
  version: 1;
  kind: "laboratory_measurement";
  subject: "Integrated Science" | "Biology" | "Chemistry" | "Physics" | "Agriculture" | "Home Science";
  title: string;
  candidateInstructions: string;
  materials: string[];
  safetyInstructions: string[];
  procedure: string[];
  recording: { columns: string[]; blankRows: number };
  interpretationPrompts: string[];
  interpretationResponseLines: number;
  teacherPreparation: string[];
  expectedObservations: string[];
  rubric: Array<{ id: string; criterion: string; observableEvidence: string; marks: number }>;
  totalMarks: number;
  teacherSafetyConfirmed: true;
};

export type CandidateLaboratoryTask = Pick<LaboratoryPracticalContract,
  "kind" | "subject" | "title" | "candidateInstructions" | "materials" | "safetyInstructions" | "procedure" | "interpretationPrompts" | "interpretationResponseLines" | "totalMarks"> & {
  recording: { columns: string[]; rows: string[][] };
};

export type TeacherLaboratoryGuide = CandidateLaboratoryTask & Pick<LaboratoryPracticalContract,
  "teacherPreparation" | "expectedObservations" | "rubric">;

const SUBJECTS = new Set(["Integrated Science", "Biology", "Chemistry", "Physics", "Agriculture", "Home Science"]);
const ID = /^[a-z][a-z0-9_-]{0,63}$/;
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const safeList = (value: unknown, min: number, max: number, itemMax: number): value is string[] =>
  Array.isArray(value) && value.length >= min && value.length <= max && value.every(item => isSafeEducationalText(item, itemMax));

/** Returns field-specific diagnostics before a teacher task can enter generation. */
export function describeLaboratoryPracticalContract(input: unknown): string[] {
  if (!record(input)) return ["A structured school practical task is required."];
  const errors: string[] = [];
  if (input.version !== 1 || input.kind !== "laboratory_measurement") errors.push("Unsupported school practical contract version or kind.");
  if (typeof input.subject !== "string" || !SUBJECTS.has(input.subject)) errors.push("Choose a supported laboratory subject.");
  if (!isSafeEducationalText(input.title, 160)) errors.push("Provide a safe task title of at most 160 characters.");
  if (!isSafeEducationalText(input.candidateInstructions, 1_000)) errors.push("Provide concrete candidate instructions.");
  if (!safeList(input.materials, 1, 16, 160)) errors.push("List the actual equipment, materials or specimens.");
  if (!safeList(input.safetyInstructions, 1, 12, 300)) errors.push("State task-specific candidate safety instructions.");
  if (!safeList(input.procedure, 2, 16, 400)) errors.push("Give at least two executable candidate procedure steps.");
  const recording = input.recording;
  if (!record(recording) || !safeList(recording.columns, 2, 8, 120) ||
      new Set(recording.columns.map(column => column.trim().toLocaleLowerCase())).size !== recording.columns.length ||
      !Number.isInteger(recording.blankRows) || Number(recording.blankRows) < 2 || Number(recording.blankRows) > 20) {
    errors.push("Define a recording table with unique columns and 2–20 blank rows.");
  }
  if (!safeList(input.interpretationPrompts, 1, 6, 400)) errors.push("Ask candidates to interpret their recorded observations or measurements.");
  if (!Number.isInteger(input.interpretationResponseLines) ||
      Number(input.interpretationResponseLines) < 2 || Number(input.interpretationResponseLines) > 20)
    errors.push("Choose 2–20 ruled lines for the learner's interpretation.");
  if (!safeList(input.teacherPreparation, 1, 12, 400)) errors.push("Provide teacher-only preparation notes.");
  if (!safeList(input.expectedObservations, 1, 12, 400)) errors.push("Provide teacher-only expected observations or measurement guidance.");
  if (input.teacherSafetyConfirmed !== true) errors.push("A teacher must confirm the activity and materials are safe for the class.");
  if (!Number.isInteger(input.totalMarks) || Number(input.totalMarks) < 1 || Number(input.totalMarks) > 100) errors.push("Use 1–100 attainable marks.");
  if (!Array.isArray(input.rubric) || input.rubric.length < 2 || input.rubric.length > 16) errors.push("Give 2–16 observable rubric criteria.");
  else {
    const ids = new Set<string>();
    let total = 0;
    for (const entry of input.rubric) {
      if (!record(entry) || typeof entry.id !== "string" || !ID.test(entry.id) || ids.has(entry.id) ||
          !isSafeEducationalText(entry.criterion, 160) || !isSafeEducationalText(entry.observableEvidence, 400) ||
          !Number.isInteger(entry.marks) || Number(entry.marks) < 1 || Number(entry.marks) > 50) {
        errors.push("Every rubric criterion needs a unique ID, observable evidence and positive integer marks.");
        break;
      }
      ids.add(entry.id);
      total += Number(entry.marks);
    }
    if (Number.isInteger(input.totalMarks) && total !== input.totalMarks) errors.push("Rubric marks must equal the attainable task marks.");
  }
  return errors;
}

/** Candidate data is projected explicitly; teacher preparation and model observations cannot leak into it. */
export function projectLaboratoryPracticalContract(input: LaboratoryPracticalContract): {
  candidate: CandidateLaboratoryTask;
  marking: TeacherLaboratoryGuide;
} {
  const errors = describeLaboratoryPracticalContract(input);
  if (errors.length) throw new Error(errors.join(" "));
  const candidate: CandidateLaboratoryTask = {
    kind: input.kind, subject: input.subject, title: input.title,
    candidateInstructions: input.candidateInstructions,
    materials: [...input.materials], safetyInstructions: [...input.safetyInstructions],
    procedure: [...input.procedure], interpretationPrompts: [...input.interpretationPrompts],
    interpretationResponseLines: input.interpretationResponseLines,
    recording: { columns: [...input.recording.columns], rows: Array.from({ length: input.recording.blankRows },
      () => input.recording.columns.map(() => "")) },
    totalMarks: input.totalMarks,
  };
  return { candidate, marking: { ...candidate, teacherPreparation: [...input.teacherPreparation],
    expectedObservations: [...input.expectedObservations], rubric: input.rubric.map(entry => ({ ...entry })) } };
}
