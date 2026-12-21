import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { closePostgresPool, withTrustedTransaction } from "../db/postgres-client.ts";
import { loadGenerationCheckpoint, readOwnedGenerationProgress, resumeCheckpointedGeneration, saveGenerationBatch } from "./generation-checkpoint.ts";

const OWNER = "00000000-0000-4000-8000-000000000006";
const OTHER = "00000000-0000-4000-8000-000000000001";

test("validated question batches persist, resume once, and remain tenant scoped", async context => {
  context.after(closePostgresPool);
  const people = await withTrustedTransaction(client => client.query<{ id: string; user_id: string }>(
    "select id,user_id from public.teachers where user_id=any($1::uuid[])", [[OWNER, OTHER]],
  ));
  const teacherId = people.rows.find(row => row.user_id === OWNER)?.id;
  const otherId = people.rows.find(row => row.user_id === OTHER)?.id;
  assert.ok(teacherId && otherId && teacherId !== otherId);
  const reservationId = randomUUID(), requestId = randomUUID(), planHash = "a".repeat(64);
  await withTrustedTransaction(client => client.query(`insert into public.ai_operation_reservations
    (id,teacher_id,operation_type,request_key,status,lease_expires_at)
    values($1,$2,'generation',$3,'active',now()+interval '360 seconds')`, [reservationId, teacherId, requestId]));
  context.after(() => withTrustedTransaction(client => client.query("delete from public.ai_operation_reservations where id=$1", [reservationId])));
  const first = { q1: { text: "What is one half of eight?", topic: "Fractions", options: [], selectedVisualId: null } };
  await saveGenerationBatch({ teacherId, reservationId, requestId, planHash, totalSlots: 2, batchIndex: 1, totalBatches: 2, content: first });
  assert.deepEqual(await loadGenerationCheckpoint({ teacherId, reservationId, requestId, planHash, totalSlots: 2 }), first);
  assert.deepEqual(await loadGenerationCheckpoint({ teacherId: otherId, reservationId, requestId, planHash, totalSlots: 2 }), {});
  assert.equal(await readOwnedGenerationProgress(otherId, requestId), null);
  await assert.rejects(() => saveGenerationBatch({ teacherId: otherId, reservationId, requestId, planHash, totalSlots: 2, batchIndex: 2, totalBatches: 2, content: first }), /reservation expired/);
  await withTrustedTransaction(client => client.query("update public.ai_operation_reservations set status='failed',lease_expires_at=now() where id=$1", [reservationId]));
  assert.equal(await resumeCheckpointedGeneration(otherId, requestId), null);
  assert.equal(await resumeCheckpointedGeneration(teacherId, requestId), reservationId);
  assert.equal(await resumeCheckpointedGeneration(teacherId, requestId), null);
  const completed = { ...first, q2: { text: "What is three quarters of eight?", topic: "Fractions", options: [], selectedVisualId: null } };
  await saveGenerationBatch({ teacherId, reservationId, requestId, planHash, totalSlots: 2, batchIndex: 2, totalBatches: 2, content: completed });
  assert.deepEqual(await loadGenerationCheckpoint({ teacherId, reservationId, requestId, planHash, totalSlots: 2 }), completed);
  await assert.rejects(() => loadGenerationCheckpoint({ teacherId, reservationId, requestId, planHash: "b".repeat(64), totalSlots: 2 }), /plan changed/);
  for (let attempt = 2; attempt <= 3; attempt++) {
    await withTrustedTransaction(client => client.query("update public.ai_operation_reservations set status='failed',lease_expires_at=now() where id=$1", [reservationId]));
    assert.equal(await resumeCheckpointedGeneration(teacherId, requestId), reservationId);
  }
  await withTrustedTransaction(client => client.query("update public.ai_operation_reservations set status='failed',lease_expires_at=now() where id=$1", [reservationId]));
  assert.equal(await resumeCheckpointedGeneration(teacherId, requestId), null, "the fourth continuation is denied without a new reservation or charge");
  const rows = await withTrustedTransaction(client => client.query<{ count: string }>("select count(*)::text as count from public.ai_operation_reservations where teacher_id=$1 and request_key=$2 and operation_type='generation'", [teacherId, requestId]));
  assert.equal(rows.rows[0].count, "1", "all continuations reuse the original reservation");
});
