"use server";

import { revalidatePath } from "next/cache";
import { UUID_PATTERN } from "@/lib/admin/validation";
import { getTeacherExamReadContext } from "@/lib/exam-read";
import { withTrustedTransaction } from "@/lib/db/postgres-client";
import { getDatabaseBackendName } from "@/lib/db/config";
import { storedContentForDisplayOrThrow, type StoredExamContent } from "@/lib/exam-editor/core";
import { assessPaperWithoutMarking } from "@/lib/ai/paper-only";
import { applyPaperEdits, type PaperEdit } from "@/lib/exam-editor/paper-edits";
import type { GeneratedExam } from "@/lib/ai/generation-core";
import { restorePinnedExamGrounding } from "@/lib/exam-editor/restore-grounding";
import type { GroundingManifest } from "@/lib/grounding/core";

export type { PaperEdit } from "@/lib/exam-editor/paper-edits";

export async function savePaperWithoutMarking(examId: string, expectedRevision: number, edits: PaperEdit[]): Promise<{ ok: true; revision: number; questionIssues: string[] } | { ok: false; error: string }> {
  try {
    if (getDatabaseBackendName() !== "postgres") throw new Error("Paper-only editing requires the local PostgreSQL backend.");
    if (!UUID_PATTERN.test(examId) || !Number.isInteger(expectedRevision) || expectedRevision < 1 || !Array.isArray(edits)) throw new Error("The paper edit request is invalid.");
    const { teacherId, repository } = await getTeacherExamReadContext();
    const row = await repository.getTeacherExamForEditing(examId);
    if (!row || row.teacher_id !== teacherId) throw new Error("This exam is unavailable to your account.");
    if (row.status === "paid" || row.status === "downloaded") throw new Error("Downloaded papers are locked for question editing.");
    if (row.revision !== expectedRevision) throw new Error("This exam changed in another tab. Refresh before saving.");
    if (row.marking_schemes.length || row.content.meta.markingStatus !== "needs_attention") throw new Error("This paper now has a marking scheme. Refresh and use the regular editor.");
    const stored = storedContentForDisplayOrThrow(row.content);
    const blueprint = stored.exam.meta.blueprint;
    if (!blueprint) throw new Error("The saved paper has no verified blueprint.");
    const next = applyPaperEdits(stored.exam, edits);
    storedContentForDisplayOrThrow(next);
    const manifest = next.meta.client1Grounding as GroundingManifest | undefined;
    if (!manifest) throw new Error("This paper has no pinned source manifest and cannot be edited safely.");
    const grounding = await restorePinnedExamGrounding(manifest, row, [...new Set(blueprint.questionSlots.flatMap(slot => slot.curriculumTargetIds))], blueprint);
    const assessment = assessPaperWithoutMarking({ instructions: next.instructions, sections: next.sections, marking_scheme: [] } as GeneratedExam, { blueprint, grounding, textbookContext: { textbookId: grounding.textbookId, chunks: grounding.textbookEvidence, visuals: grounding.textbookVisualEvidence ?? [] } });
    if (assessment.hard.length) throw new Error(`Paper edits do not meet the verified blueprint: ${assessment.hard.slice(0, 3).join("; ")}`);
    next.meta = { ...next.meta, questionIssues: assessment.questionIssues, retainedMarkingEntries: [] };
    const result = await withTrustedTransaction(async client => client.query<{ result: number }>("select public.update_paper_without_marking($1::uuid,$2::uuid,$3::integer,$4::jsonb) as result", [examId, teacherId, expectedRevision, JSON.stringify(next)]));
    const revision = result.rows[0]?.result;
    if (!Number.isInteger(revision)) throw new Error("The updated paper could not be confirmed.");
    revalidatePath(`/teacher/exams/${examId}`); revalidatePath(`/teacher/exams/${examId}/edit`);
    return { ok: true, revision, questionIssues: assessment.questionIssues };
  } catch (error) { return { ok: false, error: error instanceof Error ? error.message : "The paper could not be saved." }; }
}

