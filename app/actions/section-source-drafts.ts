"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { UUID_PATTERN } from "@/lib/admin/validation";
import { withAuthenticatedTransaction, withTrustedTransaction } from "@/lib/db/postgres-client";
import { scanToExamContext } from "@/lib/scan-to-exam/repository";
import type { WizardData } from "@/components/exam-wizard/types";
import { resolveTeacherScanGenerationSource } from "@/lib/scan-to-exam/generation-source";

export async function saveSectionSourceDraft(draftId: string | undefined, data: WizardData): Promise<{ id: string }> {
  const { teacherId } = await scanToExamContext();
  if (draftId && !UUID_PATTERN.test(draftId)) throw new Error("The saved exam plan link is invalid.");
  if (!data || typeof data !== "object" || !Array.isArray(data.sectionSourceAssignments) || !data.sectionSourceAssignments.length) throw new Error("Assign sources to the paper sections before saving this plan.");
  if (data.sourceMode === "teacher_scan") {
    if (!data.scanSessionId || !Number.isInteger(data.scanEvidenceRevision)) throw new Error("Choose a confirmed scan before saving this plan.");
    const source = await resolveTeacherScanGenerationSource({ mode: "teacher_scan", sessionId: data.scanSessionId, evidenceRevision: data.scanEvidenceRevision!, gradeId: data.gradeId, subjectId: data.subjectId });
    const chunks = new Set(source.evidence.map(item => item.chunkId));
    const crops = new Set(source.visuals.map(item => item.cropId));
    for (const section of data.sectionSourceAssignments) {
      if (section.textbookPages?.length || section.scanChunkIds?.some(id => !chunks.has(id)) || section.scanCropIds?.some(id => !crops.has(id)) || section.questionCrops?.some(ref => !crops.has(ref.cropId)) || section.questionSources?.some(ref => ref.textbookPages?.length || ref.scanChunkIds?.some(id => !chunks.has(id) || !section.scanChunkIds?.includes(id))))
        throw new Error("A saved source assignment is incompatible with the confirmed scan. Review its current pages and crops.");
    }
  } else if (data.scanSessionId || data.sectionSourceAssignments.some(section => section.scanChunkIds?.length || section.scanCropIds?.length || section.questionCrops?.length || section.questionSources?.some(ref => ref.scanChunkIds?.length))) {
    throw new Error("Scan assignments cannot be saved in textbook mode.");
  }
  const content = { ...data, scanEvidenceOptions: undefined, scanVisualOptions: undefined };
  const encoded = JSON.stringify(content);
  if (encoded.length > 60_000) throw new Error("The section source plan is too large to save.");
  const id = draftId ?? randomUUID();
  const saved = await withTrustedTransaction(async client => {
    await client.query("select id from public.teachers where id=$1 for update", [teacherId]);
    if (data.scanSessionId) {
      if (!UUID_PATTERN.test(data.scanSessionId)) throw new Error("The scan session reference is invalid.");
      const session = await client.query("select id from public.teacher_scan_sessions where id=$1 and teacher_id=$2 and status<>'archived'", [data.scanSessionId, teacherId]);
      if (!session.rowCount) throw new Error("The scan session is unavailable. Choose an active scan before saving this plan.");
    }
    return client.query<{ id: string }>("insert into public.teacher_exam_section_drafts(id,teacher_id,content) values($1,$2,$3::jsonb) on conflict(id) do update set content=excluded.content,updated_at=now() where teacher_exam_section_drafts.teacher_id=excluded.teacher_id returning id", [id, teacherId, encoded]);
  });
  if (!saved.rowCount) throw new Error("This saved exam plan does not belong to your account.");
  return { id };
}

export type SavedExamPlanListItem = {
  id: string;
  gradeName: string;
  subjectName: string;
  sourceMode: "textbook" | "teacher_scan";
  updatedAt: string;
};

export async function listSectionSourceDrafts(): Promise<SavedExamPlanListItem[]> {
  const { teacherId, userId } = await scanToExamContext();
  const result = await withAuthenticatedTransaction(userId, client =>
    client.query<{
      id: string;
      content: unknown;
      updated_at: Date;
    }>(
      "select id,content,updated_at from public.teacher_exam_section_drafts where teacher_id=$1 order by updated_at desc,id desc",
      [teacherId],
    ),
  );

  return result.rows.map(row => {
    const content =
      row.content && typeof row.content === "object" && !Array.isArray(row.content)
        ? row.content as Record<string, unknown>
        : {};

    return {
      id: row.id,
      gradeName: typeof content.gradeName === "string" && content.gradeName.trim()
        ? content.gradeName
        : "Class not set",
      subjectName: typeof content.subjectName === "string" && content.subjectName.trim()
        ? content.subjectName
        : "Untitled plan",
      sourceMode: content.sourceMode === "teacher_scan" ? "teacher_scan" as const : "textbook" as const,
      updatedAt: new Date(row.updated_at).toISOString(),
    };
  });
}
export async function loadSectionSourceDraft(draftId: string): Promise<WizardData> {
  const { teacherId, userId } = await scanToExamContext();
  if (!UUID_PATTERN.test(draftId)) throw new Error("The saved exam plan link is invalid.");
  const row = await withAuthenticatedTransaction(userId, async client => client.query<{ content: WizardData }>("select content from public.teacher_exam_section_drafts where id=$1 and teacher_id=$2", [draftId, teacherId]));
  if (!row.rowCount || !row.rows[0].content || !Array.isArray(row.rows[0].content.sectionSourceAssignments)) throw new Error("Saved exam plan is unavailable or belongs to another teacher.");
  return row.rows[0].content;
}

export async function discardSectionSourceDraft(draftId: string): Promise<void> {
  if (!UUID_PATTERN.test(draftId)) throw new Error("The saved exam plan link is invalid.");
  const { repository } = await scanToExamContext();
  await repository.discardSavedExamPlan(draftId);
  revalidatePath("/teacher/scan-to-exam");
  revalidatePath("/teacher/exams");
}
