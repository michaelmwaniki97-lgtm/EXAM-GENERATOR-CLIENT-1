"use client";

import { useActionState, useState } from "react";
import { scoreSbaRecordAction } from "@/app/actions/sba";
import type { SchoolAssessorTask, SchoolAssessorScore } from "@/lib/assessment/school-assessor";
import type { SbaRecord } from "@/lib/assessment/sba-record";
import type { EvidenceRequirement } from "@/lib/assessment/competency-task";

export function SbaScoreForm({ recordId, record, task, requirements }: {
  recordId: string; record: SbaRecord; task: SchoolAssessorTask; requirements: EvidenceRequirement[] }) {
  const [state, action, pending] = useActionState(scoreSbaRecordAction, undefined);
  const [scores, setScores] = useState<SchoolAssessorScore[]>(task.criteria.map(item => ({
    criterionId: item.id, awardedMarks: -1, evidenceRefs: [], feedback: "",
  })));
  const change = (index: number, patch: Partial<SchoolAssessorScore>) => setScores(current =>
    current.map((item, i) => i === index ? { ...item, ...patch } : item));
  return <form action={action} className="space-y-5">
    <input type="hidden" name="recordId" value={recordId} />
    <input type="hidden" name="revision" value={record.revision} />
    <input type="hidden" name="scores" value={JSON.stringify(scores)} />
    {task.criteria.map((criterion, index) => {
      const allowed = record.evidence.filter(item => requirements.some(req =>
        req.id === item.requirementId && req.criterionIds.includes(criterion.id)));
      return <fieldset key={criterion.id} className="rounded-lg border border-border bg-card p-4">
        <legend className="px-1 font-semibold">{criterion.label} · {criterion.maxMarks} marks</legend>
        <p className="mt-2 text-sm text-foreground/65">{criterion.observableEvidence}</p>
        <label className="mt-3 block text-sm">Score level<select required value={scores[index].awardedMarks}
          onChange={event => change(index, { awardedMarks: Number(event.target.value) })}
          className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2">
          <option value={-1}>Choose descriptor</option>{criterion.levels.map(level =>
            <option key={level.score} value={level.score}>{level.score} — {level.descriptor}</option>)}
        </select></label>
        <div className="mt-3 text-sm">Evidence supporting this score
          {allowed.length === 0 && <p className="mt-1 text-red-700">Record the required evidence before scoring.</p>}
          {allowed.map(item => <label key={item.id} className="mt-2 flex gap-2">
            <input type="checkbox" checked={scores[index].evidenceRefs.includes(item.id)}
              onChange={event => change(index, { evidenceRefs: event.target.checked
                ? [...scores[index].evidenceRefs, item.id]
                : scores[index].evidenceRefs.filter(ref => ref !== item.id) })} />
            <span>{item.note}</span>
          </label>)}
        </div>
        <label className="mt-3 block text-sm">Criterion feedback<textarea required maxLength={1000} rows={2}
          value={scores[index].feedback} onChange={event => change(index, { feedback: event.target.value })}
          className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2" /></label>
      </fieldset>;
    })}
    <label className="block text-sm">Overall teacher feedback<textarea required name="teacherFeedback" maxLength={2000} rows={3}
      className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2" /></label>
    {state?.error && <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-800">{state.error}</p>}
    <button disabled={pending || record.evidence.length === 0} className="rounded-lg bg-accent px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">
      {pending ? "Saving…" : "Save final score and feedback"}
    </button>
  </form>;
}
