import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import pg from "pg";

test("paper-first and historical quotas retain ownership, revision, expiry and idempotency rules", async () => {
  const url = process.env.LOCAL_DATABASE_ADMIN_URL;
  if (!url || !new URL(url).pathname.endsWith("_test") || new URL(url).port !== "15436") throw new Error("Requires the disposable acceptance database on 15436");
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query("begin");
    const teachers = (await client.query("select id from public.teachers order by id limit 2")).rows;
    const subject = (await client.query("select id from public.subjects limit 1")).rows[0];
    const grade = (await client.query("select id from public.grades limit 1")).rows[0];
    assert.equal(teachers.length, 2);
    const teacher = teachers[0].id;
    async function paper(initial: boolean) {
      const reservation = randomUUID(), request = randomUUID();
      await client.query("insert into public.ai_operation_reservations(id,teacher_id,operation_type,request_key,status,lease_expires_at) values($1,$2,'generation',$3,'active',now()+interval '5 minutes')", [reservation, teacher, request]);
      const content = { instructions: "Answer all questions", sections: [], meta: { markingStatus: "needs_attention", questionIssues: [], ...(initial ? { markingInitialAllowance: true } : {}) } };
      return (await client.query("select public.persist_generated_exam_and_complete_ai_operation($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,null) id", [teacher,reservation,request,subject.id,grade.id,"Quota fixture",1,10,"easy","Term 1",2026,JSON.stringify(content)])).rows[0].id;
    }
    async function claim(id: string, who: string, key: string, revision = 1) {
      return (await client.query("select * from public.claim_marking_retry($1,$2,$3,$4)", [who,id,key,revision])).rows[0];
    }
    const fresh = await paper(true), old = await paper(false);
    assert.equal((await claim(fresh, teachers[1].id, randomUUID())).outcome, "invalid");
    assert.equal((await claim(fresh, teacher, randomUUID(), 99)).outcome, "stale");
    const key = randomUUID(), first = await claim(fresh, teacher, key);
    assert.equal(first.outcome, "acquired");
    assert.equal((await claim(fresh, teacher, key)).outcome, "duplicate_active");
    assert.equal((await claim(fresh, teacher, randomUUID())).outcome, "busy");
    await client.query("update public.ai_operation_reservations set lease_expires_at=now()-interval '1 second' where id=$1", [first.reservation_id]);
    const second = await claim(fresh, teacher, randomUUID());
    assert.equal(second.outcome, "acquired");
    assert.equal((await claim(fresh, teacher, key)).outcome, "terminal");
    await client.query("select public.fail_ai_operation($1,$2)", [teacher, second.reservation_id]);
    const third = await claim(fresh, teacher, randomUUID());
    assert.equal(third.outcome, "acquired");
    await client.query("select public.fail_ai_operation($1,$2)", [teacher, third.reservation_id]);
    assert.equal((await claim(fresh, teacher, randomUUID())).outcome, "quota_exceeded");
    for (let i = 0; i < 2; i++) {
      const attempt = await claim(old, teacher, randomUUID());
      assert.equal(attempt.outcome, "acquired");
      await client.query("select public.fail_ai_operation($1,$2)", [teacher, attempt.reservation_id]);
    }
    assert.equal((await claim(old, teacher, randomUUID())).outcome, "quota_exceeded");
    const stalePaper = await paper(true), staleKey = randomUUID();
    const staleClaim = await claim(stalePaper, teacher, staleKey);
    await client.query("update public.exams set revision=revision+1 where id=$1", [stalePaper]);
    await client.query("savepoint stale_result");
    await assert.rejects(() => client.query("select public.complete_marking_retry($1,$2,$3,$4,1,$5::jsonb,$6::jsonb)", [teacher,staleClaim.reservation_id,staleKey,stalePaper,"{}",JSON.stringify({ entries: [{ slotId: "q1", number: 1, marks: 1, answer: "4" }] })]), /stale_marking_retry/);
    await client.query("rollback to savepoint stale_result");
    const completePaper = await paper(true), completeKey = randomUUID();
    const completed = await claim(completePaper, teacher, completeKey);
    const revision = (await client.query("select public.complete_marking_retry($1,$2,$3,$4,1,$5::jsonb,$6::jsonb) revision", [teacher,completed.reservation_id,completeKey,completePaper,JSON.stringify({ instructions: "ok", sections: [], meta: {} }),JSON.stringify({ entries: [{ slotId: "q1", number: 1, marks: 1, answer: "4" }] })])).rows[0].revision;
    assert.equal(revision, 2);
    assert.equal((await claim(completePaper, teacher, completeKey, 1)).outcome, "completed");
  } finally { await client.query("rollback"); await client.end(); }
});

