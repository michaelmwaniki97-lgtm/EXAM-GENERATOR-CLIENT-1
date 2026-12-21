import "server-only";
import { scanToExamContext } from "./repository";
import { withAuthenticatedTransaction } from "../db/postgres-client";
import type { Evidence } from "../grounding/core";
import { compileScanTextEvidence, compileScanVisualEvidence, parseScanEvidenceSnapshot, type ScanVisualEvidence } from "./evidence-compiler";
import { assertOwnedConfirmedScanRevision } from "./revision-policy";
import { requireMatchingScanTeachingContext } from "./teaching-context";

export type GenerationSource = { mode: "textbook"; textbookId: string } | { mode: "teacher_scan"; sessionId: string; evidenceRevision: number; gradeId?: string; subjectId?: string };

export async function resolveTeacherScanGenerationSource(input: Extract<GenerationSource, { mode: "teacher_scan" }>): Promise<{ evidence: Evidence[]; visuals: ScanVisualEvidence[]; instructions: string; revision: number; sha256: string }> {
  const { teacherId, userId } = await scanToExamContext();
  return withAuthenticatedTransaction(userId, async c => {
    const result = await c.query<{ evidence: unknown; evidence_sha256: string; teacher_id: string; revision: number; reviewed_revision: number | null; status: string; future_context: unknown }>(
      "select r.evidence,r.evidence_sha256,r.teacher_id,r.revision,s.reviewed_revision,s.status,s.future_context from public.teacher_scan_evidence_revisions r join public.teacher_scan_sessions s on s.id=r.session_id and s.teacher_id=r.teacher_id where r.session_id=$1 and r.teacher_id=$2 and r.revision=$3 and s.status='reviewed' and s.reviewed_revision=r.revision",
      [input.sessionId, teacherId, input.evidenceRevision],
    );
    assertOwnedConfirmedScanRevision(result.rows[0], teacherId, input.evidenceRevision);
    const row = result.rows[0];
    if (input.gradeId || input.subjectId) requireMatchingScanTeachingContext(row.future_context, input.gradeId ?? "", input.subjectId ?? "");
    const snapshot = parseScanEvidenceSnapshot(row.evidence);
    const visuals = compileScanVisualEvidence(snapshot, input.sessionId);
    const evidence = compileScanTextEvidence(snapshot, input.sessionId, visuals.length > 0);
    if (!evidence.length && !visuals.length) throw new Error("The confirmed scan has no approved source evidence.");
    return { evidence, visuals, instructions: snapshot.assessmentInstructions, revision: input.evidenceRevision, sha256: row.evidence_sha256 };
  });
}
