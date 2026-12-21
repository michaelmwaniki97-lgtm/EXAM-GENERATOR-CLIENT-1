"use server";

import { revalidatePath } from "next/cache";
import { UUID_PATTERN } from "@/lib/admin/validation";
import { getDatabaseBackendName } from "@/lib/db/config";
import { withTrustedTransaction } from "@/lib/db/postgres-client";
import { getTeacherExamReadContext } from "@/lib/exam-read";
import { storedContentForDisplayOrThrow } from "@/lib/exam-editor/core";
import { restorePinnedExamGrounding } from "@/lib/exam-editor/restore-grounding";
import type { GroundingManifest } from "@/lib/grounding/core";
import { assessPaperWithoutMarking } from "@/lib/ai/paper-only";
import { generateExam } from "@/lib/ai/generate-exam";
import { AI_CONFIG } from "@/lib/ai/config";
import type { MarkingSchemeEntry } from "@/lib/ai/generation-core";

type ClaimRow = { outcome: string; reservation_id: string | null; result_revision: number | null };

export async function retryMissingMarking(examId: string, expectedRevision: number, requestId: string): Promise<{ ok: true; revision: number } | { ok: false; error: string }> {
  try {
    if (getDatabaseBackendName() !== "postgres") throw new Error("Targeted marking retry requires the local PostgreSQL backend.");
    if (!UUID_PATTERN.test(examId) || !UUID_PATTERN.test(requestId) || !Number.isInteger(expectedRevision) || expectedRevision < 1) throw new Error("The marking retry request is invalid.");
    if (!AI_CONFIG.apiKey) throw new Error("The AI provider is not configured. The candidate paper remains saved; retry marking after configuring the provider.");
    const { teacherId, repository } = await getTeacherExamReadContext();
    const row = await repository.getTeacherExamForEditing(examId);
    if (!row || row.teacher_id !== teacherId) throw new Error("This exam is unavailable to your account.");
    const previous = await withTrustedTransaction(async client => client.query<{ result_revision: number }>("select result_revision from public.ai_operation_reservations where teacher_id=$1 and request_key=$2 and target_exam_id=$3 and target_slot_id='__marking_scheme__' and status='completed'", [teacherId, requestId, examId]));
    if (Number.isInteger(previous.rows[0]?.result_revision)) return { ok: true, revision: previous.rows[0].result_revision };
    if (row.revision !== expectedRevision) throw new Error("This exam changed in another tab. Refresh before retrying marking.");
    if (row.marking_schemes.length || row.content.meta.markingStatus !== "needs_attention") throw new Error("This exam already has a marking scheme or is not ready for targeted retry.");
    const stored = storedContentForDisplayOrThrow(row.content);
    const blueprint = stored.exam.meta.blueprint;
    const manifest = stored.exam.meta.client1Grounding as GroundingManifest | undefined;
    if (!blueprint || !manifest) throw new Error("The saved blueprint or source manifest is unavailable. Review the paper before retrying.");
    const grounding = await restorePinnedExamGrounding(manifest, row, [...new Set(blueprint.questionSlots.flatMap(slot => slot.curriculumTargetIds))], blueprint);
    const textbookContext = { textbookId: grounding.textbookId, chunks: grounding.textbookEvidence, visuals: grounding.textbookVisualEvidence ?? [] };
    const paper = { instructions: stored.exam.instructions, sections: stored.exam.sections, marking_scheme: [] };
    const checked = assessPaperWithoutMarking(paper, { blueprint, grounding, textbookContext });
    if (checked.hard.length || checked.questionIssues.length) throw new Error(`Correct the flagged paper question before retrying marking: ${[...checked.hard, ...checked.questionIssues][0]}`);
    const claim = await withTrustedTransaction(async client => client.query<ClaimRow>("select * from public.claim_marking_retry($1::uuid,$2::uuid,$3::uuid,$4::integer)", [teacherId, examId, requestId, expectedRevision]));
    const reservation = claim.rows[0];
    if (reservation?.outcome === "completed" && Number.isInteger(reservation.result_revision)) return { ok: true, revision: reservation.result_revision! };
    if (reservation?.outcome !== "acquired" || !reservation.reservation_id) throw new Error(reservation?.outcome === "quota_exceeded" ? "This paper has reached its two targeted marking retries. Correct the marking manually with teacher support." : reservation?.outcome === "stale" ? "The paper changed. Refresh before retrying marking." : "A marking retry is already active or unavailable. Refresh before retrying.");
    const reservationId = reservation.reservation_id;
    const retained = Array.isArray(stored.exam.meta.retainedMarkingEntries) ? stored.exam.meta.retainedMarkingEntries as MarkingSchemeEntry[] : [];
    const safeRetained = retained.filter(entry => { const slot = blueprint.questionSlots.find(item => item.id === entry.slotId); return slot && entry.marks === slot.targetMarks && entry.number === blueprint.questionSlots.indexOf(slot) + 1; });
    try {
      const generated = await generateExam({
        subjectName: blueprint.subjectName, gradeName: blueprint.gradeName, level: blueprint.educationLevel,
        examType: row.exam_type, difficulty: row.difficulty as "easy" | "medium" | "hard", marks: blueprint.totalMarks,
        duration: blueprint.durationMinutes, topics: [], blueprint, grounding, textbookContext,
        preservedSections: stored.exam.sections, retainedMarkingEntries: safeRetained,
      });
      if (generated.markingStatus) {
        const reason = generated.markingFailureReason ?? "marking_response_validation";
        const progress = await withTrustedTransaction(async client => client.query<{ result: number }>("select public.save_failed_marking_retry_progress($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::integer,$6::jsonb,$7::text) as result", [teacherId, reservationId, requestId, examId, expectedRevision, JSON.stringify(generated.retainedMarkingEntries ?? safeRetained), reason]));
        revalidatePath(`/teacher/exams/${examId}`);
        return { ok: false, error: `Marking still needs attention (${reason}). The candidate paper and valid marking entries were kept. ${progress.rows[0]?.result ? "Refresh before another retry." : ""}` };
      }
      const next = { ...stored.exam, meta: { ...stored.exam.meta } };
      delete next.meta.markingStatus; delete next.meta.markingFailureReason; delete next.meta.retainedMarkingEntries; delete next.meta.questionIssues;
      const completed = await withTrustedTransaction(async client => client.query<{ result: number }>("select public.complete_marking_retry($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::integer,$6::jsonb,$7::jsonb) as result", [teacherId, reservationId, requestId, examId, expectedRevision, JSON.stringify(next), JSON.stringify({ entries: generated.marking_scheme })]));
      const revision = completed.rows[0]?.result;
      if (!Number.isInteger(revision)) throw new Error("The marking scheme could not be safely committed.");
      revalidatePath(`/teacher/exams/${examId}`); revalidatePath(`/teacher/exams/${examId}/marking-scheme`); revalidatePath(`/teacher/exams/${examId}/edit`);
      return { ok: true, revision };
    } catch (error) {
      await withTrustedTransaction(async client => client.query("select public.save_failed_marking_retry_progress($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::integer,$6::jsonb,$7::text)", [teacherId, reservationId, requestId, examId, expectedRevision, JSON.stringify(safeRetained), "marking_request_failed"])).catch(() => {});
      await withTrustedTransaction(async client => client.query("select public.fail_ai_operation($1::uuid,$2::uuid)", [teacherId, reservationId])).catch(() => {});
      revalidatePath(`/teacher/exams/${examId}`);
      throw error;
    }
  } catch (error) { return { ok: false, error: error instanceof Error ? error.message : "Marking retry failed. The candidate paper was preserved." }; }
}
