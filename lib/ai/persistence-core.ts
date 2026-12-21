import { UUID_PATTERN } from "../admin/validation.ts";
import type { TrustedRpcDatabase } from "../db/contracts.ts";
import { AiAbuseControlError } from "./abuse-controls-core.ts";

export type GeneratedExamPersistenceInput = {
  teacherId: string;
  reservationId: string;
  requestId: string;
  exam: { subjectId: string; gradeId: string; examType: string; marks: number; duration: number; difficulty: "easy" | "medium" | "hard"; term: string; year: number; content: unknown };
  markingContent: unknown | null;
};

/** Production RPC argument mapping with an injectable offline database seam. */
export async function persistGeneratedExamCore(database: Pick<TrustedRpcDatabase, "persistGeneratedExam">, input: GeneratedExamPersistenceInput): Promise<string> {
  if (!UUID_PATTERN.test(input.requestId)) throw new AiAbuseControlError("INVALID_REQUEST", "The generation request is invalid. Please try again.");
  let examId: string;
  try {
    examId = await database.persistGeneratedExam({
      teacherId: input.teacherId, reservationId: input.reservationId, requestKey: input.requestId,
      subjectId: input.exam.subjectId, gradeId: input.exam.gradeId, examType: input.exam.examType,
      marks: input.exam.marks, duration: input.exam.duration, difficulty: input.exam.difficulty,
      term: input.exam.term, year: input.exam.year, examContent: input.exam.content, markingContent: input.markingContent,
    });
  } catch (error) {
    const failure = new AiAbuseControlError("UNAVAILABLE", "The generated exam could not be saved safely.");
    failure.cause = error;
    throw failure;
  }
  if (typeof examId !== "string" || !UUID_PATTERN.test(examId)) throw new AiAbuseControlError("UNAVAILABLE", "The generated exam could not be saved safely.");
  return examId;
}
