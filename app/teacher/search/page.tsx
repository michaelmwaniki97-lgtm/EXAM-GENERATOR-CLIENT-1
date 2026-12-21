import Link from "next/link";
import { searchTeacherWorkspace } from "@/lib/teacher-workspace/repository";
import { requireTeacherWorkspace } from "@/lib/teacher-workspace/context";

export default async function TeacherSearchPage({searchParams}:{searchParams:Promise<{q?:string}>}) {
  const {teacherId}=await requireTeacherWorkspace();
  const q=(await searchParams).q?.trim()??"";
  const results=await searchTeacherWorkspace(teacherId,q);
  return <div className="teacher-page space-y-6"><div><h2 className="text-2xl font-bold">Search your workspace</h2><p className="mt-1 text-sm text-foreground/65">Exams, saved plans and questions belong to your account. Textbooks appear only after publication.</p></div><form className="flex gap-2"><input name="q" defaultValue={q} minLength={2} maxLength={100} aria-label="Search terms" placeholder="Search by subject, question or source" className="min-w-0 flex-1 rounded-lg border border-border bg-card px-4 py-2"/><button className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white">Search</button></form>{q.length>=2?<div className="divide-y divide-border rounded-lg border border-border bg-card">{results.length?results.map(item=><Link key={`${item.kind}:${item.id}`} href={item.href} className="block p-4 hover:bg-background"><span className="block font-semibold">{item.title}</span><span className="text-sm text-foreground/65">{item.kind} · {item.detail}</span></Link>):<p className="p-6 text-sm text-foreground/65">No permitted results found.</p>}</div>:<p className="text-sm text-foreground/65">Enter at least two characters, or press Ctrl K for quick actions.</p>}</div>;
}
