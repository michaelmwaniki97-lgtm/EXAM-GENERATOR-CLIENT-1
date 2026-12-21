import Link from "next/link";
import { getTeacherExamReadContext } from "@/lib/exam-read";
import { withTrustedTransaction } from "@/lib/db/postgres-client";
import { normalizeBankFilters, type BankListingFilters } from "@/lib/question-bank/listing";

type Row = { id:string; lifecycle:string; grade:string; subject:string; version:number; question:{text?:string;marks?:number;questionFamily?:string;cognitiveDemand?:string;difficulty?:string;visual?:unknown;stimuli?:unknown[]}; provenance:{curriculumIds?:string[];textbook?:{title?:string|null;documentIds?:string[]}} };

export default async function QuestionBankPage({ searchParams }: { searchParams: Promise<BankListingFilters> }) {
  const [{ teacherId }, raw] = await Promise.all([getTeacherExamReadContext(), searchParams]);
  const f = normalizeBankFilters(raw);
  const rows = await withTrustedTransaction(async c => (await c.query<Row>(`select i.id,i.lifecycle,g.name grade,s.name subject,v.version_number version,v.question_snapshot question,v.provenance_snapshot provenance from public.question_bank_items i join public.grades g on g.id=i.grade_id join public.subjects s on s.id=i.subject_id join lateral(select * from public.question_bank_versions where item_id=i.id order by version_number desc limit 1)v on true where i.teacher_id=$1::uuid and ($2='' or g.name=$2) and ($3='' or s.name=$3) and ($4='' or coalesce(v.question_snapshot->>'questionFamily','')=$4) and ($5='' or coalesce(v.question_snapshot->>'difficulty','')=$5) and ($6='' or coalesce(v.question_snapshot->>'cognitiveDemand','')=$6) and ($7='' or i.lifecycle=$7) and ($8::int is null or (v.question_snapshot->>'marks')::int=$8) and ($9='' or lower(coalesce(v.question_snapshot->>'text','')) like '%'||lower($9)||'%') and ($10::boolean=false or v.question_snapshot ? 'visual' or jsonb_array_length(coalesce(v.question_snapshot->'stimuli','[]'::jsonb))>0) and ($11='' or coalesce(v.provenance_snapshot->'curriculumIds','[]'::jsonb) ? $11) and ($12='' or coalesce(v.provenance_snapshot->'textbook'->>'textbookId','')=$12 or coalesce(v.provenance_snapshot->'textbook'->>'title','')=$12) order by i.updated_at desc`, [teacherId,f.grade,f.subject,f.family,f.difficulty,f.cognitive,f.status,f.marks,f.q,f.visual,f.topic,f.textbook])).rows);

  return <div className="teacher-page teacher-bank-page">
    <header className="teacher-page-header"><div><p className="teacher-eyebrow">Your question library</p><h1>Question bank</h1><p>Review approved questions, source references and version history.</p></div></header>
    <form className="teacher-bank-filters">
      <label>Search questions<input name="q" defaultValue={f.q} placeholder="Question text"/></label>
      <label>Grade<input name="grade" defaultValue={f.grade} placeholder="Any grade"/></label>
      <label>Subject<input name="subject" defaultValue={f.subject} placeholder="Any subject"/></label>
      <label>Curriculum ID<input name="topic" defaultValue={f.topic} placeholder="Any topic"/></label>
      <label>Textbook<input name="textbook" defaultValue={f.textbook} placeholder="Title or ID"/></label>
      <label>Marks<input name="marks" defaultValue={f.marks ?? ""} placeholder="Any" inputMode="numeric"/></label>
      <label>Status<select name="status" defaultValue={f.status}><option value="">Any status</option><option value="approved">Approved</option><option value="locked">Locked</option></select></label>
      <label className="teacher-bank-check"><input type="checkbox" name="visual" value="1" defaultChecked={f.visual}/>Visual questions only</label>
      <button type="submit">Apply filters</button>
    </form>
    <section className="teacher-bank-results" aria-label="Question bank results">
      <div className="teacher-bank-results-head">Questions <span>{rows.length}</span></div>
      {rows.map(r => <Link href={`/teacher/question-bank/${r.id}`} key={r.id} className="teacher-bank-row"><span><strong>{r.question.text?.slice(0, 180) ?? "Structured assessment item"}</strong><small>{[r.grade,r.subject,r.question.marks ? `${r.question.marks} marks` : null,r.question.questionFamily,r.question.difficulty,r.question.cognitiveDemand,`v${r.version}`,r.question.visual || r.question.stimuli?.length ? "Visual" : null,r.provenance.textbook?.title ?? null].filter(Boolean).join(" · ")}</small></span><span className="teacher-state"><i aria-hidden="true"/>{r.lifecycle}</span></Link>)}
      {!rows.length && <p className="teacher-library-empty">No matching question bank items.</p>}
    </section>
  </div>;
}
