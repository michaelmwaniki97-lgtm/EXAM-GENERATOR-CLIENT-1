"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw, Save, Info } from "lucide-react";
import { regenerateExamQuestion, saveExamEdits } from "@/app/actions/exam-editor";
import { approveQuestion, lockQuestion, unlockQuestion, addQuestionToBank } from "@/app/actions/question-bank";
import { listBankCandidates, reuseBankVersion } from "@/app/actions/question-bank-reuse";
import { RichStimuli } from "@/components/exam-content/rich-stimuli";
import type { TextStimulus } from "@/lib/assessment/rich-content";
import type { EditableSlotInput, StoredExamContent, StoredMarkingContent } from "@/lib/exam-editor/core";
import type { QuestionPartContent } from "@/lib/assessment/question-hierarchy";
import type { PrintableVisualImage } from "@/lib/exam-document/visual-assets";
import type { ConfirmedSectionSource } from "@/lib/grounding/section-assignments";

function flattenParts(parts: readonly QuestionPartContent[]): QuestionPartContent[] {
  return parts.flatMap(part => [part, ...flattenParts(part.children ?? [])]);
}

function sourcePageLabel(pages: readonly { pageStart: number; pageEnd: number }[] | undefined): string {
  if (!pages?.length) return "";
  const ranges = [...new Set(pages.map(({ pageStart, pageEnd }) =>
    pageStart === pageEnd ? String(pageStart) : `${pageStart}–${pageEnd}`))]
    .sort((a, b) => Number.parseInt(a, 10) - Number.parseInt(b, 10));
  return ` · ${ranges.length === 1 ? "Page" : "Pages"} ${ranges.join(", ")}`;
}

function initialInputs(exam: StoredExamContent, marking: StoredMarkingContent): EditableSlotInput[] {
  const entries = new Map(marking.entries.map((entry) => [entry.slotId, entry]));
  return exam.sections.flatMap((section) => section.questions.map((question) => {
    const entry = entries.get(question.slotId)!;
    return { slotId: question.slotId, questionText: question.text, ...(question.options ? { options: [...question.options] } : {}), ...(question.type === "objective" ? { correctOptionIndex: entry.correctOptionIndex, correctOptionText: Number.isInteger(entry.correctOptionIndex) ? question.options?.[entry.correctOptionIndex!] : undefined } : {}), answer: entry.answer ?? entry.numericalMethod?.finalAnswer ?? "", markingNotes: entry.marking_notes, allocationLabels: (entry.allocations ?? []).map((allocation) => allocation.label), stimulusTextEdits: (question.stimuli ?? []).filter((stimulus): stimulus is TextStimulus => stimulus.type === "passage" || stimulus.type === "extract").map((stimulus) => ({ id: stimulus.id, content: stimulus.content })), rubricDescriptors: (entry.rubric ?? []).map((criterion) => criterion.descriptor), ...(question.parts?.length ? { partTextEdits: flattenParts(question.parts).map(part => ({ id: part.id, text: part.text })), partMarkingEdits: (entry.partMarking ?? []).map(part => ({ id: part.id, answer: part.answer, guidance: part.guidance })) } : {}) };
  }));
}

export function ExamEditor({ examId, initialRevision, exam, marking, visualImages }: { examId: string; initialRevision: number; exam: StoredExamContent; marking: StoredMarkingContent; visualImages?: Record<string,PrintableVisualImage> }) {
  const router = useRouter();
  const baseline = useMemo(() => initialInputs(exam, marking), [exam, marking]);
  const [inputs, setInputs] = useState(baseline);
  const [revision, setRevision] = useState(initialRevision);
  const [message, setMessage] = useState<{ kind: "error" | "success"; text: string } | null>(null);
  const [, setActiveSlot] = useState<string | null>(null);
  const [whySlot, setWhySlot] = useState<string | null>(null);
  const [bankSlot, setBankSlot] = useState<string | null>(null);
  const [bankSearch, setBankSearch] = useState("");
  const [bankCandidates, setBankCandidates] = useState<Array<{versionId:string;text:string;marks:number;family:string;difficulty:string|null;cognitive:string|null;lifecycle:string;visual:boolean}>>([]);
  const [pending, startTransition] = useTransition();
  const dirty = JSON.stringify(inputs) !== JSON.stringify(baseline);
  const questions = exam.sections.flatMap((section) => section.questions.map((question) => ({ section, question })));
  const entries = new Map(marking.entries.map((entry) => [entry.slotId, entry]));
  const sectionSources = Array.isArray(exam.meta.sectionSourceAssignments) ? exam.meta.sectionSourceAssignments as ConfirmedSectionSource[] : [];
  const update = (slotId: string, change: Partial<EditableSlotInput>) => setInputs((current) => current.map((input) => input.slotId === slotId ? { ...input, ...change } : input));
  useEffect(()=>{ if(!bankSlot)return; void listBankCandidates(examId,bankSlot,bankSearch).then(setBankCandidates).catch(()=>setBankCandidates([])); },[bankSlot,bankSearch,examId]);

  function save() {
    setMessage(null);
    startTransition(async () => {
      const result = await saveExamEdits(examId, revision, inputs);
      if (!result.ok) return setMessage({ kind: "error", text: result.error });
      setRevision(result.revision); setMessage({ kind: "success", text: "Exam and marking scheme saved together." }); router.refresh();
    });
  }

  function regenerate(slotId: string, mode: "question" | "visual" = "question") {
    if (dirty) return setMessage({ kind: "error", text: "Save or refresh your current edits before regenerating a question." });
    setMessage(null); setActiveSlot(slotId);
    startTransition(async () => {
      const result = await regenerateExamQuestion(examId, slotId, revision, crypto.randomUUID(), mode);
      setActiveSlot(null);
      if (!result.ok) return setMessage({ kind: "error", text: result.error });
      setRevision(result.revision); setMessage({ kind: "success", text: "The question and its matching marking entry were regenerated." }); router.refresh();
    });
  }

  return <div className="flex flex-col gap-6">{sectionSources.length > 0 && <section className="rounded-lg border border-border bg-card p-4"><h3 className="font-semibold">Saved section sources</h3><p className="mt-1 text-xs text-foreground/65">These approved source assignments and teacher instructions are pinned to this generated paper. Question edits preserve them.</p><div className="mt-3 space-y-2">{sectionSources.map(source => <div key={source.sectionId} className="border-t border-border pt-2 text-sm"><strong>{exam.sections.find(section => section.id === source.sectionId)?.title ?? source.sectionId}</strong><p className="text-xs text-foreground/65">{source.chunkIds.length} approved source passage(s)</p>{source.instructions && <p className="mt-1 whitespace-pre-wrap">{source.instructions}</p>}</div>)}</div></section>}{bankSlot&&<div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4"><div className="max-h-[80vh] w-full max-w-2xl overflow-auto rounded-xl bg-card p-5"><div className="flex justify-between"><h2 className="font-bold">Use from Question Bank</h2><button onClick={()=>setBankSlot(null)}>Close</button></div><input autoFocus value={bankSearch} onChange={e=>setBankSearch(e.target.value)} placeholder="Search suitable questions" className="mt-3 w-full rounded border px-3 py-2"/><div className="mt-3 grid gap-2">{bankCandidates.map(c=><article key={c.versionId} className="rounded border p-3"><p className="font-medium">{c.text.slice(0,220)}</p><p className="text-xs text-foreground/65">{[`${c.marks} marks`,c.family,c.difficulty,c.cognitive,c.lifecycle,c.visual?"visual":null].filter(Boolean).join(" · ")}</p><button className="mt-2 rounded border px-3 py-1 text-sm" onClick={()=>startTransition(async()=>{try{await reuseBankVersion(examId,bankSlot,c.versionId);setBankSlot(null);router.refresh()}catch(error){setMessage({kind:"error",text:error instanceof Error?error.message:"Could not reuse bank item."})}})}>Use question</button></article>)}{!bankCandidates.length&&<p className="text-sm text-foreground/65">No suitable Question Bank items found for this slot.</p>}</div></div></div>}
    {questions.map(({ section, question }) => {
      const input = inputs.find((item) => item.slotId === question.slotId)!;
      const entry = entries.get(question.slotId)!;
      const provenance = (exam.meta.questionProvenance as Record<string, { context?: { grade?: string; subject?: string; difficulty?: string; marks?: number }; textbook?: { title?: string | null; pages?: Array<{ pageStart: number; pageEnd: number }> } | null; curriculumIds?: string[]; design?: { cognitiveDemand?: string; assessmentProfileId?: string }; validation?: Array<{ code: string; passed: boolean }> }> | undefined)?.[question.slotId];
      const lifecycle = (provenance as { lifecycle?: string } | undefined)?.lifecycle ?? "generated";
      const transition = (action: () => Promise<unknown>) => startTransition(async()=>{try { await action(); router.refresh(); } catch(error) { setMessage({kind:"error",text:error instanceof Error?error.message:"Question lifecycle update failed."}); }});
      const chooseBankVersion = () => setBankSlot(question.slotId);
      return <section key={question.slotId} className="rounded-lg border border-border bg-card p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
          <div><h3 className="font-bold text-foreground">Question {question.number}</h3><p className="mt-1 text-xs text-foreground/65">{section.title} · {question.marks} marks · {question.questionFamily.replaceAll("_", " ")} · Topic: {question.topic}</p></div>
          <div className="flex gap-2">{lifecycle === "locked" ? <button type="button" onClick={()=>transition(()=>unlockQuestion(examId,question.slotId))} className="rounded-lg border px-3 py-2 text-sm font-semibold">Locked ✓ · Unlock</button> : <><button type="button" onClick={chooseBankVersion} className="rounded-lg border px-3 py-2 text-sm font-semibold">Use from Question Bank</button>{lifecycle === "approved" ? <><button type="button" onClick={()=>transition(()=>addQuestionToBank(examId,question.slotId))} className="rounded-lg border px-3 py-2 text-sm font-semibold">Add to Question Bank</button><button type="button" onClick={()=>transition(()=>lockQuestion(examId,question.slotId))} className="rounded-lg border px-3 py-2 text-sm font-semibold">Lock</button></> : <><button type="button" disabled={pending} onClick={() => regenerate(question.slotId)} className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-semibold disabled:opacity-50"><RefreshCw size={15} />Regenerate</button><button type="button" onClick={()=>transition(()=>approveQuestion(examId,question.slotId))} className="rounded-lg border px-3 py-2 text-sm font-semibold">Approve</button></>}</>}<button type="button" onClick={() => setWhySlot(whySlot === question.slotId ? null : question.slotId)} className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-semibold"><Info size={15} />Why this question?</button></div>
        </div>
        {whySlot === question.slotId && <aside className="mt-3 rounded-lg bg-background p-3 text-sm"><p className="font-semibold">Grounded in</p><p>{provenance?.textbook?.title ?? "Verified exam scope"}{sourcePageLabel(provenance?.textbook?.pages)}</p><p className="mt-2 font-semibold">Assessment design</p><p>{provenance?.design?.cognitiveDemand ?? "Not recorded"} · {provenance?.context?.difficulty ?? ""} · {provenance?.context?.marks ?? question.marks} marks</p><p className="mt-2 font-semibold">Curriculum</p><p>{provenance?.curriculumIds?.length ? "Mapped KICD area" : "Curriculum mapping unavailable"}</p><p className="mt-2 font-semibold">Validation</p><p>{provenance?.validation?.length ? provenance.validation.filter(item => item.passed).map(item => `${item.code} ✓`).join(" · ") : "Not recorded"}</p></aside>}
        <div className="mt-4 grid gap-4">
          <label className="text-sm font-semibold">Question text<textarea value={input.questionText} maxLength={8000} onChange={(event) => update(question.slotId, { questionText: event.target.value })} className="mt-1 min-h-28 w-full rounded-lg border border-border bg-background p-3 font-normal" /></label>
          <RichStimuli question={{ ...question, visual: input.removeVisual ? undefined : question.visual }} audience="teacher" visualImages={visualImages} />
          {question.visual && !question.resources && <div className="flex flex-wrap items-center gap-3 text-sm">
            <button type="button" disabled={pending || dirty} onClick={() => regenerate(question.slotId, "visual")} className="rounded border border-border px-3 py-2 disabled:opacity-50">Regenerate visual and matching answer</button>
            <button type="button" disabled={pending} onClick={() => update(question.slotId, { removeVisual: !input.removeVisual })} className="rounded border border-border px-3 py-2">{input.removeVisual ? "Restore visual" : "Remove visual"}</button>
            {input.removeVisual && <p role="status">Update the question and marking scheme to include any needed information before saving. Required visuals need a rewritten question and answer or rubric.</p>}
          </div>}
          {input.options && <fieldset className="grid gap-2"><legend className="text-sm font-semibold">Options{question.type === "objective" ? " — select the correct option" : ""}</legend>{input.options.map((option, index) => <label key={index} className="flex items-center gap-2 text-sm"><>{question.type === "objective" && <input type="radio" name={`correct-${question.slotId}`} checked={input.correctOptionIndex === index} onChange={() => update(question.slotId, { correctOptionIndex: index, correctOptionText: option })} aria-label={`Correct option ${String.fromCharCode(65 + index)}`} />}</><span className="w-5 font-semibold">{String.fromCharCode(65 + index)}.</span><input value={option} maxLength={1000} onChange={(event) => { const options = [...input.options!]; options[index] = event.target.value; update(question.slotId, { options }); }} className="w-full rounded-lg border border-border bg-background px-3 py-2" /></label>)}</fieldset>}
          {(input.stimulusTextEdits ?? []).map((stimulus, index) => <label key={stimulus.id} className="text-sm font-semibold">Passage / extract content<textarea value={stimulus.content} maxLength={5000} onChange={(event) => { const stimulusTextEdits = [...(input.stimulusTextEdits ?? [])]; stimulusTextEdits[index] = { ...stimulus, content: event.target.value }; update(question.slotId, { stimulusTextEdits }); }} className="mt-1 min-h-36 w-full rounded-lg border border-border bg-background p-3 font-normal" /></label>)}
          {(input.partTextEdits ?? []).map((part, index) => <label key={part.id} className="text-sm font-semibold">Part {part.id} text<textarea value={part.text} maxLength={8000} onChange={(event) => { const partTextEdits = [...(input.partTextEdits ?? [])]; partTextEdits[index] = { ...part, text: event.target.value }; update(question.slotId, { partTextEdits }); }} className="mt-1 min-h-24 w-full rounded-lg border border-border bg-background p-3 font-normal" /></label>)}
          {(input.partMarkingEdits ?? []).map((part, index) => <div key={part.id} className="grid gap-2 rounded-lg border border-border p-3"><p className="text-sm font-semibold">Part {part.id} marking · {entry.partMarking?.[index]?.marks} marks</p><label className="text-sm">Model answer<textarea value={part.answer} maxLength={12000} onChange={(event) => { const partMarkingEdits = [...(input.partMarkingEdits ?? [])]; partMarkingEdits[index] = { ...part, answer: event.target.value }; update(question.slotId, { partMarkingEdits }); }} className="mt-1 min-h-20 w-full rounded-lg border border-border bg-background p-3" /></label><label className="text-sm">Award guidance<textarea value={part.guidance} maxLength={8000} onChange={(event) => { const partMarkingEdits = [...(input.partMarkingEdits ?? [])]; partMarkingEdits[index] = { ...part, guidance: event.target.value }; update(question.slotId, { partMarkingEdits }); }} className="mt-1 min-h-20 w-full rounded-lg border border-border bg-background p-3" /></label></div>)}
          {!entry.rubric && !question.parts?.length && <label className="text-sm font-semibold">{entry.markingModel === "numerical_method" ? "Expected final answer" : "Model answer"}<textarea value={input.answer} maxLength={12000} onChange={(event) => update(question.slotId, { answer: event.target.value })} className="mt-1 min-h-24 w-full rounded-lg border border-border bg-background p-3 font-normal" /></label>}
          <label className="text-sm font-semibold">Marking notes<textarea value={input.markingNotes} maxLength={8000} onChange={(event) => update(question.slotId, { markingNotes: event.target.value })} className="mt-1 min-h-20 w-full rounded-lg border border-border bg-background p-3 font-normal" /></label>
          <div><p className="text-sm font-semibold">Awardable marking points</p><div className="mt-2 grid gap-2">{(entry.allocations ?? []).map((allocation, index) => <label key={index} className="flex items-center gap-3 text-sm"><input value={input.allocationLabels[index]} maxLength={2000} onChange={(event) => { const allocationLabels = [...input.allocationLabels]; allocationLabels[index] = event.target.value; update(question.slotId, { allocationLabels }); }} className="w-full rounded-lg border border-border bg-background px-3 py-2" /><span className="shrink-0 font-semibold">{allocation.marks} mark{allocation.marks === 1 ? "" : "s"}</span></label>)}</div></div>
          {entry.rubric && <div><p className="text-sm font-semibold">Rubric descriptors (criteria and marks are locked)</p><div className="mt-2 grid gap-3">{entry.rubric.map((criterion, index) => <label key={criterion.criterion} className="text-sm"><span className="font-semibold">{criterion.criterion} · {criterion.marks} mark(s)</span><textarea value={(input.rubricDescriptors ?? [])[index] ?? ""} maxLength={800} onChange={(event) => { const rubricDescriptors = [...(input.rubricDescriptors ?? [])]; rubricDescriptors[index] = event.target.value; update(question.slotId, { rubricDescriptors }); }} className="mt-1 min-h-20 w-full rounded-lg border border-border bg-background p-3" /></label>)}</div></div>}
        </div>
      </section>;
    })}
    <div className="sticky bottom-4 flex flex-wrap items-center justify-end gap-3"><>{message && <p role={message.kind === "error" ? "alert" : "status"} className={`rounded-lg border px-4 py-3 text-sm ${message.kind === "error" ? "border-red-300 bg-red-50 text-red-800" : "border-green-300 bg-green-50 text-green-800"}`}>{message.text}</p>}</><button type="button" disabled={pending || !dirty} onClick={save} className="inline-flex items-center gap-2 rounded-lg bg-foreground px-5 py-3 text-sm font-bold text-background shadow-lg disabled:opacity-50"><Save size={16} aria-hidden="true" />{pending ? "Saving…" : "Save exam edits"}</button></div>
  </div>;
}
