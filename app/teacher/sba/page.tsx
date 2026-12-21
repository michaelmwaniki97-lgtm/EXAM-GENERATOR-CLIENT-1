import Link from "next/link";
import { schoolSbaOwner } from "@/lib/assessment/sba-auth";
import { listSchoolSbaTasks } from "@/lib/assessment/sba-postgres";

export default async function SbaPage() {
  const owner = await schoolSbaOwner();
  const tasks = await listSchoolSbaTasks(owner);
  return <main className="teacher-page space-y-7">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div><p className="text-sm text-accent">CBC/CBE school assessments</p>
        <h2 className="editorial-heading mt-2 text-4xl">School-based assessment</h2>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-foreground/70">Create curriculum-linked tasks, record learner evidence, score rubrics and prepare feedback reports. These are teacher-defined school tasks.</p></div>
      <Link href="/teacher/sba/new" className="rounded-lg bg-accent px-5 py-3 text-sm font-semibold text-white">Create assessment</Link>
    </div>
    <section aria-label="SBA workflow" className="teacher-process-strip">
      <div><strong>01 · My assessments</strong><p>Review drafts and published tasks.</p></div>
      <div><strong>02 · Evidence &amp; scores</strong><p>Open a published task and select a learner.</p></div>
      <div><strong>03 · Learner reports</strong><p>Download reports from fully scored records.</p></div>
    </section>
    <section aria-labelledby="tasks-heading"><h3 id="tasks-heading" className="text-xl font-semibold">My assessments</h3>
      {tasks.length === 0 ? <p className="mt-4 rounded-lg border border-border p-8 text-sm text-foreground/65">No school-based assessment tasks yet.</p> :
        <div className="mt-4 divide-y divide-border rounded-lg border border-border bg-card">{tasks.map(row =>
          <Link key={row.id} href={`/teacher/sba/${row.id}`} className="flex items-center justify-between gap-4 p-4 hover:bg-background/60">
            <span><strong>{row.task.assessment.title}</strong><span className="mt-1 block text-xs text-foreground/60">Grade {row.task.grade} · {row.task.learningAreaName} · {row.task.method}</span></span>
            <span className="teacher-state capitalize"><i aria-hidden="true"/>{row.status}</span>
          </Link>)}</div>}
    </section>
  </main>;
}
