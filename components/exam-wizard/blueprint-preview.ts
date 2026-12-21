import { getSchoolAssessmentType, resolveAssessmentRules, resolveTeacherDefinedCbcComponents, type AssessmentContext } from "@/lib/assessment/rules";
import { resolveAssessmentProfile } from "@/lib/assessment/profiles";
import { buildExamBlueprint } from "@/lib/blueprint/engine";
import type { ExamBlueprint } from "@/lib/blueprint/types";
import type { Strand, WizardData } from "./types";
import { TEACHER_SCAN_SCOPE_ID, TEACHER_SCAN_STRAND_ID } from "@/lib/scan-to-exam/scope";
export function buildPreview(
  data: WizardData,
  strands: Strand[]
): ExamBlueprint | null {
  if (
    !data.educationSystem ||
    !data.level ||
    !data.gradeId ||
    !data.gradeName ||
    !data.subjectId ||
    !data.subjectName ||
    !data.examType ||
    !data.difficulty ||
    !data.marks ||
    !data.duration
  ) {
    return null;
  }

  const assessmentType = getSchoolAssessmentType(data.examType);
  if (!assessmentType) return null;
  const context: AssessmentContext = {
    educationSystem: data.educationSystem,
    level: data.level,
    gradeName: data.gradeName,
    subjectName: data.subjectName,
  };
  const rules = resolveAssessmentRules(
    context,
    data.examType,
    data.examStructure
  );
  const componentRule = rules.officialComponentRule;
  const teacherComponents = resolveTeacherDefinedCbcComponents(context, data.examType);
  const component =
    componentRule?.verificationStatus === "VERIFIED"
      ? componentRule.components.find(
          (candidate) => candidate.id === data.componentId
        ) ?? teacherComponents.find(candidate => candidate.id === data.componentId) ?? null
      : teacherComponents.find(candidate => candidate.id === data.componentId) ?? null;
  const curriculum = strands.flatMap((strand) =>
    strand.sub_strands
      .filter((subStrand) => (data.taughtTopicIds ?? data.topicIds).includes(subStrand.id))
      .map((subStrand) => ({
        curriculumId: subStrand.id,
        parentId: strand.id,
        parentName: strand.name,
        name: subStrand.name,
        parentSortOrder: strand.sort_order,
        sortOrder: subStrand.sort_order,
        gradeId: data.gradeId,
        subjectId: data.subjectId,
        isActive: true,
        verificationStatus: subStrand.verification_status,
        sourceRef: subStrand.source_ref,
        outcomesAvailable: false,
      }))
  );
  if (data.sourceMode === "teacher_scan" && data.scanEvidenceRevision) curriculum.push({ curriculumId: TEACHER_SCAN_SCOPE_ID, parentId: TEACHER_SCAN_STRAND_ID, parentName: "Teacher-confirmed scanned material", name: "Reviewed scan evidence", parentSortOrder: 0, sortOrder: 0, gradeId: data.gradeId, subjectId: data.subjectId, isActive: true, verificationStatus: "unverified", sourceRef: `teacher_scan:revision:${data.scanEvidenceRevision}`, outcomesAvailable: false });

  try {
    const assessmentProfile = resolveAssessmentProfile({
      educationSystem: data.educationSystem,
      level: data.level,
      gradeName: data.gradeName,
      subjectName: data.subjectName,
      assessmentType: assessmentType.id,
      examStructure: data.examStructure,
      component,
      requestedMarks: data.marks,
      requestedDurationMinutes: data.duration,
      schoolMcqMode: data.schoolMcqMode,
      schoolMcqCount: data.schoolMcqCount,
    });
    return buildExamBlueprint({
      educationSystem: data.educationSystem,
      educationLevel: data.level,
      gradeId: data.gradeId,
      gradeName: data.gradeName,
      subjectId: data.subjectId,
      subjectName: data.subjectName,
      assessmentType,
      examStructure: data.examStructure,
      allowedExamStructures: rules.allowedExamStructures,
      component,
      allowedComponentIds: [...(componentRule?.verificationStatus === "VERIFIED" ? componentRule.components.map(candidate => candidate.id) : []), ...teacherComponents.map(candidate => candidate.id)],
      assessmentProfile,
      totalMarks: data.marks,
      durationMinutes: data.duration,
      difficulty: data.difficulty,
      curriculum,
    });
  } catch {
    return null;
  }
}

