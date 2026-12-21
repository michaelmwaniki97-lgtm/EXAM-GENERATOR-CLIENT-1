import "server-only";
import { restoreCombinedGrounding } from "../grounding/server";
import { resolveTeacherScanGenerationSource } from "../scan-to-exam/generation-source";
import type { GroundingEvidence, GroundingManifest } from "../grounding/core";
import type { StoredExamContent } from "./core";
import { ExamEditorError } from "./core";

export async function restorePinnedExamGrounding(manifest: GroundingManifest, exam: { grade_id: string; subject_id: string; content: StoredExamContent }, targets: string[], blueprint: NonNullable<StoredExamContent["meta"]["blueprint"]>): Promise<GroundingEvidence> {
  const scans = manifest.sources.filter(source => source.kind === "teacher_scan");
  if (scans.length) {
    if (scans.length !== 1 || manifest.sources.some(source => source.kind !== "teacher_scan")) throw new ExamEditorError("The saved scan sources are incomplete. Regeneration is unavailable.");
    const source = scans[0];
    let resolved;
    try { resolved = await resolveTeacherScanGenerationSource({ mode: "teacher_scan", sessionId: source.documentId, evidenceRevision: source.revision! }); }
    catch { throw new ExamEditorError("The confirmed scan revision changed or is unavailable. Reconfirm the source before generating new marking content."); }
    if (resolved.sha256 !== source.sha256 || source.chunks.some(chunk => !resolved.evidence.some(item => item.chunkId === chunk.id))) throw new ExamEditorError("The saved scan evidence no longer matches this exam.");
    return { ...manifest, textbookEvidence: [], noteEvidence: [], teacherScanEvidence: resolved.evidence, teacherScanVisualEvidence: resolved.visuals };
  }
  return restoreCombinedGrounding(manifest, { gradeId: exam.grade_id, subjectId: exam.subject_id, targets, allowedSourceGradeIds: blueprint.curriculumScope.coveragePolicy?.allowedSourceGradeIds ?? [exam.grade_id], sourceGradeByCurriculumId: blueprint.curriculumScope.sourceGradeByCurriculumId });
}
