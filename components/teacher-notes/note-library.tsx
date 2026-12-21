"use client";
import { useEffect, useState, useTransition } from "react";
import { listTeacherNotes, uploadTeacherNote, processTeacherNote, withdrawTeacherNote } from "@/app/actions/teacher-notes";
import { listWizardGrades } from "@/app/actions/catalog";
import { listCurriculumSubjects, listActiveCurriculum } from "@/app/actions/curriculum";
import { listReadyTextbooks } from "@/app/actions/database-rpc";
import { inputClass, labelClass, selectClass } from "@/components/ui/field-styles";
type Notes = Awaited<ReturnType<typeof listTeacherNotes>>;
type Preset = {
    gradeId: string;
    subjectId: string;
    textbookId: string;
    topicIds: string[];
};
export function NoteLibrary({ preset, selected = [], onSelect }: {
    preset?: Preset;
    selected?: string[];
    onSelect?: (ids: string[], titles: string[]) => void;
}) {
    const [notes, setNotes] = useState<Notes>([]), [message, setMessage] = useState(''), [pending, start] = useTransition();
    const [grades, setGrades] = useState<{
        id: string;
        name: string;
    }[]>([]), [subjects, setSubjects] = useState<{
        id: string;
        name: string;
    }[]>([]), [books, setBooks] = useState<{
        id: string;
        name: string;
        development_only?: boolean;
    }[]>([]), [topics, setTopics] = useState<{
        id: string;
        name: string;
    }[]>([]);
    const [grade, setGrade] = useState(preset?.gradeId ?? ''), [subject, setSubject] = useState(preset?.subjectId ?? ''), [book, setBook] = useState(preset?.textbookId ?? '');
    const [uploadOpen, setUploadOpen] = useState(!preset);
    const refresh = async () => { try {
        setNotes(await listTeacherNotes());
    }
    catch {
        setMessage('Could not load private teaching notes. Retry.');
    } };
    useEffect(() => { void listTeacherNotes().then(setNotes).catch(() => setMessage('Could not load private teaching notes.')); void listWizardGrades().then(r => setGrades(r.data ?? [])); }, []);
    useEffect(() => { let active = true; if (!grade)
        return; void listCurriculumSubjects(grade).then(r => { if (active)
        setSubjects((r.data ?? []).flatMap(x => x.subject ? [x.subject] : []).filter((x, i, a) => a.findIndex(y => y.id === x.id) === i)); }); return () => { active = false; }; }, [grade]);
    useEffect(() => { let active = true; if (!grade || !subject)
        return; void Promise.all([listReadyTextbooks(subject, grade), listActiveCurriculum(grade, subject)]).then(([b, t]) => { if (active) {
        setBooks(b);
        setTopics((t.data ?? []).flatMap(s => s.sub_strands));
    } }).catch(() => setMessage('Could not load source options.')); return () => { active = false; }; }, [grade, subject]);
    const action = (fn: typeof uploadTeacherNote, form: FormData) => start(async () => { setMessage(''); try {
        const result = await fn(undefined, form);
        setMessage(result?.message ?? '');
        await refresh();
    }
    catch {
        setMessage('The request could not be completed. Retry.');
    } });
    const visible = notes.filter(n => n.status !== 'deleted' && (!preset || (n.grade_id === preset.gradeId && n.subject_id === preset.subjectId && (!n.textbook_id || n.textbook_id === preset.textbookId))));
    return <div className="space-y-5">
  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
    <p className="text-sm text-foreground/65">Private to your teacher account · PDF only</p>
    <div className="flex gap-4">
    <button type="button" className="min-h-11 text-sm font-semibold text-accent" onClick={() => setUploadOpen(!uploadOpen)}>{uploadOpen ? 'Close upload' : 'Upload teaching notes'}</button>
    <button type="button" className="min-h-11 text-sm underline" onClick={() => void refresh()}>Refresh</button>
    </div>
    </div>
  {message && <p role="status" className="border-l-2 border-accent bg-card p-3 text-sm">{message}</p>}
  {uploadOpen && <form action={f => action(uploadTeacherNote, f)} className="grid gap-4 border border-border bg-card p-5 sm:grid-cols-2">
   <label className={labelClass}>Title<input name="title" required maxLength={180} className={inputClass}/>
        </label>
   <label className={labelClass}>Text-readable PDF<input name="pdf" required type="file" accept="application/pdf,.pdf" className="mt-2 block w-full text-sm"/>
        <span className="block mt-2 text-xs font-normal">Up to 12 MiB. Scanned notes need OCR, which is not available.</span>
        </label>
   <label className={labelClass}>Grade / Form<select name="gradeId" required className={selectClass} value={grade} onChange={e => { setGrade(e.target.value); setSubject(''); setBook(''); setTopics([]); setBooks([]); }} disabled={!!preset}>
        <option value="">Choose class</option>{grades.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
        </label>
   <label className={labelClass}>Subject<select name="subjectId" required className={selectClass} value={subject} onChange={e => { setSubject(e.target.value); setBook(''); setTopics([]); setBooks([]); }} disabled={!!preset || !grade}>
        <option value="">Choose subject</option>{subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        </label>
   {preset && <>
            <input type="hidden" name="gradeId" value={grade}/>
            <input type="hidden" name="subjectId" value={subject}/>
            </>}
   <label className={labelClass}>Textbook association (optional)<select name="textbookId" className={selectClass} value={book} onChange={e => setBook(e.target.value)}>
        <option value="">Any textbook for this class and subject</option>{books.map(b => <option key={b.id} value={b.id}>{b.name}{b.development_only ? ' — development sample' : ''}</option>)}</select>
        </label>
   <fieldset className="sm:col-span-2">
        <legend className={labelClass}>Topic associations (optional)</legend>
        <div className="max-h-44 overflow-auto border border-border p-3">{topics.filter(t => !preset || preset.topicIds.includes(t.id)).map(t => <label key={t.id} className="flex min-h-10 items-center gap-2 text-sm">
            <input type="checkbox" name="topicId" value={t.id}/>{t.name}</label>)}{!topics.length && <p className="text-sm text-foreground/60">Choose a class and subject first.</p>}</div>
        </fieldset>
   <button disabled={pending || !grade || !subject} className="min-h-11 justify-self-start rounded-sm bg-accent px-5 text-sm font-semibold text-white disabled:opacity-40">{pending ? 'Saving…' : 'Store private PDF'}</button>
  </form>}
  <div className="divide-y divide-border border-y border-border">{visible.map(n => {
            const eligible = n.status === 'ready' && (!preset || !n.topic_ids.length || n.topic_ids.some(id => preset.topicIds.includes(id)));
            return <article key={n.id} className="flex flex-wrap items-start justify-between gap-4 py-4">
   <div className="min-w-0">
            <label className="flex gap-3 font-semibold">{onSelect && <input type="checkbox" aria-label={`Use ${n.title}`} checked={selected.includes(n.id)} disabled={!eligible || pending} onChange={e => { const ids = e.target.checked ? [...selected, n.id] : selected.filter(id => id !== n.id); if (ids.length > 8) {
                setMessage('Select no more than eight notes.');
                return;
            } onSelect(ids, notes.filter(x => ids.includes(x.id)).map(x => x.title)); }}/>}{n.title}</label>
            <p className="mt-1 text-xs text-foreground/65">{n.status} {n.page_count ? `· ${n.page_count} pages` : ''} · {grades.find(g => g.id === n.grade_id)?.name ?? 'Teaching material'}</p>{n.processing_error && <p className="mt-2 max-w-xl text-sm text-red-800">{n.processing_error}</p>}{preset && !eligible && <p className="mt-1 text-xs">Not available for this scope. Process the PDF or revise its selection.</p>}</div>
   <div className="flex flex-wrap items-center gap-3 text-xs">
            <a className="underline" href={`/api/teacher-notes/${n.id}`}>Download</a>{['uploaded', 'failed', 'processing'].includes(n.status) && <form action={f => action(processTeacherNote, f)}>
                <input type="hidden" name="id" value={n.id}/>
                <button disabled={pending} className="min-h-10 border border-border px-3">{pending ? 'Working…' : n.status === 'processing' ? 'Retry expired job' : 'Process'}</button>
                </form>}{n.status !== 'retired' && <form action={f => action(withdrawTeacherNote, f)}>
                <input type="hidden" name="id" value={n.id}/>
                <input type="hidden" name="mode" value="retire"/>
                <button disabled={pending} className="min-h-10">Retire</button>
                </form>}<form action={f => action(withdrawTeacherNote, f)}>
            <input type="hidden" name="id" value={n.id}/>
            <input type="hidden" name="mode" value="delete"/>
            <button disabled={pending} className="min-h-10 text-red-800">Delete PDF & index</button>
            </form>
            </div>
  </article>;
        })}{!visible.length && <p className="py-8 text-sm text-foreground/65">No teaching notes in this context. Upload a PDF, or continue with your textbook and selected curriculum topics.</p>}</div>
  <p className="text-xs text-foreground/60">Processing sends extracted text to the configured embedding service. Retiring or deleting notes blocks future generation and regeneration that requires them.</p>
 </div>;
}
