import type { WizardData } from "./types";

export type SourceReadiness = { key: string; status: "checking" | "ready" | "unavailable" };

export function sourceReadinessKey(data: WizardData): string {
  return JSON.stringify({
    sourceMode: data.sourceMode,
    gradeId: data.gradeId,
    subjectId: data.subjectId,
    textbookId: data.textbookId,
    bookTopicIds: data.bookTopicIds,
    additionalTextbooks: data.additionalTextbooks,
    sectionSourceAssignments: data.sectionSourceAssignments,
  });
}

export function generationReadinessBlock(data: WizardData, readiness: SourceReadiness | null): "checking" | "unavailable" | null {
  if (data.sourceMode === "teacher_scan" || !data.sectionSourceAssignments?.length) return null;
  if (!readiness || readiness.key !== sourceReadinessKey(data) || readiness.status === "checking") return "checking";
  return readiness.status === "ready" ? null : "unavailable";
}
