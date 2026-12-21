"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { savePaperWithoutMarking, type PaperEdit } from "@/app/actions/paper-only-editor";
import { flattenPaperParts } from "@/lib/exam-editor/paper-edits";
import { RichStimuli } from "@/components/exam-content/rich-stimuli";
import type { StoredExamContent } from "@/lib/exam-editor/core";
import type { PrintableVisualImage } from "@/lib/exam-document/visual-assets";

export function PaperOnlyEditor({ examId, revision: initialRevision, exam, visualImages }: { examId: string; revision: number; exam: StoredExamContent; visualImages?: Record<string, PrintableVisualImage> }) {
  const router = useRouter();
  const [revision, setRevision] = useState(initialRevision);
  const [edits, setEdits] = useState<PaperEdit[]>(exam.sections.flatMap(section => section.questions.map(question => ({ slotId: question.slotId, text: question.text, ...(question.parts ? { parts: flattenPaperParts(question.parts) } : {}), ...(question.options ? { options: [...question.options] } : {}) }))));
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const update = (slotId: string, change: Partial<PaperEdit>) => setEdits(current => current.map(item => item.slotId === slotId ? { ...item, ...change } : item));
  const issues = Array.isArray(exam.meta.questionIssues) ? exam.meta.questionIssues as string[] : [];
  return <div className="space-y-5">
    <div role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">The candidate paper is saved. Its marking scheme needs attention. Edit questions here; question marks, section structure and source attachments remain locked. {issues.length ? "Candidate export is paused until the flagged questions are corrected." : "Candidate export remains available after payment."}</div>
    {issues.length > 0 && <ul className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-900">{issues.map((issue, index) => <li key={index}>{issue}</li>)}</ul>}
    {exam.sections.flatMap(section => section.questions.map(question => { const edit = edits.find(item => item.slotId === question.slotId)!; return <section key={question.slotId} className="rounded-lg border border-border bg-card p-4 sm:p-5"><h3 className="font-semibold">Question {question.number} · {question.marks} marks · {section.title}</h3><label className="mt-3 block text-sm">Question text<textarea value={edit.text} maxLength={8000} onChange={event => update(question.slotId, { text: event.target.value })} className="mt-1 min-h-28 w-full rounded border border-border bg-background p-3" /></label>{edit.parts?.map((part, index) => <label key={part.id} className="mt-3 block text-sm">Part {part.id}<textarea value={part.text} maxLength={8000} onChange={event => { const parts = [...edit.parts!]; parts[index] = { ...part, text: event.target.value }; update(question.slotId, { parts }); }} className="mt-1 min-h-24 w-full rounded border border-border bg-background p-3" /></label>)}<RichStimuli question={question} audience="teacher" visualImages={visualImages}/>{edit.options?.map((option, index) => <label key={index} className="mt-2 block text-sm">Option {String.fromCharCode(65 + index)}<input value={option} maxLength={1000} onChange={event => { const options = [...edit.options!]; options[index] = event.target.value; update(question.slotId, { options }); }} className="mt-1 w-full rounded border border-border bg-background p-2" /></label>)}</section>; }))}
    {message && <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">{message}</p>}
    <button type="button" disabled={pending} onClick={() => startTransition(async () => { const result = await savePaperWithoutMarking(examId, revision, edits); if (!result.ok) { setMessage(result.error); return; } setRevision(result.revision); setMessage(result.questionIssues.length ? "Paper saved. Review the flagged questions before candidate export." : "Paper saved. Candidate export is ready; the marking scheme still needs attention."); router.refresh(); })} className="min-h-11 rounded-lg bg-foreground px-5 py-2 font-semibold text-background disabled:opacity-50">{pending ? "Saving…" : "Save candidate paper"}</button>
  </div>;
}

