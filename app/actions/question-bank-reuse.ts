"use server";

import { revalidatePath } from "next/cache";
import { getTeacherExamReadContext } from "@/lib/exam-read";
import { withTrustedTransaction } from "@/lib/db/postgres-client";
import { storedContentForDisplayOrThrow } from "@/lib/exam-editor/core";
import { UUID_PATTERN } from "@/lib/admin/validation";
import { persistBankReuse } from "@/lib/question-bank/server-domain";

type CandidateRow = { versionId: string; text: string; marks: number; family: string; difficulty: string | null; cognitive: string | null; lifecycle: string; visual: boolean };

export async function reuseBankVersion(examId: string, slotId: string, versionId: string) {
  const { teacherId } = await getTeacherExamReadContext();
  const result = await persistBankReuse(teacherId, examId, slotId, versionId);
  revalidatePath(`/teacher/exams/${examId}/edit`);
  return result;
}

export async function listBankCandidates(examId: string, slotId: string, search = "") {
  if (!UUID_PATTERN.test(examId) || !slotId || slotId.length > 200) throw new Error("Invalid exam slot.");
  const { teacherId, repository } = await getTeacherExamReadContext();
  const exam = await repository.getTeacherExamForEditing(examId);
  if (!exam) throw new Error("Exam is unavailable.");
  const parsed = storedContentForDisplayOrThrow(exam.content, exam.marking_schemes[0]?.content);
  const slot = parsed.exam.meta.blueprint?.questionSlots.find((item) => item.id === slotId);
  if (!slot) throw new Error("Exam slot is unavailable.");
  const term = search.trim().slice(0, 120);
  return withTrustedTransaction(async client => (await client.query<CandidateRow>(
    `select v.id "versionId",coalesce(v.question_snapshot->>'text','Structured assessment item') text,(v.question_snapshot->>'marks')::int marks,coalesce(v.question_snapshot->>'questionFamily','') family,nullif(v.question_snapshot->>'difficulty','') difficulty,nullif(v.question_snapshot->>'cognitiveDemand','') cognitive,v.lifecycle,(v.question_snapshot ? 'visual' or jsonb_array_length(coalesce(v.question_snapshot->'stimuli','[]'::jsonb))>0) visual from public.question_bank_versions v join public.question_bank_items i on i.id=v.item_id where i.teacher_id=$1::uuid and i.grade_id=$2::uuid and i.subject_id=$3::uuid and v.lifecycle in ('approved','locked') and (v.question_snapshot->>'marks')::int=$4 and coalesce(v.question_snapshot->>'questionFamily','')=$5 and coalesce(v.provenance_snapshot->'curriculumIds','[]'::jsonb) ?| $6::text[] and ($7='' or lower(coalesce(v.question_snapshot->>'text','')) like '%'||lower($7)||'%') order by v.created_at desc limit 24`,
    [teacherId, exam.grade_id, exam.subject_id, slot.targetMarks, slot.questionFamily, slot.curriculumTargetIds, term],
  )).rows);
}
