import Link from "next/link";
import { ArrowUpRight, BookOpen, Plus } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";
import { getTeacherExamReadRepository } from "@/lib/exam-read";
import { getIdentityReadRepository } from "@/lib/identity-read";
import { getDatabaseBackendName } from "@/lib/db/config";
import { listSectionSourceDrafts } from "@/app/actions/section-source-drafts";
import { getTeacherNotifications, getTeacherPreferences } from "@/lib/teacher-workspace/repository";
import { WelcomeTour } from "@/components/teacher-workspace/welcome-tour";
import { RecentWork, type RecentWorkItem } from "@/components/teacher-workspace/recent-work";

function greeting() {
  const hour = Number(new Intl.DateTimeFormat("en-KE", { timeZone: "Africa/Nairobi", hour: "numeric", hourCycle: "h23" }).format(new Date()));
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

function dateLabel(value: string) {
  return new Intl.DateTimeFormat("en-KE", { timeZone: "Africa/Nairobi", day: "numeric", month: "short", year: "numeric" }).format(new Date(value));
}

export default async function TeacherDashboardPage() {
  const identityRepository = await getIdentityReadRepository();
  const examRepository = await getTeacherExamReadRepository();
  const [user, teacher, profile, identity, exams] = await Promise.all([
    getCurrentUser(),
    identityRepository.getTeacherHeaderProfile(),
    identityRepository.getTeacherProfile(),
    identityRepository.getTeacherIdentity(),
    examRepository.listTeacherExams(),
  ]);
  const workspace = getDatabaseBackendName() === "postgres" && identity
    ? await Promise.all([listSectionSourceDrafts(), getTeacherPreferences(identity.id), getTeacherNotifications(identity.id)])
    : null;
  const plans = workspace?.[0] ?? [];
  const preferences = workspace?.[1];
  const notifications = workspace?.[2] ?? [];
  const unreadCount = notifications.filter(item => !item.read).length;
  const name = teacher?.name?.trim() || user?.email?.split("@")[0] || "Teacher";
  const firstName = name.split(/\s+/)[0];
  const recent: RecentWorkItem[] = [
    ...plans.map(plan => ({ id: `plan:${plan.id}`, kind: "plan" as const, title: `${plan.gradeName} · ${plan.subjectName}`, detail: plan.sourceMode === "teacher_scan" ? "Scan source" : "Textbook source", href: `/teacher/exams/new?draft=${plan.id}`, date: plan.updatedAt, status: "Saved plan" })),
    ...exams.map(exam => ({ id: `exam:${exam.id}`, kind: "exam" as const, title: `${exam.grades?.name ?? "Grade not set"} · ${exam.subjects?.name ?? "Untitled exam"}`, detail: exam.exam_type.replaceAll("_", " "), href: `/teacher/exams/${exam.id}`, date: exam.created_at, status: exam.status.charAt(0).toUpperCase() + exam.status.slice(1) })),
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()).slice(0, 5);
  const latestExam = exams[0];
  const latestAlert = notifications.find(item => !item.read) ?? notifications[0];
  const missingProfile = !profile?.school || !profile?.phone;

  return <div className="teacher-dashboard">
    <section className="teacher-dashboard-heading"><div><p className="teacher-eyebrow">{new Intl.DateTimeFormat("en-KE", { timeZone: "Africa/Nairobi", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date())}</p><h1>{greeting()}, {firstName}.</h1><p className="teacher-intro">{teacher?.school ? `Pick up where you left off at ${teacher.school}.` : "Pick up where you left off in your teacher workspace."}</p></div><Link href="/teacher/exams/new" className="teacher-primary-action"><Plus size={16} strokeWidth={1.8} aria-hidden="true"/>Create exam</Link></section>

    {preferences && !preferences.tourCompleted && <WelcomeTour/>}

    <section aria-label="Your work at a glance" className="teacher-dashboard-counts"><div><strong>{plans.length}</strong><span>saved {plans.length === 1 ? "plan" : "plans"}</span></div><div><strong>{exams.length}</strong><span>{exams.length === 1 ? "exam" : "exams"}</span></div><div><strong>{unreadCount}</strong><span>unread {unreadCount === 1 ? "alert" : "alerts"}</span></div></section>

    <section aria-labelledby="teacher-work-title"><div className="teacher-section-heading"><h2 id="teacher-work-title">Your work</h2><Link href="/teacher/exams">View all exams <ArrowUpRight size={15} aria-hidden="true"/></Link></div><RecentWork items={recent}/></section>

    <div className="teacher-dashboard-panels">
      <section className="teacher-quiet-panel" aria-labelledby="continue-title"><h2 id="continue-title">Continue working</h2><div className="teacher-shortcut-list">
        {plans.slice(0, 2).map(plan => <Link key={plan.id} href={`/teacher/exams/new?draft=${plan.id}`}><span className="teacher-shortcut-dot"/><span><strong>Resume {plan.gradeName} {plan.subjectName}</strong><small>Saved plan · {dateLabel(plan.updatedAt)}</small></span></Link>)}
        {latestExam && <Link href={`/teacher/exams/${latestExam.id}`}><span className="teacher-shortcut-dot"/><span><strong>Open {latestExam.grades?.name ?? "latest"} {latestExam.subjects?.name ?? "exam"}</strong><small>{latestExam.exam_type.replaceAll("_", " ")} · {dateLabel(latestExam.created_at)}</small></span></Link>}
        {missingProfile && <Link href="/teacher/profile"><span className="teacher-shortcut-dot"/><span><strong>Complete your teacher profile</strong><small>Add {(!profile?.school && !profile?.phone) ? "school and phone details" : !profile?.school ? "your school" : "your phone number"}</small></span></Link>}
        {!plans.length && !latestExam && !missingProfile && <p className="teacher-empty-note">Your recent plans and exams will appear here.</p>}
      </div></section>
      <section className="teacher-quiet-panel" aria-labelledby="workspace-title"><h2 id="workspace-title">From your workspace</h2>{latestAlert ? <Link href="/teacher/notifications" className="teacher-alert-row"><span className="teacher-shortcut-dot"/><span><strong>{latestAlert.title}</strong><small>{latestAlert.read ? "Notification" : "Unread notification"}</small></span></Link> : <p className="teacher-empty-note">No new alerts in your workspace.</p>}<div className="teacher-source-note"><strong>Source before questions</strong><p>Prepare teaching notes or reviewed pages to ground your next paper.</p><Link href="/teacher/notes"><BookOpen size={15} aria-hidden="true"/>Open teaching notes <ArrowUpRight size={14} aria-hidden="true"/></Link></div></section>
    </div>
  </div>;
}
