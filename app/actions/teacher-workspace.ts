"use server";

import { revalidatePath } from "next/cache";
import { getCurrentAuthUser } from "@/lib/auth-backend";
import { getUserRole } from "@/lib/auth/session";
import { withTrustedTransaction } from "@/lib/db/postgres-client";
import { getTeacherNotifications, searchTeacherWorkspace } from "@/lib/teacher-workspace/repository";
import { requireTeacherWorkspace } from "@/lib/teacher-workspace/context";

export type WorkspaceActionState = { error?: string; success?: string } | undefined;

export async function saveTeacherPreferences(_previous: WorkspaceActionState, form: FormData): Promise<WorkspaceActionState> {
  const { teacherId } = await requireTeacherWorkspace();
  const theme = String(form.get("theme") ?? "");
  const density = String(form.get("density") ?? "");
  const textSize = String(form.get("textSize") ?? "");
  if (!["light","dark","system"].includes(theme) || !["comfortable","compact"].includes(density) || !["normal","large","extra-large"].includes(textSize)) return {error:"Choose a valid appearance setting."};
  await withTrustedTransaction(c => c.query(`insert into public.teacher_workspace_preferences(teacher_id,theme,density,text_size) values($1,$2,$3,$4)
    on conflict(teacher_id) do update set theme=excluded.theme,density=excluded.density,text_size=excluded.text_size,updated_at=now()`, [teacherId,theme,density,textSize]));
  revalidatePath("/teacher", "layout");
  revalidatePath("/teacher/appearance");
  return {success:"Appearance saved to your teacher account."};
}

export async function completeTeacherTour(): Promise<void> {
  const { teacherId } = await requireTeacherWorkspace();
  await withTrustedTransaction(c => c.query(`insert into public.teacher_workspace_preferences(teacher_id,tour_completed_at) values($1,now())
    on conflict(teacher_id) do update set tour_completed_at=coalesce(teacher_workspace_preferences.tour_completed_at,now()),updated_at=now()`, [teacherId]));
  revalidatePath("/teacher", "layout");
}

export async function markTeacherNotificationRead(key: string): Promise<void> {
  const { teacherId } = await requireTeacherWorkspace();
  const current = await getTeacherNotifications(teacherId);
  if (!current.some(item => item.key === key)) throw new Error("Notification is unavailable.");
  await withTrustedTransaction(c => c.query(`insert into public.teacher_notification_reads(teacher_id,notification_key) values($1,$2)
    on conflict(teacher_id,notification_key) do nothing`, [teacherId,key]));
  revalidatePath("/teacher/notifications");
  revalidatePath("/teacher", "layout");
}

export async function markAllTeacherNotificationsRead(): Promise<void> {
  const { teacherId } = await requireTeacherWorkspace();
  const keys = (await getTeacherNotifications(teacherId)).filter(item => !item.read).map(item => item.key);
  if (keys.length) await withTrustedTransaction(c => c.query(`insert into public.teacher_notification_reads(teacher_id,notification_key)
    select $1,unnest($2::text[]) on conflict(teacher_id,notification_key) do nothing`, [teacherId,keys]));
  revalidatePath("/teacher/notifications");
  revalidatePath("/teacher", "layout");
}

export async function findTeacherWorkspace(query: string) {
  const { teacherId } = await requireTeacherWorkspace();
  return searchTeacherWorkspace(teacherId, query);
}

export async function submitTeacherProblem(_previous: WorkspaceActionState, form: FormData): Promise<WorkspaceActionState> {
  const { teacherId } = await requireTeacherWorkspace();
  const subject = String(form.get("subject") ?? "").trim();
  const description = String(form.get("description") ?? "").trim();
  const pagePath = String(form.get("pagePath") ?? "").trim();
  if (subject.length < 5 || subject.length > 160 || description.length < 20 || description.length > 4000) return {error:"Enter a subject and at least 20 characters describing the problem."};
  if (!/^\/teacher(?:\/[a-zA-Z0-9/_?=&-]*)?$/.test(pagePath) || pagePath.length > 500) return {error:"Choose a valid teacher page."};
  const saved = await withTrustedTransaction(async c => {
    const count = await c.query<{count:string}>("select count(*)::text count from public.teacher_problem_reports where teacher_id=$1 and created_at>now()-interval '1 day'", [teacherId]);
    if (Number(count.rows[0].count) >= 5) return false;
    await c.query("insert into public.teacher_problem_reports(teacher_id,subject,description,page_path) values($1,$2,$3,$4)", [teacherId,subject,description,pagePath]);
    return true;
  });
  return saved ? {success:"Report saved for the support team."} : {error:"You have reached the daily report limit. Please try again tomorrow."};
}

export async function publishTeacherAnnouncement(_previous: WorkspaceActionState, form: FormData): Promise<WorkspaceActionState> {
  const user = await getCurrentAuthUser();
  if (!user || await getUserRole() !== "admin") throw new Error("Administrator access required.");
  const title = String(form.get("title") ?? "").trim();
  const body = String(form.get("body") ?? "").trim();
  const linkPath = String(form.get("linkPath") ?? "").trim();
  if (title.length < 3 || title.length > 160 || body.length < 3 || body.length > 3000 || (linkPath && !/^\/(teacher|help)\/[a-zA-Z0-9/_?=&-]*$/.test(linkPath))) return {error:"Check the announcement title, message and internal link."};
  const saved = await withTrustedTransaction(async c => {
    const admin = await c.query<{id:string}>("select id from public.admins where user_id=$1", [user.id]);
    if (!admin.rowCount) throw new Error("Administrator access required.");
    await c.query("insert into public.teacher_system_announcements(title,body,link_path,created_by) values($1,$2,$3,$4)", [title,body,linkPath || null,admin.rows[0].id]);
    return true;
  });
  if (saved) revalidatePath("/teacher", "layout");
  return {success:"Announcement published to teachers."};
}

export async function updateTeacherProblemStatus(form: FormData): Promise<void> {
  const user=await getCurrentAuthUser();
  if(!user || await getUserRole()!=="admin") throw new Error("Administrator access required.");
  const id=String(form.get("id")??"");
  const status=String(form.get("status")??"");
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) || !["open","reviewing","resolved"].includes(status)) throw new Error("Invalid report update.");
  const changed=await withTrustedTransaction(async c=>{
    const admin=await c.query("select id from public.admins where user_id=$1",[user.id]);
    if(!admin.rowCount) throw new Error("Administrator access required.");
    return c.query("update public.teacher_problem_reports set status=$2 where id=$1 returning id",[id,status]);
  });
  if(!changed.rowCount) throw new Error("Report not found.");
  revalidatePath("/admin/teacher-support");
}
