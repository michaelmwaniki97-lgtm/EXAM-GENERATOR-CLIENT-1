import Link from "next/link";
import { Plus } from "lucide-react";
import { getTeacherExamReadRepository } from "@/lib/exam-read";
import { listSectionSourceDrafts } from "@/app/actions/section-source-drafts";
import { TeacherExamLibrary, type LibraryItem } from "@/components/teacher-workspace/teacher-exam-library";

function formatAssessmentType(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, letter => letter.toUpperCase());
}

export default async function TeacherExamsPage() {
  const [rows, savedPlans] = await Promise.all([
    (await getTeacherExamReadRepository()).listTeacherExams(),
    listSectionSourceDrafts(),
  ]);
  const items: LibraryItem[] = [
    ...savedPlans.map(plan => ({
      id: `plan:${plan.id}`,
      href: `/teacher/exams/new?draft=${plan.id}`,
      title: `${plan.gradeName} · ${plan.subjectName}`,
      detail: `${plan.sourceMode === "teacher_scan" ? "Scan source" : "Textbook source"} · Saved exam plan`,
      status: "Saved plan" as const,
      date: plan.updatedAt,
    })),
    ...rows.map(exam => ({
      id: `exam:${exam.id}`,
      href: `/teacher/exams/${exam.id}`,
      title: exam.paper_title || `${exam.grades?.name ?? "Class not set"} · ${exam.subjects?.name ?? "Untitled exam"}`,
      detail: `${formatAssessmentType(exam.exam_type)} · ${exam.term ?? "Term not set"} ${exam.year ?? ""} · ${exam.marks} marks`,
      status: exam.status === "generated" || exam.status === "paid" || exam.status === "downloaded" ? "Generated" as const : "Draft" as const,
      date: exam.created_at,
    })),
  ].sort((a, b) => Date.parse(b.date) - Date.parse(a.date));

  return <div className="teacher-library-page">
    <header className="teacher-page-header"><div><p className="teacher-eyebrow">Your assessments</p><h1>My exams</h1><p>Return to a saved plan, review a paper, or start a new assessment.</p></div><Link href="/teacher/exams/new" className="teacher-primary-action"><Plus size={16} strokeWidth={1.8} aria-hidden="true"/>Create exam</Link></header>
    <TeacherExamLibrary items={items}/>
  </div>;
}
