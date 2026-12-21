import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { closePostgresPool, withAuthenticatedTransaction, withTrustedTransaction } from "../db/postgres-client.ts";
import { getTeacherNotifications, getTeacherPreferences, searchTeacherWorkspace } from "./repository.ts";

const USER_A="00000000-0000-4000-8000-000000000001";
const USER_B="00000000-0000-4000-8000-000000000002";

test("teacher workspace preferences, draft search, notifications and RLS stay owner-scoped", async t=>{
  const draftId=randomUUID();
  const examId=randomUUID();
  const announcementId=randomUUID();
  const [a,b]=await withTrustedTransaction(async c=>{
    const rows=await c.query<{id:string;user_id:string}>("select id,user_id from public.teachers where user_id=any($1::uuid[]) order by user_id",[[USER_A,USER_B]]);
    return rows.rows;
  });
  assert.ok(a?.id && b?.id);
  t.after(async()=>{try{await withTrustedTransaction(async c=>{
    await c.query("delete from public.teacher_notification_reads where teacher_id=$1 and notification_key=$2",[a.id,`draft:${draftId}`]);
    await c.query("delete from public.teacher_exam_section_drafts where id=$1",[draftId]);
    await c.query("delete from public.teacher_notification_reads where teacher_id=$1 and notification_key=any($2::text[])",[a.id,[`exam:${examId}`,`announcement:${announcementId}`]]);
    await c.query("delete from public.teacher_system_announcements where id=$1",[announcementId]);
    await c.query("delete from public.exams where id=$1",[examId]);
    await c.query("delete from public.teacher_workspace_preferences where teacher_id=$1",[a.id]);
  });}finally{await closePostgresPool();}});
  await withTrustedTransaction(async c=>{
    const scope=await c.query<{grade_id:string;subject_id:string}>("select g.id grade_id,s.id subject_id from public.grades g cross join public.subjects s limit 1");
    const admin=await c.query<{id:string}>("select id from public.admins limit 1");
    assert.ok(scope.rows[0] && admin.rows[0]);
    await c.query("insert into public.teacher_workspace_preferences(teacher_id,theme,density,text_size) values($1,'dark','compact','large')",[a.id]);
    await c.query("insert into public.teacher_exam_section_drafts(id,teacher_id,content) values($1,$2,$3::jsonb)",[draftId,a.id,JSON.stringify({gradeName:"Grade 8",subjectName:"Geometry audit draft"})]);
    await c.query("insert into public.teacher_notification_reads(teacher_id,notification_key) values($1,$2)",[a.id,`draft:${draftId}`]);
    await c.query("insert into public.exams(id,teacher_id,grade_id,subject_id,exam_type,marks,duration,difficulty,status,term,year) values($1,$2,$3,$4,'Quiz',20,30,'easy','generated','Term 1',2026)",[examId,a.id,scope.rows[0].grade_id,scope.rows[0].subject_id]);
    await c.query("insert into public.teacher_system_announcements(id,title,body,created_by) values($1,'Maintenance notice','A scheduled maintenance window is confirmed.', $2)",[announcementId,admin.rows[0].id]);
  });
  assert.deepEqual(await getTeacherPreferences(a.id),{theme:"dark",density:"compact",textSize:"large",tourCompleted:false});
  assert.ok((await searchTeacherWorkspace(a.id,"Geometry audit")).some(row=>row.id===draftId&&row.kind==="draft"));
  assert.ok(!(await searchTeacherWorkspace(b.id,"Geometry audit")).some(row=>row.id===draftId));
  const wrong=await withAuthenticatedTransaction(USER_B,c=>c.query("select * from public.teacher_workspace_preferences where teacher_id=$1",[a.id]));
  assert.equal(wrong.rowCount,0);
  const own=await withAuthenticatedTransaction(USER_A,c=>c.query("select * from public.teacher_workspace_preferences where teacher_id=$1",[a.id]));
  assert.equal(own.rowCount,1);
  const notifications=await getTeacherNotifications(a.id);
  assert.ok(notifications.some(item=>item.key===`exam:${examId}`&&item.kind==="job"&&!item.read));
  assert.ok(notifications.some(item=>item.key===`announcement:${announcementId}`&&item.kind==="announcement"&&!item.read));
  assert.ok(!(await getTeacherNotifications(b.id)).some(item=>item.key===`exam:${examId}`));
});
