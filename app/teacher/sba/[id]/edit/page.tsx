import Link from "next/link";
import { notFound } from "next/navigation";
import { schoolSbaOwner } from "@/lib/assessment/sba-auth";
import { listSchoolSbaCurriculum, readSchoolSbaTask } from "@/lib/assessment/sba-postgres";
import { SbaTaskForm } from "@/components/sba/sba-task-form";

export default async function EditSbaTaskPage({ params }: { params: Promise<{ id: string }> }) {
  const owner = await schoolSbaOwner();
  const taskId = (await params).id;
  const row = await readSchoolSbaTask(owner, taskId);
  if (row.status !== "draft") notFound();
  const selection = await listSchoolSbaCurriculum(owner, row.grade_id, row.subject_id);
  return <main className="teacher-page max-w-4xl">
    <Link href={`/teacher/sba/${taskId}`} className="text-sm text-accent underline">← Assessment task</Link>
    <h2 className="editorial-heading mt-4 text-4xl">Edit draft task</h2>
    <p className="mt-3 text-sm text-foreground/70">Update the task and rubric before publishing. Grade and learning area remain fixed.</p>
    <SbaTaskForm gradeId={row.grade_id} subjectId={row.subject_id} outcomes={selection.outcomes}
      existing={row.task} taskId={taskId} revision={row.revision} />
  </main>;
}
