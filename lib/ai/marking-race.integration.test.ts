import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";

test("two connections serialize marking claims and completion without deadlock", async () => {
  const url = process.env.LOCAL_DATABASE_ADMIN_URL!;
  if (new URL(url).port !== "15436" || !new URL(url).pathname.endsWith("_test")) throw Error("Disposable clone only");
  const a = new pg.Client({ connectionString: url }), b = new pg.Client({ connectionString: url });
  await a.connect(); await b.connect();
  const id = randomUUID();
  try {
    const { rows: [source] } = await a.query("select * from public.exams where id='9d493561-7926-45ce-bb8c-fd841def76ac'");
    const paper = { ...source.content, meta: { ...source.content.meta, markingStatus: "needs_attention", markingInitialAllowance: true } };
    await a.query("insert into public.exams(id,teacher_id,subject_id,grade_id,exam_type,marks,duration,difficulty,term,year,status,content) values($1,$2,$3,$4,'DISPOSABLE RACE FIXTURE',$5,$6,$7,$8,$9,'generated',$10)", [id,source.teacher_id,source.subject_id,source.grade_id,source.marks,source.duration,source.difficulty,source.term,source.year,JSON.stringify(paper)]);
    const key = randomUUID();
    const args = [source.teacher_id,id,key,1];
    const [first, second] = await Promise.all([a.query("select * from public.claim_marking_retry($1,$2,$3,$4)", args), b.query("select * from public.claim_marking_retry($1,$2,$3,$4)", args)]);
    assert.deepEqual([first.rows[0].outcome,second.rows[0].outcome].sort(), ["acquired","duplicate_active"]);
    const reservation = first.rows[0].reservation_id;
    await a.query("begin"); await b.query("begin");
    await a.query("set local statement_timeout='5s'"); await b.query("set local statement_timeout='5s'");
    await a.query("select id from public.teachers where id=$1 for update", [source.teacher_id]);
    const competing = b.query("select * from public.claim_marking_retry($1,$2,$3,1)", [source.teacher_id,id,randomUUID()]);
    const completed = await a.query("select public.complete_marking_retry($1,$2,$3,$4,1,$5,$6) revision", [source.teacher_id,reservation,key,id,JSON.stringify({ ...paper, meta: { ...paper.meta, markingStatus: undefined } }),JSON.stringify({ entries: [{ slotId: "fixture", marks: 1, answer: "4" }] })]);
    assert.equal(completed.rows[0].revision, 2);
    await a.query("commit");
    assert.equal((await competing).rows[0].outcome,"invalid");
    await b.query("rollback");
  } finally {
    await a.query("rollback"); await b.query("rollback");
    await a.query("delete from public.ai_operation_reservations where target_exam_id=$1", [id]);
    await a.query("delete from public.marking_schemes where exam_id=$1", [id]);
    await a.query("delete from public.exams where id=$1", [id]);
    await a.end(); await b.end();
  }
});

