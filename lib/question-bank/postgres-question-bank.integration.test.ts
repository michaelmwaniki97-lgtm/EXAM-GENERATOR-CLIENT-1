import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { closePostgresPool, queryRows, withTrustedTransaction } from "../db/postgres-client.ts";

const USER_A = "00000000-0000-4000-8000-000000000001";
const USER_B = "00000000-0000-4000-8000-000000000002";

test("Question Bank versions are immutable, teacher-scoped snapshots", async (context) => {
  const examA = randomUUID(); const examB = randomUUID(); const itemA = randomUUID(); const itemB = randomUUID(); const v1 = randomUUID(); const v2 = randomUUID(); const foreignVersion = randomUUID();
  let teacherA = ""; let teacherB = ""; let gradeId = ""; let subjectId = "";
  await withTrustedTransaction(async (client) => {
    const teachers = await queryRows<{ id: string; user_id: string }>(client, "select id,user_id from public.teachers where user_id=any($1::uuid[])", [[USER_A, USER_B]]);
    teacherA = teachers.find((teacher) => teacher.user_id === USER_A)?.id ?? "";
    teacherB = teachers.find((teacher) => teacher.user_id === USER_B)?.id ?? "";
    assert.ok(teacherA); assert.ok(teacherB);
    const contextRow = (await queryRows<{ grade_id: string; subject_id: string }>(client, "select grade_id,subject_id from public.strands order by created_at limit 1", []))[0];
    assert.ok(contextRow); gradeId = contextRow.grade_id; subjectId = contextRow.subject_id;
    const baseExam = JSON.stringify({ sections: [], meta: { questionProvenance: {} } });
    await client.query("insert into public.exams(id,teacher_id,grade_id,subject_id,exam_type,marks,duration,difficulty,content,status,term,revision) values($1,$3,$4,$5,'Synthetic',2,30,'easy',$6::jsonb,'generated','Term 1',1),($2,$3,$4,$5,'Synthetic',2,30,'easy',$6::jsonb,'generated','Term 1',1)", [examA, examB, teacherA, gradeId, subjectId, baseExam]);
    await client.query("insert into public.marking_schemes(exam_id,content) values($1,$3::jsonb),($2,$3::jsonb)", [examA, examB, JSON.stringify({ entries: [] })]);
    await client.query("insert into public.question_bank_items(id,teacher_id,grade_id,subject_id,lifecycle) values($1,$2,$3,$4,'approved'),($5,$6,$3,$4,'approved')", [itemA, teacherA, gradeId, subjectId, itemB, teacherB]);
    const questionV1 = { slotId: "slot-1", text: "Version one", marks: 2, visual: { id: "figure-1", kind: "diagram" } };
    const markingV1 = { slotId: "slot-1", answer: "V1 marking", allocations: [{ marks: 2, description: "Correct" }] };
    const provenanceV1 = { curriculumIds: ["topic-1"], evidence: [{ chunkId: "chunk-1", pageStart: 4, pageEnd: 5 }] };
    const insertVersion = "insert into public.question_bank_versions(id,item_id,version_number,source_exam_id,source_slot_id,question_snapshot,marking_snapshot,provenance_snapshot,lifecycle,created_by,approved_by,approved_at) values($1,$2,$3,$4,'slot-1',$5::jsonb,$6::jsonb,$7::jsonb,'approved',$8,$8,now())";
    await client.query(insertVersion, [v1, itemA, 1, examA, JSON.stringify(questionV1), JSON.stringify(markingV1), JSON.stringify(provenanceV1), teacherA]);
    await client.query(insertVersion, [v2, itemA, 2, examB, JSON.stringify({ ...questionV1, text: "Version two" }), JSON.stringify(markingV1), JSON.stringify(provenanceV1), teacherA]);
    await client.query("insert into public.question_bank_versions(id,item_id,version_number,source_exam_id,source_slot_id,question_snapshot,marking_snapshot,provenance_snapshot,lifecycle,created_by,approved_by,approved_at) values($1,$2,1,$3,'foreign-slot',$4::jsonb,$5::jsonb,$6::jsonb,'approved',$7,$7,now())", [foreignVersion, itemB, examB, JSON.stringify(questionV1), JSON.stringify(markingV1), JSON.stringify(provenanceV1), teacherB]);
    await client.query("update public.exams set content=$2::jsonb where id=$1", [examA, JSON.stringify({ sections: [{ questions: [{ ...questionV1, bankVersionId: v1 }] }], meta: { questionProvenance: { "slot-1": { bankVersionId: v1, ...provenanceV1 } } } })]);
    await client.query("update public.exams set content=$2::jsonb where id=$1", [examB, JSON.stringify({ sections: [{ questions: [{ ...questionV1, text: "Version two", bankVersionId: v2 }] }], meta: { questionProvenance: { "slot-1": { bankVersionId: v2, ...provenanceV1 } } } })]);
  });
  context.after(async () => {
    try { await withTrustedTransaction(async (client) => { await client.query("select set_config('app.allow_question_bank_version_cleanup','on',true)"); await client.query("delete from public.question_bank_versions where id=any($1::uuid[])", [[v1, v2, foreignVersion]]); await client.query("delete from public.question_bank_items where id=any($1::uuid[])", [[itemA, itemB]]); await client.query("delete from public.exams where id=any($1::uuid[])", [[examA, examB]]); }); }
    finally { await closePostgresPool(); }
  });
  await assert.rejects(() => withTrustedTransaction((client) => client.query("update public.question_bank_versions set question_snapshot='{}'::jsonb where id=$1", [v1])), /immutable/i);
  const rows = await withTrustedTransaction(async (client) => queryRows<{ id: string; question_snapshot: { text: string; visual: { id: string } }; marking_snapshot: { answer: string }; provenance_snapshot: { evidence: Array<{ chunkId: string }> } }>(client, "select id,question_snapshot,marking_snapshot,provenance_snapshot from public.question_bank_versions where item_id=$1 order by version_number", [itemA]));
  assert.equal(rows.length, 2); assert.equal(rows[0].question_snapshot.text, "Version one"); assert.equal(rows[0].question_snapshot.visual.id, "figure-1"); assert.equal(rows[0].marking_snapshot.answer, "V1 marking"); assert.equal(rows[0].provenance_snapshot.evidence[0].chunkId, "chunk-1"); assert.equal(rows[1].question_snapshot.text, "Version two");
  const own = await withTrustedTransaction(async (client) => queryRows<{ id: string }>(client, "select v.id from public.question_bank_versions v join public.question_bank_items i on i.id=v.item_id where v.id=$1 and i.teacher_id=$2", [v1, teacherA]));
  const foreign = await withTrustedTransaction(async (client) => queryRows<{ id: string }>(client, "select v.id from public.question_bank_versions v join public.question_bank_items i on i.id=v.item_id where v.id=$1 and i.teacher_id=$2", [foreignVersion, teacherA]));
  assert.equal(own.length, 1); assert.equal(foreign.length, 0);
});
