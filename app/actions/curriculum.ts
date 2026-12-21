"use server";

import { UUID_PATTERN } from "@/lib/admin/validation";
import { getCurriculumReadRepository } from "@/lib/curriculum-read";
import type { WizardStrand } from "@/lib/curriculum-read/contracts";
import { getCatalogRepository } from "@/lib/catalog";
import { deriveAvailableSubjects } from "@/lib/curriculum/exam-selection";
import { resolveCurriculumCoveragePolicy } from "@/lib/assessment/coverage-policy";
import { listGroundedTextbooks } from "@/lib/grounding/server";
import { resolveAssessmentRules, type AssessmentContext, type SchoolAssessmentTypeId } from "@/lib/assessment/rules";
import {
  deriveSeniorSchoolSubjects,
  isSeniorSchoolGrade,
} from "@/lib/curriculum/senior-school";

export async function listActiveCurriculumGradeIds() {
  try {
    return { data: await (await getCurriculumReadRepository()).listActiveGradeIds(), error: null };
  } catch {
    return { data: null, error: "Could not load active curriculum contexts." };
  }
}

export async function listCurriculumSubjects(gradeId: string) {
  if (!UUID_PATTERN.test(gradeId)) return { data: null, error: "Invalid grade." };
  try {
    return { data: await (await getCurriculumReadRepository()).listSubjectContextsForGrade(gradeId), error: null };
  } catch {
    return { data: null, error: "Could not load subjects with active curriculum." };
  }
}

export async function listWizardSubjects(gradeId: string) {
  if (!UUID_PATTERN.test(gradeId)) return { data: null, error: "Invalid grade." };
  try {
    const catalog = await getCatalogRepository();
    const grade = await catalog.getGradeById(gradeId);
    if (!grade) return { data: null, error: "Grade not found." };

    if (isSeniorSchoolGrade(grade.name, grade.level)) {
      return { data: deriveSeniorSchoolSubjects(await catalog.listSubjectsByName()), error: null };
    }

    const rows = await (await getCurriculumReadRepository()).listSubjectContextsForGrade(gradeId);
    return { data: deriveAvailableSubjects(rows, gradeId), error: null };
  } catch {
    return { data: null, error: "Could not load available subjects." };
  }
}

export async function listActiveCurriculum(gradeId: string, subjectId: string) {
  if (!UUID_PATTERN.test(gradeId) || !UUID_PATTERN.test(subjectId)) {
    return { data: null, error: "Invalid curriculum context." };
  }
  try {
    return { data: await (await getCurriculumReadRepository()).listActiveHierarchy(gradeId, subjectId), error: null };
  } catch {
    return { data: null, error: "Could not load the active curriculum for this class and subject." };
  }
}

/** Resolve official stage scope from canonical IDs; never trust a client grade list. */
export async function listAssessmentCurriculum(gradeId: string, subjectId: string, assessmentType: SchoolAssessmentTypeId, componentId: string, year: number) {
  if (!UUID_PATTERN.test(gradeId) || !UUID_PATTERN.test(subjectId) || !Number.isInteger(year) || year < 2025 || year > 2100) {
    return { data: null, error: "Invalid assessment curriculum context." };
  }
  try {
    const catalog = await getCatalogRepository();
    const [grade, subject, grades] = await Promise.all([catalog.getGradeById(gradeId), catalog.getSubjectById(subjectId), catalog.listGradesByCreation()]);
    if (!grade || !subject) return { data: null, error: "Grade or subject is unavailable." };
    const context: AssessmentContext = { educationSystem: grade.name.startsWith("Form") ? "8-4-4" : "CBC", level: grade.level, gradeName: grade.name, subjectName: subject.name };
    const rules = resolveAssessmentRules(context, assessmentType, assessmentType === "kjsea_practice" ? "kjsea_style" : assessmentType === "mock" ? "kcse_style" : "standard");
    const component = rules.officialComponentRule?.components.find(item => item.id === componentId);
    const policy = resolveCurriculumCoveragePolicy({ gradeName: grade.name, assessmentType, componentCode: component?.paperCode ?? null, year });
    const sourceGrades = policy.status === "VERIFIED" ? policy.allowedSourceGradeNames.map(name => grades.find(item => item.name === name)) : [grade];
    if (sourceGrades.some(item => !item)) return { data: null, error: "The assessment source-grade catalogue is incomplete." };
    const curriculum = await getCurriculumReadRepository();
    const strands: Array<WizardStrand & { source_grade_name: string; source_grade_id: string }> = [];
    const sourceGradeBooks: Array<{ gradeId: string; gradeName: string; textbooks: Awaited<ReturnType<typeof listGroundedTextbooks>> }> = [];
    for (const sourceGrade of sourceGrades) {
      const source = sourceGrade!;
      const contexts = await curriculum.listSubjectContextsForGrade(source.id);
      if (!contexts.some(item => item.subject_id === subjectId && item.is_active)) return { data: null, error: `No active ${subject.name} curriculum is available for ${source.name}.` };
      const hierarchy = await curriculum.listActiveHierarchy(source.id, subjectId);
      strands.push(...hierarchy.map(item => ({ ...item, source_grade_name: source.name, source_grade_id: source.id })));
      sourceGradeBooks.push({ gradeId: source.id, gradeName: source.name, textbooks: await listGroundedTextbooks(subjectId, source.id) });
    }
    return { data: { policy, strands, sourceGradeBooks }, error: null };
  } catch {
    return { data: null, error: "Could not load the assessment source curriculum." };
  }
}
