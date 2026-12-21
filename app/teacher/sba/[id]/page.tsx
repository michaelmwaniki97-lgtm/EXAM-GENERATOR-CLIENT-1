import Link from "next/link";
import { schoolSbaOwner } from "@/lib/assessment/sba-auth";
import { listSchoolSbaLearners, listSchoolSbaRecords, readSchoolSbaTask } from "@/lib/assessment/sba-postgres";
import { createSbaLearnerAction, createSbaRecordAction, publishSbaTaskAction } from "@/app/actions/sba";
import { SbaActionForm } from "@/components/sba/sba-action-form";

const input = "mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm";
export default async function SbaTaskPage({ params }: { params: Promise<{ id: string }> }) {
  const owner = await schoolSbaOwner();
  const taskId = (await params).id;
  const row = await readSchoolSbaTask(owner, taskId);
  const [learners, records] = await Promise.all([
    listSchoolSbaLearners(owner, row.grade_id), listSchoolSbaRecords(owner, taskId),
  ]);
  const recorded = new Set(records.map(item => item.record.learnerId));
  return <main className="teacher-page space-y-7">
    <Link href="/teacher/sba" className="text-sm text-accent underline">← My assessments</Link>
    <div><p className="text-sm text-accent">Teacher-defined CBC/CBE task · {row.status}</p>
      <h2 className="editorial-heading mt-2 text-4xl">{row.task.assessment.title}</h2>
      <p className="mt-2 text-sm text-foreground/70">Grade {row.task.grade} · {row.task.learningAreaName} · {row.task.method} · {row.task.assessment.totalMarks} marks</p></div>
    <section className="rounded-lg border border-border bg-card p-5">
      <h3 className="font-semibold">Learner task and rubric</h3>
      <p className="mt-3 whitespace-pre-wrap text-sm">{row.task.assessment.candidateTask}</p>
      <ul className="mt-3 list-inside list-disc text-sm">{row.task.assessment.criteria.map(item =>
        <li key={item.id}>{item.label} · {item.maxMarks} marks</li>)}</ul>
      <div className="mt-5 flex flex-wrap gap-4 text-sm font-semibold text-accent underline">
        <a href={`/api/teacher/sba/${taskId}/pdf?view=candidate`}>Download learner task PDF</a>
        <a href={`/api/teacher/sba/${taskId}/pdf?view=assessor`}>Download assessor guide PDF</a>
      </div>
    </section>
    {row.status === "draft" && <section className="rounded-lg border border-border bg-card p-5">
      <h3 className="mb-3 font-semibold">Publish task</h3>
      <p className="mb-4 text-sm text-foreground/65">Review both PDFs before publishing. The task and rubric become fixed once a learner record exists.</p>
      <Link href={`/teacher/sba/${taskId}/edit`} className="mb-4 inline-block text-sm font-semibold text-accent underline">Edit draft task</Link>
      <SbaActionForm action={publishSbaTaskAction} submitLabel="Publish task">
        <input type="hidden" name="taskId" value={taskId} /><input type="hidden" name="revision" value={row.revision} />
      </SbaActionForm>
    </section>}
    {row.status === "published" && <>
      <section className="grid gap-6 rounded-lg border border-border bg-card p-5 sm:grid-cols-2">
        <div><h3 className="mb-3 font-semibold">Add learner</h3>
          <SbaActionForm action={createSbaLearnerAction} submitLabel="Save learner">
            <input type="hidden" name="taskId" value={taskId} /><input type="hidden" name="gradeId" value={row.grade_id} />
            <label className="block text-sm">Learner code<input required maxLength={80} name="learnerCode" className={input} /></label>
            <label className="block text-sm">Display name<input required maxLength={160} name="displayName" className={input} /></label>
          </SbaActionForm></div>
        <div><h3 className="mb-3 font-semibold">Start learner record</h3>
          <SbaActionForm action={createSbaRecordAction} submitLabel="Start record">
            <input type="hidden" name="taskId" value={taskId} />
            <label className="block text-sm">Learner<select required name="learnerId" className={input}>
              <option value="">Choose learner</option>{learners.filter(item => !recorded.has(item.id)).map(item =>
                <option key={item.id} value={item.id}>{item.display_name} ({item.learner_code})</option>)}
            </select></label>
          </SbaActionForm></div>
      </section>
      <section><h3 className="text-xl font-semibold">Evidence, scores and reports</h3>
        {records.length === 0 ? <p className="mt-3 text-sm text-foreground/65">No learner records for this task yet.</p> :
          <div className="mt-4 divide-y divide-border rounded-lg border border-border bg-card">{records.map(item =>
            <Link key={item.id} href={`/teacher/sba/records/${item.id}`} className="flex justify-between gap-3 p-4 hover:bg-background/60">
              <span>{item.display_name} <span className="text-xs text-foreground/60">({item.learner_code})</span></span>
              <span className="text-sm capitalize">{item.status}</span>
            </Link>)}</div>}
      </section>
    </>}
  </main>;
}
