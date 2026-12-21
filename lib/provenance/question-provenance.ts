import type { ExamBlueprint } from "../blueprint/types.ts";
import type { GroundingManifest } from "../grounding/core.ts";
import type { AssessmentResource } from "../assessment/resources.ts";

type ScanVisualProvenance = { resourceId: string; sessionId: string; evidenceRevision: number; cropId: string; pageId: string; pageVersionId: string };

function scanVisualEvidence(resources: readonly AssessmentResource[]): ScanVisualProvenance[] {
  return resources.flatMap(resource => resource.payload.kind === "teacher_scan_visual_evidence" ? [{ resourceId: resource.id, sessionId: resource.payload.evidence.sessionId, evidenceRevision: resource.payload.evidence.evidenceRevision, cropId: resource.payload.evidence.cropId, pageId: resource.payload.evidence.pageId, pageVersionId: resource.payload.evidence.pageVersionId }] : []);
}

export type QuestionProvenance = { version: 1; slotId: string; attempt: number; lifecycle: "generated" | "regenerated" | "manually_edited" | "approved" | "locked"; context: { grade: string; subject: string; examType: string; difficulty: string; section: string; marks: number; durationMinutes: number }; curriculumIds: string[]; textbook: { textbookId: string; documentIds: string[]; title: string | null; pages: Array<{ pageStart: number; pageEnd: number }> } | null; textbookSources?: Array<{ textbookId: string; gradeId: string | null; documentId: string }>; evidence: Array<{ documentId: string; chunkId: string; pageStart: number; pageEnd: number }>; visualEvidence: Array<{ resourceId: string; textbookId: string; documentId: string; visualRegionId: string; page: number }>; scanVisualEvidence?: ScanVisualProvenance[]; design: { cognitiveDemand: string; questionFamily: string; assessmentProfileId: string; assessmentProfileVersion: string; componentId: string | null; blueprintSlotId: string; selectionRule: string; responseType: string; resourceIntent: string; styleProfileIds: string[] }; validation: Array<{ code: string; passed: boolean }>; history: Array<{ event: "generated" | "regenerated" | "manually_edited"; attempt: number }> };

export function buildQuestionProvenance(input: { blueprint: ExamBlueprint; manifest: GroundingManifest; textbookId: string; textbookTitle: string | null; grade: string; subject: string; examType: string; difficulty: string; durationMinutes: number; questions?: readonly { slotId: string; resources?: AssessmentResource[] }[] }): Record<string, QuestionProvenance> {
  const visualEvidence = (slotId: string) => (input.questions?.find(question => question.slotId === slotId)?.resources ?? []).flatMap(resource => resource.payload.kind === "textbook_visual_evidence" ? [{ resourceId: resource.id, textbookId: resource.payload.evidence.textbookId, documentId: resource.payload.evidence.documentId, visualRegionId: resource.payload.evidence.visualRegionId, page: resource.payload.evidence.page }] : []);
  return Object.fromEntries(input.blueprint.questionSlots.map(slot => {
    const sectionAssignment = input.manifest.sectionAssignments?.find(item => item.sectionId === slot.sectionId);
    const assigned = sectionAssignment ? new Set(sectionAssignment.questionSources?.find(ref => ref.slotId === slot.id)?.chunkIds ?? sectionAssignment.chunkIds) : null;
    const relevant = (chunk: { id: string; topicId: string }, kind: string) => assigned ? assigned.has(chunk.id) : kind === "teacher_scan" || slot.curriculumTargetIds.includes(chunk.topicId);
    const textbooks = input.manifest.sources.filter(source => source.kind === "textbook" && source.chunks.some(chunk => relevant(chunk, source.kind)));
    const sourceChunks = input.manifest.sources.filter(source => (source.kind === "textbook" || source.kind === "teacher_scan") && source.chunks.some(chunk => relevant(chunk, source.kind)));
    const textbook = textbooks[0];
    const scanVisuals = scanVisualEvidence(input.questions?.find(question => question.slotId === slot.id)?.resources ?? []);
    const assignedCropId = sectionAssignment?.questionCrops?.find(ref => ref.slotId === slot.id)?.cropId;
    const approvedScanVisuals = scanVisuals.filter(visual => visual.cropId === assignedCropId && input.manifest.sources.some(source => source.kind === "teacher_scan" && source.documentId === visual.sessionId && source.revision === visual.evidenceRevision));
    return [slot.id, {
    version: 1, slotId: slot.id, attempt: 1, lifecycle: "generated",
    context: { grade: input.grade, subject: input.subject, examType: input.examType, difficulty: input.difficulty, section: slot.sectionId, marks: slot.targetMarks, durationMinutes: input.durationMinutes },
    curriculumIds: [...slot.curriculumTargetIds],
    textbook: textbook ? { textbookId: textbook.textbookId ?? input.textbookId, documentIds: [textbook.documentId], title: input.manifest.version === 1 ? input.textbookTitle : null, pages: textbook.chunks.filter(chunk => relevant(chunk, textbook.kind)).map(chunk => ({ pageStart: chunk.pageStart, pageEnd: chunk.pageEnd })) } : null,
    textbookSources: textbooks.map(source => ({ textbookId: source.textbookId ?? input.textbookId, gradeId: source.gradeId ?? null, documentId: source.documentId })),
    evidence: sourceChunks.flatMap(source => source.chunks.filter(chunk => relevant(chunk, source.kind)).map(chunk => ({ documentId: source.documentId, chunkId: chunk.id, pageStart: chunk.pageStart, pageEnd: chunk.pageEnd }))),
    visualEvidence: visualEvidence(slot.id),
    ...(scanVisuals.length ? { scanVisualEvidence: scanVisuals } : {}),
    design: { cognitiveDemand: slot.cognitiveDemand, questionFamily: slot.questionFamily, assessmentProfileId: input.blueprint.assessmentProfile.profileId, assessmentProfileVersion: input.blueprint.profileVersion, componentId: slot.componentId, blueprintSlotId: slot.id, selectionRule: slot.selectionRule.kind, responseType: slot.response.media, resourceIntent: slot.resourceRequirement.intent, styleProfileIds: [] },
    validation: [{ code: "blueprint_slot", passed: true }, { code: "grounding_scope", passed: sourceChunks.length > 0 || approvedScanVisuals.length === 1 }, { code: "marks", passed: true }, { code: "marking_scheme", passed: true }],
    history: [{ event: "generated", attempt: 1 }],
  }];
  }));
}

export function markManualEdit(value: unknown, changedSlotIds?: readonly string[]): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const changed = changedSlotIds ? new Set(changedSlotIds) : null;
  return Object.fromEntries(Object.entries(value as Record<string, QuestionProvenance>).map(([slotId, item]) => [slotId, !changed || changed.has(slotId) ? { ...item, lifecycle: "manually_edited", history: [...(item.history ?? []), { event: "manually_edited", attempt: item.attempt ?? 1 }] } : item]));
}

export function markRegenerated(value: unknown, slotId: string, resources?: readonly AssessmentResource[]): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const records = value as Record<string, QuestionProvenance>;
  const current = records[slotId];
  if (!current) return value;
  const attempt = current.attempt + 1;
  const visualEvidence = (resources ?? []).flatMap(resource => resource.payload.kind === "textbook_visual_evidence" ? [{ resourceId: resource.id, textbookId: resource.payload.evidence.textbookId, documentId: resource.payload.evidence.documentId, visualRegionId: resource.payload.evidence.visualRegionId, page: resource.payload.evidence.page }] : []);
  return { ...records, [slotId]: { ...current, ...(resources ? { visualEvidence, scanVisualEvidence: scanVisualEvidence(resources) } : {}), attempt, lifecycle: "regenerated", history: [...current.history, { event: "regenerated", attempt }] } };
}
