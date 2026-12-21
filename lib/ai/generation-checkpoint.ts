import "server-only";
import { createHash } from "node:crypto";
import { withTrustedTransaction } from "../db/postgres-client.ts";
import type { GenerateExamParams } from "./generate-exam.ts";
import type { ServerQuestionContent } from "./generation-core.ts";

type Checkpoint = { plan_sha256: string; question_content: Record<string, ServerQuestionContent>; accepted_slots: number; total_slots: number };
export class GenerationPlanChangedError extends Error {
  constructor() { super("The saved generation plan changed. Review the source assignments and start a new request."); }
}
export type GenerationStage = "preparing_sources" | "generating_questions" | "validating_questions" | "preparing_marking";

export function generationPlanHash(params: GenerateExamParams): string {
  return createHash("sha256").update(JSON.stringify({
    blueprint: params.blueprint,
    topics: params.topics,
    grounding: params.grounding,
    textbookContext: params.textbookContext,
    questionStyleEvidence: params.questionStyleEvidence,
    markingStyleEvidence: params.markingStyleEvidence,
    visualEvidenceIntent: params.visualEvidenceIntent,
  })).digest("hex");
}

export async function loadGenerationCheckpoint(input: { teacherId: string; reservationId: string; requestId: string; planHash: string; totalSlots: number }): Promise<Record<string, ServerQuestionContent>> {
  return withTrustedTransaction(async client => {
    const rows = await client.query<Checkpoint>(`select plan_sha256,question_content,accepted_slots,total_slots
      from public.ai_generation_checkpoints where reservation_id=$1 and teacher_id=$2 and request_key=$3`,
      [input.reservationId, input.teacherId, input.requestId]);
    const checkpoint = rows.rows[0];
    if (!checkpoint) return {};
    if (checkpoint.plan_sha256 !== input.planHash || checkpoint.total_slots !== input.totalSlots ||
        Object.keys(checkpoint.question_content).length !== checkpoint.accepted_slots)
      throw new GenerationPlanChangedError();
    return checkpoint.question_content;
  });
}

export async function saveGenerationBatch(input: { teacherId: string; reservationId: string; requestId: string; planHash: string; totalSlots: number; batchIndex: number; totalBatches: number; content: Record<string, ServerQuestionContent> }): Promise<void> {
  if (Object.keys(input.content).length > input.totalSlots || JSON.stringify(input.content).length > 2_000_000)
    throw new Error("Generated batch progress exceeded its safe storage limit.");
  await withTrustedTransaction(async client => {
    const reservation = await client.query(`select id from public.ai_operation_reservations
      where id=$1 and teacher_id=$2 and request_key=$3 and operation_type='generation' and status='active' and lease_expires_at>now() for update`,
      [input.reservationId, input.teacherId, input.requestId]);
    if (!reservation.rowCount) throw new Error("Generation reservation expired before the batch could be saved.");
    const saved = await client.query(`insert into public.ai_generation_checkpoints
      (reservation_id,teacher_id,request_key,plan_sha256,question_content,accepted_slots,total_slots,stage,batch_index,total_batches)
      values($1,$2,$3,$4,$5::jsonb,$6,$7,'generating_questions',$8,$9)
      on conflict(reservation_id) do update set
        question_content=excluded.question_content,accepted_slots=excluded.accepted_slots,
        stage=excluded.stage,batch_index=excluded.batch_index,total_batches=excluded.total_batches,updated_at=now()
      where public.ai_generation_checkpoints.plan_sha256=excluded.plan_sha256
        and public.ai_generation_checkpoints.teacher_id=excluded.teacher_id
        and public.ai_generation_checkpoints.request_key=excluded.request_key
        and public.ai_generation_checkpoints.accepted_slots<=excluded.accepted_slots
      returning reservation_id`,
      [input.reservationId, input.teacherId, input.requestId, input.planHash, JSON.stringify(input.content), Object.keys(input.content).length, input.totalSlots, input.batchIndex, input.totalBatches]);
    if (!saved.rowCount) throw new Error("Generation progress no longer matches the fixed exam plan.");
  });
}

export async function setGenerationStage(input: { teacherId: string; reservationId: string; requestId: string; stage: GenerationStage }) {
  await withTrustedTransaction(client => client.query(`update public.ai_generation_checkpoints set stage=$4,updated_at=now()
    where reservation_id=$1 and teacher_id=$2 and request_key=$3`,
    [input.reservationId, input.teacherId, input.requestId, input.stage]));
}

export async function resumeCheckpointedGeneration(teacherId: string, requestId: string): Promise<string | null> {
  return withTrustedTransaction(async client => {
    await client.query("select id from public.teachers where id=$1 for update", [teacherId]);
    const existing = await client.query<{ id: string; status: string; resume_count: number }>(`select r.id,r.status,c.resume_count
      from public.ai_operation_reservations r join public.ai_generation_checkpoints c on c.reservation_id=r.id
      where r.teacher_id=$1 and r.request_key=$2 and r.operation_type='generation' for update of r,c`, [teacherId, requestId]);
    const row = existing.rows[0];
    if (!row || !["failed", "expired"].includes(row.status) || row.resume_count >= 3) return null;
    const busy = await client.query(`select 1 from public.ai_operation_reservations where teacher_id=$1 and operation_type='generation' and status='active' limit 1`, [teacherId]);
    if (busy.rowCount) return null;
    await client.query(`update public.ai_operation_reservations set status='active',lease_expires_at=now()+interval '360 seconds',completed_at=null where id=$1`, [row.id]);
    await client.query("update public.ai_generation_checkpoints set resume_count=resume_count+1,updated_at=now() where reservation_id=$1", [row.id]);
    return row.id;
  });
}

export async function readOwnedGenerationProgress(teacherId: string, requestId: string) {
  return withTrustedTransaction(async client => {
    const row = await client.query<{ stage: GenerationStage; accepted_slots: number; total_slots: number; batch_index: number; total_batches: number }>(`select c.stage,c.accepted_slots,c.total_slots,c.batch_index,c.total_batches
      from public.ai_generation_checkpoints c join public.ai_operation_reservations r on r.id=c.reservation_id
      where c.teacher_id=$1 and c.request_key=$2 and r.teacher_id=$1`, [teacherId, requestId]);
    return row.rows[0] ?? null;
  });
}
