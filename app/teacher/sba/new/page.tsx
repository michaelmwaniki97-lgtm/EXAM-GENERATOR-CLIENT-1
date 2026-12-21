import Link from "next/link";
import { schoolSbaOwner } from "@/lib/assessment/sba-auth";
import { listSchoolSbaCurriculum } from "@/lib/assessment/sba-postgres";
import { SbaCurriculumSelector } from "@/components/sba/sba-curriculum-selector";

export default async function NewSbaTaskPage({ searchParams }: {
  searchParams: Promise<{ gradeId?: string; subjectId?: string }> }) {
  const owner = await schoolSbaOwner();
  const requested = await searchParams;
  const gradeId = requested.gradeId ?? "";
  const subjectId = requested.subjectId ?? "";
  const catalogue = await listSchoolSbaCurriculum(owner);
  const validPair = catalogue.combinations.some(row => row.grade_id === gradeId && row.subject_id === subjectId);
  const selection = validPair ? await listSchoolSbaCurriculum(owner, gradeId, subjectId) : catalogue;
  return <main className="teacher-page max-w-4xl">
    <Link href="/teacher/sba" className="text-sm text-accent underline">← My assessments</Link>
    <h2 className="editorial-heading mt-4 text-4xl">Create a school task</h2>
    <p className="mt-3 text-sm leading-6 text-foreground/70">Choose a Grade to see learning areas with active local outcomes, then author the learner task and evidence-based rubric. This does not create an official national assessment.</p>
    <SbaCurriculumSelector key={`${gradeId}:${subjectId}`} grades={catalogue.grades}
      combinations={catalogue.combinations} initialGradeId={gradeId} initialSubjectId={subjectId}
      outcomes={selection.outcomes} />
  </main>;
}
