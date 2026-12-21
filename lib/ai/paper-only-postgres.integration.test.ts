import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import pg from "pg";

test("local PostgreSQL persists a paper without a scheme, edits it, then attaches targeted marking atomically", async () => {
  const databaseUrl = process.env.LOCAL_DATABASE_ADMIN_URL;
  if (!databaseUrl || !new URL(databaseUrl).pathname.endsWith("_test")) throw new Error("This integration test requires a disposable *_test database.");
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query("begin");
    const teachers = (await client.query<{ id: string }>("select id from public.teachers order by id limit 2")).rows;
    const subject = (await client.query<{ id: string }>("select id from public.subjects order by id limit 1")).rows[0];
    const grade = (await client.query<{ id: string }>("select id from public.grades order by id limit 1")).rows[0];
    assert.ok(teachers.length >= 2 && subject && grade);
    const teacherId = teachers[0].id, otherTeacherId = teachers[1].id;
    const requestId = randomUUID(), reservationId = randomUUID();
    await client.query("insert into public.ai_operation_reservations(id,teacher_id,operation_type,request_key,status,lease_expires_at) values($1,$2,'generation',$3,'active',now()+interval '5 minutes')", [reservationId, teacherId, requestId]);
    const paper = { instructions: "Answer all questions.", sections: [{ id: "s1", title: "Written", questions: [{ slotId: "q1", number: 1, text: "What is 2 + 2?", marks: 1 }] }], meta: { markingStatus: "needs_attention", questionIssues: [], retainedMarkingEntries: [] } };
    const examId = (await client.query<{ result: string }>("select public.persist_generated_exam_and_complete_ai_operation($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13::jsonb) as result", [teacherId, reservationId, requestId, subject.id, grade.id, "Local Fixture", 1, 10, "easy", "Term 1", 2026, JSON.stringify(paper), null])).rows[0].result;
    assert.equal((await client.query("select count(*)::integer n from public.marking_schemes where exam_id=$1", [examId])).rows[0].n, 0);
    assert.equal((await client.query("select status from public.exams where id=$1", [examId])).rows[0].status, "generated");
    await assert.rejects(() => client.query("select public.update_paper_without_marking($1,$2,1,$3::jsonb)", [examId, otherTeacherId, JSON.stringify(paper)]), /exam_not_editable/);
    await client.query("rollback"); await client.query("begin");
    // The unauthorized call aborts its transaction; create a fresh isolated fixture.
    const reservation2 = randomUUID(), request2 = randomUUID();
    await client.query("insert into public.ai_operation_reservations(id,teacher_id,operation_type,request_key,status,lease_expires_at) values($1,$2,'generation',$3,'active',now()+interval '5 minutes')", [reservation2, teacherId, request2]);
    const id = (await client.query<{ result: string }>("select public.persist_generated_exam_and_complete_ai_operation($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13::jsonb) as result", [teacherId, reservation2, request2, subject.id, grade.id, "Local Fixture", 1, 10, "easy", "Term 1", 2026, JSON.stringify(paper), null])).rows[0].result;
    assert.equal((await client.query<{ result: number }>("select public.update_paper_without_marking($1,$2,1,$3::jsonb) as result", [id, teacherId, JSON.stringify(paper)])).rows[0].result, 2);
    const retryKey = randomUUID();
    const claim = (await client.query<{ outcome: string; reservation_id: string }>("select * from public.claim_marking_retry($1,$2,$3,2)", [teacherId, id, retryKey])).rows[0];
    assert.equal(claim.outcome, "acquired");
    const completed = { ...paper, meta: {} };
    assert.equal((await client.query<{ result: number }>("select public.complete_marking_retry($1,$2,$3,$4,2,$5::jsonb,$6::jsonb) as result", [teacherId, claim.reservation_id, retryKey, id, JSON.stringify(completed), JSON.stringify({ entries: [{ slotId: "q1", number: 1, marks: 1, answer: "4" }] })])).rows[0].result, 3);
    assert.equal((await client.query("select count(*)::integer n from public.marking_schemes where exam_id=$1", [id])).rows[0].n, 1);
    await client.query("rollback");
  } finally { await client.query("rollback").catch(() => {}); await client.end(); }
});
