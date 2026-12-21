"use client";

import { useActionState, useState } from "react";
import { createSbaTaskAction, updateSbaTaskAction } from "@/app/actions/sba";
import type { CompetencyOutcome, CompetencyTask } from "@/lib/assessment/competency-task";

type Criterion = { label: string; observableEvidence: string; maxMarks: number;
  levels: Array<{ score: number; descriptor: string }>;
  medium: string; collector: string };
const newCriterion = (method: string): Criterion => ({ label: "", observableEvidence: "", maxMarks: 4,
  levels: [{ score: 0, descriptor: "" }, { score: 4, descriptor: "" }],
  medium: method === "observation" ? "observation_note" :
    method === "portfolio" ? "portfolio_entry" : method === "project" ? "artifact" : "written_record",
  collector: method === "observation" ? "teacher" : "learner" });
const input = "mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm";

export function SbaTaskForm({ gradeId, subjectId, outcomes, existing, taskId, revision }: {
  gradeId: string; subjectId: string; outcomes: CompetencyOutcome[];
  existing?: CompetencyTask; taskId?: string; revision?: number }) {
  const [state, action, pending] = useActionState(existing ? updateSbaTaskAction : createSbaTaskAction, undefined);
  const [method, setMethod] = useState<string>(existing?.method ?? "observation");
  const [criteria, setCriteria] = useState<Criterion[]>(existing ? existing.assessment.criteria.map(item => {
    const requirement = existing.evidenceRequirements.find(req => req.criterionIds.includes(item.id));
    return { label: item.label, observableEvidence: item.observableEvidence, maxMarks: item.maxMarks,
      levels: item.levels.map(level => ({ ...level })), medium: requirement?.medium ?? "written_record",
      collector: requirement?.collector ?? "teacher" };
  }) : [newCriterion("observation")]);
  const change = (index: number, patch: Partial<Criterion>) =>
    setCriteria(current => current.map((item, i) => i === index ? { ...item, ...patch } : item));
  return <form action={action} className="mt-8 space-y-6">
    <input type="hidden" name="gradeId" value={gradeId} />
    <input type="hidden" name="subjectId" value={subjectId} />
    {taskId && <input type="hidden" name="taskId" value={taskId} />}
    {revision && <input type="hidden" name="revision" value={revision} />}
    <input type="hidden" name="criteria" value={JSON.stringify(criteria)} />
    <div className="rounded-lg border border-border bg-card p-5">
      <h3 className="font-semibold">Curriculum outcomes</h3>
      <p className="mt-1 text-sm text-foreground/65">Choose up to 20 outcomes from this Grade and learning area. Source details are saved with the task.</p>
      <div className="mt-4 max-h-72 space-y-2 overflow-y-auto">
        {outcomes.map(item => <label key={item.id} className="flex gap-3 rounded border border-border p-3 text-sm">
          <input type="checkbox" name="outcomeId" value={item.id} defaultChecked={existing?.outcomes.some(row => row.id === item.id)} className="mt-1" />
          <span>{item.text}<span className="mt-1 block text-xs text-foreground/55">Source Grade {item.curriculum.sourceGrade} · {item.curriculum.verificationStatus.replaceAll("_", " ")}</span></span>
        </label>)}
      </div>
    </div>
    <div className="grid gap-4 rounded-lg border border-border bg-card p-5 sm:grid-cols-2">
      <label className="text-sm font-medium">Task title<input required maxLength={160} name="title" defaultValue={existing?.assessment.title} className={input} /></label>
      <label className="text-sm font-medium">Assessment method<select name="method" value={method}
        onChange={event => { const next = event.target.value; setMethod(next); setCriteria([newCriterion(next)]); }} className={input}>
        {["investigation", "experiment", "project", "demonstration", "performance", "observation", "portfolio"]
          .map(item => <option key={item} value={item}>{item}</option>)}
      </select></label>
      <label className="text-sm font-medium sm:col-span-2">Learner task<textarea required maxLength={3000} rows={4} name="candidateTask" defaultValue={existing?.assessment.candidateTask} className={input} /></label>
      <label className="text-sm font-medium sm:col-span-2">How evidence will be collected<textarea required maxLength={400} rows={2} name="evidenceInstruction" defaultValue={existing?.assessment.evidenceInstructions[0]} className={input} /></label>
      <label className="text-sm font-medium sm:col-span-2">Private assessor guidance<textarea required maxLength={2000} rows={3} name="teacherGuidance" defaultValue={existing?.assessment.teacherGuidance} className={input} /></label>
      <label className="flex items-start gap-2 text-sm sm:col-span-2"><input type="checkbox" name="optionalPhoto"
        defaultChecked={existing?.evidenceRequirements.some(item => item.optional && item.medium === "photo") ?? false}
        className="mt-1" />Allow an optional teacher photo of the work. Rubric scoring still uses the required observations or artifacts.</label>
    </div>
    <div className="space-y-4">
      <h3 className="font-semibold">Rubric and evidence requirements</h3>
      {criteria.map((criterion, index) => <div key={index} className="grid gap-4 rounded-lg border border-border bg-card p-5 sm:grid-cols-2">
        <h4 className="sm:col-span-2 font-medium">Criterion {index + 1}</h4>
        <label className="text-sm">Criterion label<input required maxLength={160} value={criterion.label} onChange={event => change(index, { label: event.target.value })} className={input} /></label>
        <label className="text-sm">Marks<input required type="number" min={1} max={50} value={criterion.maxMarks} onChange={event => {
          const maxMarks = Number(event.target.value);
          change(index, { maxMarks, levels: criterion.levels.map((level, i) =>
            i === criterion.levels.length - 1 ? { ...level, score: maxMarks } : level) });
        }} className={input} /></label>
        <label className="text-sm sm:col-span-2">Observable evidence<input required maxLength={300} value={criterion.observableEvidence} onChange={event => change(index, { observableEvidence: event.target.value })} className={input} /></label>
        <div className="space-y-2 sm:col-span-2"><p className="text-sm font-medium">Scored descriptors</p>
          {criterion.levels.map((level, levelIndex) => <div key={levelIndex} className="flex flex-wrap items-end gap-2">
            <label className="w-24 text-xs">Score<input type="number" min={0} max={criterion.maxMarks} required
              readOnly={levelIndex === 0 || levelIndex === criterion.levels.length - 1}
              value={level.score} onChange={event => change(index, { levels: criterion.levels.map((item, i) =>
                i === levelIndex ? { ...item, score: Number(event.target.value) } : item) })} className={input} /></label>
            <label className="min-w-48 flex-1 text-xs">Descriptor<input required maxLength={300} value={level.descriptor}
              onChange={event => change(index, { levels: criterion.levels.map((item, i) =>
                i === levelIndex ? { ...item, descriptor: event.target.value } : item) })} className={input} /></label>
            {levelIndex > 0 && levelIndex < criterion.levels.length - 1 && <button type="button" className="pb-2 text-xs text-red-700 underline"
              onClick={() => change(index, { levels: criterion.levels.filter((_, i) => i !== levelIndex) })}>Remove</button>}
          </div>)}
          {criterion.levels.length < 12 && <button type="button" className="text-sm text-accent underline"
            onClick={() => change(index, { levels: [...criterion.levels.slice(0, -1),
              { score: Math.max(1, Math.floor(criterion.maxMarks / 2)), descriptor: "" },
              criterion.levels[criterion.levels.length - 1]] })}>Add intermediate level</button>}
        </div>
        <label className="text-sm">Evidence medium<select value={criterion.medium} onChange={event => change(index, { medium: event.target.value })} className={input}>
          {["written_record", "recording_table", "artifact", "observation_note", "portfolio_entry",
            "photo", "video", "audio"]
            .map(item => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}
        </select></label>
        <label className="text-sm">Collected by<select value={criterion.collector} onChange={event => change(index, { collector: event.target.value })} className={input}>
          <option value="learner">Learner</option><option value="teacher">Teacher</option>
        </select></label>
        {criteria.length > 1 && <button type="button" onClick={() => setCriteria(current => current.filter((_, i) => i !== index))}
          className="text-left text-sm text-red-700 underline">Remove criterion</button>}
      </div>)}
      {criteria.length < 16 && <button type="button" onClick={() => setCriteria(current => [...current, newCriterion(method)])}
        className="rounded-lg border border-border px-4 py-2 text-sm font-semibold">Add criterion</button>}
    </div>
    {state?.error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{state.error}</p>}
    <button disabled={pending} className="rounded-lg bg-accent px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">
      {pending ? "Saving…" : existing ? "Save task changes" : "Save draft task"}
    </button>
  </form>;
}
