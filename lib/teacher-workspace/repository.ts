import "server-only";

import { withTrustedTransaction } from "../db/postgres-client.ts";

export type TeacherPreferences = { theme: "light" | "dark" | "system"; density: "comfortable" | "compact"; textSize: "normal" | "large" | "extra-large"; tourCompleted: boolean };
export type TeacherNotification = { key: string; title: string; body: string; href: string; occurredAt: string; read: boolean; kind: "announcement" | "job" | "alert" };
export type TeacherSearchResult = { id: string; kind: "exam" | "draft" | "question" | "textbook"; title: string; detail: string; href: string; updatedAt: string };

export async function getTeacherPreferences(teacherId: string): Promise<TeacherPreferences> {
  const result = await withTrustedTransaction(c => c.query<{theme: TeacherPreferences["theme"]; density: TeacherPreferences["density"]; text_size: TeacherPreferences["textSize"]; tour_completed_at: Date | null}>(
    "select theme,density,text_size,tour_completed_at from public.teacher_workspace_preferences where teacher_id=$1", [teacherId]));
  const row = result.rows[0];
  return { theme: row?.theme ?? "system", density: row?.density ?? "comfortable", textSize: row?.text_size ?? "normal", tourCompleted: Boolean(row?.tour_completed_at) };
}

export async function getTeacherNotifications(teacherId: string): Promise<TeacherNotification[]> {
  const result = await withTrustedTransaction(c => c.query<{key:string;title:string;body:string;href:string;occurred_at:Date;kind:TeacherNotification["kind"];read:boolean}>(`
    with events as (
      select 'announcement:'||a.id::text as key,a.title,a.body,coalesce(a.link_path,'/teacher/notifications') as href,a.published_at as occurred_at,'announcement'::text as kind
      from public.teacher_system_announcements a where a.published_at<=now() and (a.expires_at is null or a.expires_at>now())
      union all
      select 'exam:'||e.id::text,'Exam ready for review',coalesce(s.name,'Your exam')||' has finished generating. Review its questions and marking before use.',
        '/teacher/exams/'||e.id::text,e.created_at,'job'
      from public.exams e left join public.subjects s on s.id=e.subject_id
      where e.teacher_id=$1 and e.status in ('generated','paid','downloaded')
      union all
      select 'note:'||n.id::text||':'||n.revision::text,
        case when n.status='failed' then 'Teaching note processing failed' else 'Teaching note is ready' end,
        case when n.status='failed' then coalesce(nullif(n.processing_error,''),'Open Teaching notes to retry processing.') else n.title||' can now be used as a source.' end,
        '/teacher/notes',n.updated_at,case when n.status='failed' then 'alert' else 'job' end
      from public.teacher_note_documents n where n.teacher_id=$1 and n.status in ('ready','failed')
    ) select e.*,r.read_at is not null as read from events e
    left join public.teacher_notification_reads r on r.teacher_id=$1 and r.notification_key=e.key
    order by e.occurred_at desc limit 60`, [teacherId]));
  return result.rows.map(r => ({ key:r.key,title:r.title,body:r.body,href:r.href,occurredAt:new Date(r.occurred_at).toISOString(),kind:r.kind,read:r.read }));
}

export async function searchTeacherWorkspace(teacherId: string, rawQuery: string): Promise<TeacherSearchResult[]> {
  const query = rawQuery.trim().slice(0, 100);
  if (query.length < 2) return [];
  const result = await withTrustedTransaction(c => c.query<{id:string;kind:TeacherSearchResult["kind"];title:string;detail:string;href:string;updated_at:Date}>(`
    select * from (
      select e.id::text id,'exam'::text kind,coalesce(s.name,'Exam')||' · '||coalesce(g.name,'Class') title,
        e.exam_type||' · '||e.status detail,'/teacher/exams/'||e.id::text href,e.created_at updated_at
      from public.exams e left join public.subjects s on s.id=e.subject_id left join public.grades g on g.id=e.grade_id
      where e.teacher_id=$1 and position(lower($2) in lower(coalesce(s.name,'')||' '||coalesce(g.name,'')||' '||e.exam_type))>0
      union all
      select d.id::text,'draft',coalesce(d.content->>'subjectName','Exam plan')||' · '||coalesce(d.content->>'gradeName','Class'),
        'Saved exam plan','/teacher/exams/new?draft='||d.id::text,d.updated_at
      from public.teacher_exam_section_drafts d where d.teacher_id=$1 and position(lower($2) in lower(coalesce(d.content->>'subjectName','')||' '||coalesce(d.content->>'gradeName','')||' draft'))>0
      union all
      select i.id::text,'question',left(coalesce(v.question_snapshot->>'text','Question'),140),
        coalesce(s.name,'Subject')||' · '||i.lifecycle,'/teacher/question-bank/'||i.id::text,i.updated_at
      from public.question_bank_items i join public.subjects s on s.id=i.subject_id
      join lateral (select question_snapshot from public.question_bank_versions where item_id=i.id order by version_number desc limit 1) v on true
      where i.teacher_id=$1 and position(lower($2) in lower(coalesce(v.question_snapshot->>'text','')||' '||s.name))>0
      union all
      select t.id::text,'textbook',t.name,coalesce(t.publisher,'Authorized textbook')||' · '||g.name,
        '/teacher/exams/new',max(d.processed_at) updated_at
      from public.textbooks t join public.grades g on g.id=t.grade_id join public.textbook_documents d on d.textbook_id=t.id
      where d.processing_status='ready' and d.client1_authorized and position(lower($2) in lower(t.name||' '||coalesce(t.publisher,'')||' '||g.name))>0
      group by t.id,t.name,t.publisher,g.name
    ) items order by updated_at desc nulls last limit 40`, [teacherId, query]));
  return result.rows.map(r => ({id:r.id,kind:r.kind,title:r.title,detail:r.detail,href:r.href,updatedAt:new Date(r.updated_at ?? 0).toISOString()}));
}
