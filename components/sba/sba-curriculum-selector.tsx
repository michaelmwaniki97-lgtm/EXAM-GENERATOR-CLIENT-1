"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { CompetencyOutcome } from "@/lib/assessment/competency-task";
import { SbaTaskForm } from "./sba-task-form";

type Grade = { id: string; name: string };
type Combination = { grade_id: string; grade_name: string; subject_id: string;
  subject_name: string; outcome_count: number; verified_count: number };

export function SbaCurriculumSelector({ grades, combinations, initialGradeId,
  initialSubjectId, outcomes }: { grades: Grade[]; combinations: Combination[];
  initialGradeId: string; initialSubjectId: string; outcomes: CompetencyOutcome[] }) {
  const router = useRouter();
  const [gradeId, setGradeId] = useState(initialGradeId);
  const [subjectId, setSubjectId] = useState(initialSubjectId);
  const learningAreas = combinations.filter(row => row.grade_id === gradeId);
  const selected = learningAreas.find(row => row.subject_id === subjectId);
  const loaded = selected && gradeId === initialGradeId && subjectId === initialSubjectId;
  return <>
    <div className="mt-7 grid gap-4 rounded-lg border border-border bg-card p-5 sm:grid-cols-2">
      <label className="text-sm font-medium">Grade
        <select aria-label="Grade" value={gradeId} onChange={event => {
          setGradeId(event.target.value);
          setSubjectId("");
        }} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2">
          <option value="">Select Grade</option>
          {grades.map(row => <option key={row.id} value={row.id}>
            {row.name}{combinations.some(item => item.grade_id === row.id) ? "" : " — no active outcomes"}
          </option>)}
        </select>
      </label>
      <label className="text-sm font-medium">Learning area
        <select aria-label="Learning area" value={subjectId} disabled={!learningAreas.length}
          onChange={event => {
            const next = event.target.value;
            setSubjectId(next);
            if (next && learningAreas.some(row => row.subject_id === next))
              router.replace(`/teacher/sba/new?gradeId=${encodeURIComponent(gradeId)}&subjectId=${encodeURIComponent(next)}`, { scroll: false });
          }} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 disabled:opacity-50">
          <option value="">{gradeId ? "Select learning area" : "Choose Grade first"}</option>
          {learningAreas.map(row => <option key={row.subject_id} value={row.subject_id}>
            {row.subject_name} ({row.outcome_count} outcomes)
          </option>)}
        </select>
      </label>
      {!gradeId && <p className="text-sm text-foreground/65 sm:col-span-2">Choose a Grade to see its available learning areas.</p>}
      {gradeId && learningAreas.length === 0 && <p role="status" className="text-sm text-amber-800 sm:col-span-2">
        This Grade has no active learning outcomes in the local curriculum database. Its school task form stays unavailable until the outcomes are imported and checked.
      </p>}
      {selected && <p className="text-sm text-foreground/65 sm:col-span-2">
        {selected.outcome_count} active outcomes are available for teacher-defined school tasks.
        {selected.verified_count < selected.outcome_count && <> {selected.outcome_count - selected.verified_count} do not yet have fully verified official source status; review the source wording before using them. This selection does not establish an official KNEC task format.</>}
      </p>}
    </div>
    {loaded && outcomes.length > 0 && <SbaTaskForm gradeId={gradeId} subjectId={subjectId} outcomes={outcomes} />}
    {selected && !loaded && <p role="status" className="mt-5 text-sm text-foreground/65">Loading learning outcomes…</p>}
  </>;
}
