import { UUID_PATTERN } from "../admin/validation.ts";
import { getCatalogRepository } from "../catalog/index.ts";
import { getCurriculumReadRepository } from "../curriculum-read/index.ts";
import { deriveSeniorSchoolSubjects, isSeniorSchoolGrade } from "../curriculum/senior-school.ts";

export type ScanTeachingContext = { gradeId: string; subjectId: string };

export function readScanTeachingContext(value: unknown): ScanTeachingContext | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  return typeof record.gradeId === "string" && UUID_PATTERN.test(record.gradeId) && typeof record.subjectId === "string" && UUID_PATTERN.test(record.subjectId)
    ? { gradeId: record.gradeId, subjectId: record.subjectId } : null;
}

export function requireMatchingScanTeachingContext(value: unknown, gradeId: string, subjectId: string): ScanTeachingContext {
  const context = readScanTeachingContext(value);
  if (!context || context.gradeId !== gradeId || context.subjectId !== subjectId)
    throw new Error("This scan collection is not confirmed for the selected grade and subject. Choose a matching collection or set its teaching context and reconfirm it.");
  return context;
}

export async function assertScanTeachingContext(gradeId: string, subjectId: string): Promise<ScanTeachingContext> {
  if (!UUID_PATTERN.test(gradeId) || !UUID_PATTERN.test(subjectId)) throw new Error("Select a valid grade and subject for this scan collection.");
  const catalog = await getCatalogRepository();
  const [grade, subject, contexts] = await Promise.all([
    catalog.getGradeById(gradeId), catalog.getSubjectById(subjectId),
    (await getCurriculumReadRepository()).listSubjectContextsForGrade(gradeId),
  ]);
  const available = grade && (isSeniorSchoolGrade(grade.name, grade.level)
    ? deriveSeniorSchoolSubjects(await catalog.listSubjectsByName()).some(item => item.id === subjectId)
    : contexts.some(item => item.subject_id === subjectId && item.is_active));
  if (!grade || !subject || !available)
    throw new Error("This grade and subject do not have an active teaching context.");
  return { gradeId, subjectId };
}
