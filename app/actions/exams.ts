"use server";

import { PaperBudgetExceededError } from "@/lib/ai/paper-budget";

import { appendFileSync } from "node:fs";
import { join } from "node:path";

import {
  assessmentStyleEvidencePrompt,
  retrieveAssessmentStyle,
  type RuntimeStyleGrounding,
} from "@/lib/assessment-style/server";
import { resolveTaughtScope } from "@/lib/grounding/core";
import { compileSectionSourceAssignments } from "@/lib/grounding/section-assignments";
import { assertSectionEvidenceSufficiency } from "@/lib/grounding/section-sufficiency";
import { anthropicFailureMessage } from "@/lib/ai/provider-message";
import { DahlProviderError } from "@/lib/ai/dahl";
import { listGroundedTextbooks, prepareCombinedGrounding, restoreCombinedGrounding } from "@/lib/grounding/server";

import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { getIdentityReadRepository } from "@/lib/identity-read";
import { generateExam as callAi, AiProviderTimeoutError, FinalExamValidationError, GenerationDeadlineError, type TopicInput } from "@/lib/ai/generate-exam";
import {
  APPLICATION_EXAM_LIMITS,
  examStructureLabel,
  getSchoolAssessmentType,
  inferEducationSystem,
  isSupportedNewExamGrade,
  resolveAssessmentRules,
  resolveTeacherDefinedCbcComponents,
  type AssessmentContext,
  type CanonicalAssessmentComponent,
  isTeacherDefinedCbcComponent,
} from "@/lib/assessment/rules";
import {
  validateAssessmentSelection,
  validateBasicExamInput,
} from "@/lib/assessment/validation";
import { resolveAssessmentProfile } from "@/lib/assessment/profiles";
import { validateTeacherPracticalTask } from "@/lib/assessment/practical-task";
import { resolveCurriculumCoveragePolicy, validateSourceTextbookSelections } from "@/lib/assessment/coverage-policy";
import { UUID_PATTERN } from "@/lib/admin/validation";
import {
  BlueprintBuildError,
  buildExamBlueprint,
} from "@/lib/blueprint/engine";
import type { BlueprintCurriculumNode } from "@/lib/blueprint/types";
import {
  buildCurriculumSelectionSnapshot,
  validateNewExamCurriculumSelection,
  type CurriculumSelectionSnapshot,
  type CurriculumVerificationStatus,
  type SelectedCurriculumRow,
} from "@/lib/curriculum/exam-selection";
import type { WizardData } from "@/components/exam-wizard/types";
import { type GroundingProvenance } from "@/lib/textbooks/exam-grounding";
import { acquiredOrThrow, claimFullGeneration, failAiReservation, persistGeneratedExam } from "@/lib/ai/abuse-controls";
import { GenerationPlanChangedError, readOwnedGenerationProgress } from "@/lib/ai/generation-checkpoint";
import { SourcePreparationError } from "@/lib/ai/source-preparation";
import { getDatabaseBackendName } from "@/lib/db";
import { AiAbuseControlError, assertGenerationProviderBudget } from "@/lib/ai/abuse-controls-core";
import { getCatalogRepository } from "@/lib/catalog";
import { getCurriculumReadRepository } from "@/lib/curriculum-read";
import { buildQuestionProvenance } from "@/lib/provenance/question-provenance";
import { snapshotSchoolBranding } from "@/lib/school-branding/server";
import { resolveTeacherScanGenerationSource } from "@/lib/scan-to-exam/generation-source";
import { providerCapabilities } from "@/lib/ai/provider-capabilities";
import { TEACHER_SCAN_SCOPE_ID, TEACHER_SCAN_STRAND_ID } from "@/lib/scan-to-exam/scope";
import { resolveEligiblePrescribedTexts } from "@/lib/prescribed-texts/server";
import { prescribedTextProvenance, type PrescribedTextRecord } from "@/lib/prescribed-texts/registry";
import { validateLiteratureSelection } from "@/lib/prescribed-texts/component-rules";

export type GenerateExamState = { error: string; preserveRequest?: boolean } | undefined;

/** Development-only preflight telemetry. Values are fixed reason codes, never request data. */
function preGenerationDiagnostic(stage: string, reason: string) {
  if (process.env.NODE_ENV !== "development") return;
  console.info("[Exam Generation]", JSON.stringify({ event: "pre_generation_failed", stage, reason }));
}

function preGenerationFailure(
  stage: string,
  reason: string,
  error: string,
  preserveRequest?: boolean
): Exclude<GenerateExamState, undefined> {
  preGenerationDiagnostic(stage, reason);
  return preserveRequest === undefined ? { error } : { error, preserveRequest };
}

function developmentGenerationDiagnostic(
  event: string,
  details: Record<string, unknown> = {}
) {
  if (process.env.NODE_ENV !== "development") return;
  const entry = { event, ...details };
  const line = `[generate] ${JSON.stringify(entry)}`;
  console.info(line);
  try {
    appendFileSync(
      join(process.cwd(), ".client1-generation-diagnostics.log"),
      `${new Date().toISOString()} ${line}\n`,
      "utf8"
    );
  } catch {
    // Diagnostics must never interfere with the teacher's generation request.
  }
}

function safeFetchFailure(error: unknown): Record<string, unknown> {
  const chain: Array<Record<string, unknown>> = [];
  let current: unknown = error;

  for (let depth = 0; depth < 4 && current instanceof Error; depth += 1) {
    const candidate = current as Error & {
      code?: unknown;
      syscall?: unknown;
      hostname?: unknown;
      port?: unknown;
    };
    chain.push({
      name: candidate.name,
      message: candidate.message.replace(/sk-[A-Za-z0-9_-]+/g, "[redacted]").slice(0, 240),
      ...(typeof candidate.code === "string" ? { code: candidate.code } : {}),
      ...(typeof candidate.syscall === "string" ? { syscall: candidate.syscall } : {}),
      ...(typeof candidate.hostname === "string" ? { hostname: candidate.hostname } : {}),
      ...(typeof candidate.port === "number" ? { port: candidate.port } : {}),
    });
    current = candidate.cause;
  }

  return { errorChain: chain };
}

function publicGenerationFailure(error: unknown): string {
  // Billing failures are terminal; retain the reviewed source and tell the teacher why no draft was saved.
  let current: unknown = error;
  let validationFailure = false;
  for (let depth = 0; depth < 6 && current instanceof Error; depth += 1) {
    if (current instanceof GenerationPlanChangedError) return "The saved generation plan changed. Review the source assignments and start a new request.";
    if (current instanceof SourcePreparationError) return current.page === null
      ? "The assigned pages exceed bounded source preparation. Select shorter reviewed passages for this question."
      : `Page ${current.page} could not yield a verified extract for an assigned question. Review that page or assign a shorter passage.`;
    if (current instanceof PaperBudgetExceededError) return "The configured AI paper budget was reached before another request. No exam draft was saved. Reduce the paper size or ask an administrator to review the limit.";
    const providerMessage = anthropicFailureMessage(current);
    if (providerMessage) return providerMessage;
    if (current instanceof DahlProviderError) {
      if (current.status === 429) return "Dahl is busy and could not start your exam. Your settings are kept. Wait a little, then try again.";
      if (current.status === 402) return "Dahl's token allocation is unavailable. Your settings are kept. Ask an administrator to check the provider account.";
      if (current.status === 401 || current.status === 403) return "Dahl could not authorize this request. Your settings are kept. Ask an administrator to check the provider configuration.";
    }
    if (current instanceof AiProviderTimeoutError || current instanceof GenerationDeadlineError) {
      return current.message;
    }
    if (current instanceof FinalExamValidationError) {
      const affected = current.affectedQuestionNumbers.length ? ` Question${current.affectedQuestionNumbers.length > 1 ? "s" : ""} ${current.affectedQuestionNumbers.join(", ")} need${current.affectedQuestionNumbers.length === 1 ? "s" : ""} attention.` : "";
      if (current.providerInterrupted) return `The AI provider connection failed while completing the marking scheme, so the draft was not saved.${affected} Retry when the provider is reachable; the confirmed scan remains available.`;
      if (current.diagnostics.categories.includes("grounding_validation")) return `The draft included content outside the confirmed source, so it was not saved.${affected} Review the scan transcription and use a source that covers the requested marks and methods before generating again.`;
      if (current.diagnostics.categories.some(category => category.startsWith("marking_") || category === "question_marking_mark_mismatch" || category === "semantic_exam_validation")) return `The marking scheme could not be verified, so the draft was not saved.${affected} Check the source and try a smaller paper or revise the question scope.`;
      return `The draft did not meet its paper and marking contracts, so it was not saved.${affected} Check the assessment settings before retrying.`;
    }
    validationFailure ||= current.message.startsWith("The AI could not produce")
      || current.message.startsWith("Staged exam validation failed");
    current = current.cause;
  }
  return validationFailure
    ? "The generated exam failed validation. Please try again."
    : "Exam generation failed. Please try again.";
}

type TopicRow = {
  id: string;
  name: string;
  sort_order: number;
  source_ref: string | null;
  verification_status: CurriculumVerificationStatus;
  strands: {
    id: string;
    name: string;
    sort_order: number;
    subject_id: string;
    grade_id: string;
    is_active: boolean;
    source_ref: string | null;
    verification_status: CurriculumVerificationStatus;
    strand_objectives: Array<{ description: string; sort_order: number }>;
  } | null;
  learning_outcomes: Array<{ description: string; sort_order: number }>;
};

// A scan package is evidence, not a curriculum record.  This stable in-memory
// scope lets the existing blueprint/persistence path represent that distinction
// without manufacturing a database curriculum row or relaxing ownership checks.
function teacherScanScopeRow(gradeId: string, subjectId: string, revision: number): TopicRow {
  return {
    id: TEACHER_SCAN_SCOPE_ID,
    name: "Reviewed scan evidence",
    sort_order: 0,
    source_ref: `teacher_scan:revision:${revision}`,
    verification_status: "unverified",
    strands: {
      id: TEACHER_SCAN_STRAND_ID,
      name: "Teacher-confirmed scanned material",
      sort_order: 0,
      subject_id: subjectId,
      grade_id: gradeId,
      is_active: true,
      source_ref: `teacher_scan:revision:${revision}`,
      verification_status: "unverified",
      strand_objectives: [],
    },
    learning_outcomes: [],
  };
}

function toSelectionRows(rows: readonly TopicRow[]): SelectedCurriculumRow[] {
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    sort_order: row.sort_order,
    source_ref: row.source_ref,
    verification_status: row.verification_status,
    strand: row.strands
      ? {
          id: row.strands.id,
          name: row.strands.name,
          sort_order: row.strands.sort_order,
          grade_id: row.strands.grade_id,
          subject_id: row.strands.subject_id,
          is_active: row.strands.is_active,
          source_ref: row.strands.source_ref,
          verification_status: row.strands.verification_status,
        }
      : null,
  }));
}

function toTopicInputs(
  snapshot: readonly CurriculumSelectionSnapshot[],
  rows: readonly TopicRow[]
): TopicInput[] {
  const rowById = new Map(rows.map((row) => [row.id, row]));

  return snapshot.flatMap((strand) =>
    strand.subStrands.map((subStrand) => {
      const row = rowById.get(subStrand.id)!;
      const topicObjectives = [...(row.strands?.strand_objectives ?? [])].sort(
        (a, b) => a.sort_order - b.sort_order
      );
      const outcomes = [...row.learning_outcomes].sort(
        (a, b) => a.sort_order - b.sort_order
      );

      return {
        strandName: strand.strandName,
        subStrandName: subStrand.name,
        outcomes: topicObjectives.length
          ? topicObjectives.map((objective) => objective.description)
          : outcomes.map((outcome) => outcome.description),
        outcomeScope: topicObjectives.length ? "strand" : "sub_strand",
      };
    })
  );
}

function toBlueprintCurriculum(
  rows: readonly TopicRow[],
  educationSystem: "CBC" | "8-4-4"
): BlueprintCurriculumNode[] {
  return rows.map((row) => {
    const parent = row.strands!;
    const outcomesAvailable =
      educationSystem === "CBC"
        ? row.learning_outcomes.length > 0
        : parent.strand_objectives.length > 0 ||
          row.learning_outcomes.length > 0;

    return {
      curriculumId: row.id,
      parentId: parent.id,
      parentName: parent.name,
      name: row.name,
      parentSortOrder: parent.sort_order,
      sortOrder: row.sort_order,
      gradeId: parent.grade_id,
      subjectId: parent.subject_id,
      isActive: parent.is_active,
      verificationStatus: row.verification_status,
      sourceRef: row.source_ref,
      outcomesAvailable,
    };
  });
}

export async function generateExam(data: WizardData, requestId: string): Promise<GenerateExamState> {
  const validationError = validateBasicExamInput(data, APPLICATION_EXAM_LIMITS);
  if (validationError) return preGenerationFailure("request_validation", "basic_input_invalid", validationError);

  const scanMode=data.sourceMode==="teacher_scan";
  if (data.sourceMode && data.sourceMode !== "textbook" && !scanMode) return { error: "Choose a valid assessment source mode." };
  if (scanMode && data.textbookId || !scanMode && data.scanSessionId) return { error: "The selected scan and textbook sources cannot be mixed. Review the assessment source." };
  if (!scanMode && !data.textbookId) return { error: "A ready textbook is required for Client1 assessments." };
  if (scanMode && (!data.scanSessionId || !Number.isInteger(data.scanEvidenceRevision))) return { error: "Choose a confirmed scanned learning-material package." };
  let confirmedScope!: ReturnType<typeof resolveTaughtScope>;
  if (!scanMode) {
    try { confirmedScope = resolveTaughtScope(data.topicIds, data); } catch(error) { return { error: error instanceof Error ? error.message : "Select taught curriculum areas." }; }
    data = {...data, topicIds:confirmedScope.topicIds};
  }

  let user;
  try {
    user = await getCurrentUser();
  } catch {
    return preGenerationFailure("authentication", "session_lookup_failed", "Your session could not be verified. Please try again.");
  }
  if (!user) return preGenerationFailure("authentication", "not_signed_in", "You must be signed in to generate an exam.");

  let teacher;
  try {
    teacher = await (await getIdentityReadRepository()).getTeacherIdentity();
  } catch {
    return preGenerationFailure("authorization", "teacher_identity_lookup_failed", "Teacher access could not be verified. Please try again.");
  }
  if (!teacher) return preGenerationFailure("authorization", "teacher_identity_missing", "Only teachers can generate exams.");

  let catalog;
  try {
    catalog = await getCatalogRepository();
  } catch {
    return preGenerationFailure("catalog", "catalog_repository_unavailable", "Exam setup data is temporarily unavailable. Please try again.");
  }
  let grade;
  try {
    grade = await catalog.getGradeById(data.gradeId);
  } catch {
    return preGenerationFailure("catalog", "grade_lookup_failed", "The selected Grade or Form could not be loaded. Please try again.");
  }
  if (!grade) {
    return preGenerationFailure("catalog", "grade_not_found", "The selected Grade or Form does not exist.");
  }
  const educationSystem = inferEducationSystem(grade.name);
  if (
    !educationSystem ||
    !isSupportedNewExamGrade(grade.name, grade.level) ||
    educationSystem !== data.educationSystem ||
    grade.level !== data.level
  ) {
    return preGenerationFailure("catalog", "grade_context_mismatch", "The selected education system, level, and Grade/Form do not match.");
  }

  let subject;
  try {
    subject = await catalog.getSubjectById(data.subjectId);
  } catch {
    return preGenerationFailure("catalog", "subject_lookup_failed", "The selected subject could not be loaded. Please try again.");
  }
  if (!subject) {
    return preGenerationFailure("catalog", "subject_not_found", "The selected subject does not exist.");
  }

  const context: AssessmentContext = {
    educationSystem,
    level: grade.level,
    gradeName: grade.name,
    subjectName: subject.name,
  };
  const assessmentRules = resolveAssessmentRules(
    context,
    data.examType,
    data.examStructure
  );
  const assessmentError = validateAssessmentSelection({
    assessmentTypeId: data.examType,
    examStructureId: data.examStructure,
    componentId: data.componentId,
    allowedAssessmentTypeIds: assessmentRules.allowedAssessmentTypes.map(
      (type) => type.id
    ),
    allowedExamStructureIds: assessmentRules.allowedExamStructures,
    componentRule: assessmentRules.officialComponentRule,
    teacherDefinedComponentIds: resolveTeacherDefinedCbcComponents(context, data.examType).map((component) => component.id),
    allowTeacherDefinedComponents: data.examStructure === "standard" && data.assessmentGenerationMode === "teacher_customized",
  });
  if (assessmentError) return preGenerationFailure("assessment_validation", "assessment_selection_invalid", assessmentError);

  const assessmentType = getSchoolAssessmentType(data.examType);
  if (!assessmentType) {
    return preGenerationFailure("assessment_validation", "assessment_type_invalid", "The selected assessment type is invalid.");
  }

  const componentRule = assessmentRules.officialComponentRule;
  const teacherDefinedComponents = resolveTeacherDefinedCbcComponents(
    context,
    data.examType
  );
  let component: CanonicalAssessmentComponent | null =
    teacherDefinedComponents.find((candidate) => candidate.id === data.componentId) ?? null;
  if (componentRule?.verificationStatus === "VERIFIED") {
    component =
      componentRule.components.find(
        (candidate) => candidate.id === data.componentId
      ) ??
      (componentRule.components.length === 1 &&
      !componentRule.componentSelectionRequired
        ? componentRule.components[0]
        : component);
  }

  if (component && isTeacherDefinedCbcComponent(component) && !["WRITTEN", "SBA_WRITTEN"].includes(component.category)) {
    return preGenerationFailure("assessment_profile", "teacher_defined_task_contract_missing", "This teacher-defined CBC assessment category needs a task or rubric contract before it can be generated.");
  }
  if (data.schoolMcqMode !== undefined && !["written", "mcq", "mixed"].includes(data.schoolMcqMode)) {
    return preGenerationFailure("assessment_profile", "school_mcq_mode_invalid", "Select a valid school question format.");
  }
  if ((data.schoolMcqMode === "mcq" || data.schoolMcqMode === "mixed") && (data.examStructure !== "standard" || data.examType === "kpsea_practice" || data.examType === "kjsea_practice" || (component && (!isTeacherDefinedCbcComponent(component) || !["WRITTEN", "SBA_WRITTEN"].includes(component.category))) || (data.schoolMcqMode === "mcq" && data.marks! > 100))) {
    return preGenerationFailure("assessment_profile", "school_mcq_mode_unavailable", "School MCQ and mixed modes require a standard school written assessment. All-MCQ papers may have at most 100 items; mixed papers may have at most 100 MCQs.");
  }
  if (data.schoolMcqMode === "mixed" && (!Number.isInteger(data.schoolMcqCount) || data.schoolMcqCount! < 1 || data.schoolMcqCount! > 100 || data.schoolMcqCount! >= data.marks!)) {
    return preGenerationFailure("assessment_profile", "school_mcq_count_invalid", "Choose 1–100 MCQs and leave at least one mark for written questions.");
  }
  const officialComponent = component && !isTeacherDefinedCbcComponent(component)
    ? component
    : null;

  const assessmentProfile = resolveAssessmentProfile({
    educationSystem,
    level: grade.level,
    gradeName: grade.name,
    subjectName: subject.name,
    assessmentType: assessmentType.id,
    examStructure: data.examStructure,
    component,
    requestedMarks: data.marks!,
    requestedDurationMinutes: data.duration!,
    schoolMcqMode: data.schoolMcqMode,
    schoolMcqCount: data.schoolMcqCount,
  });
  let prescribedWork: PrescribedTextRecord | null = null;
  let prescribedApplicability: import("@/lib/prescribed-texts/applicability").PrescribedTextComponentApplicability | null = null;
  const literatureSelectionError = validateLiteratureSelection(officialComponent?.paperCode ?? null, data.prescribedTextId ? 1 : 0);
  if (literatureSelectionError) return preGenerationFailure("prescribed_text", "component_rule_unverified", literatureSelectionError);
  if (data.prescribedTextId) {
    try {
      const resolved = (await resolveEligiblePrescribedTexts({ educationSystem, subjectId: subject.id, gradeId: grade.id, year: data.year!, componentCode: officialComponent?.paperCode ?? null })).find((entry) => entry.work.id === data.prescribedTextId);
      prescribedWork = resolved?.work ?? null; prescribedApplicability = resolved?.applicability ?? null;
    } catch {
      return preGenerationFailure("prescribed_text", "registry_lookup_failed", "Verified prescribed works could not be loaded. Please try again.");
    }
    if (!prescribedWork) return preGenerationFailure("prescribed_text", "selection_ineligible", "The selected prescribed work is unavailable for this class, year, and component.");
  }
  if (
    assessmentProfile.ruleStatus === "OFFICIAL_VERIFIED" &&
    data.marks !== assessmentProfile.paper.totalMarks
  ) {
    return preGenerationFailure("assessment_profile", "verified_profile_marks_mismatch", `This verified ${assessmentProfile.paper.paperCode} practice profile requires exactly ${assessmentProfile.paper.totalMarks} marks and ${assessmentProfile.paper.durationMinutes} minutes.`);
  }
  const generationMode = data.assessmentGenerationMode ?? "official_format";
  if (officialComponent && assessmentProfile.productionStatus === "DRAFT_BLOCKED") {
    return preGenerationFailure("assessment_profile", "component_format_unverified", `The selected ${officialComponent.paperCode} paper is confirmed as multiple choice, but its complete item and passage format is not yet verified for generation.`);
  }
  if (officialComponent && assessmentProfile.ruleStatus !== "OFFICIAL_VERIFIED" && generationMode !== "teacher_customized") {
    return preGenerationFailure("assessment_profile", "component_structure_unverified", `The selected ${officialComponent.paperCode} paper identity is verified, but its full marks, sections, and choice rules are not yet verified for generation.`);
  }
  const isCustomizedPractical = generationMode === "teacher_customized" && component?.deliveryMode === "PRACTICAL";
  const practicalSpecification = data.practicalTaskSpecification?.trim() ?? "";
  const practicalTaskError = validateTeacherPracticalTask({ teacherCustomized: generationMode === "teacher_customized", practical: component?.deliveryMode === "PRACTICAL", reviewedScan: scanMode, candidateTask: practicalSpecification });
  if (practicalTaskError) {
    return preGenerationFailure("practical_preflight", "candidate_task_missing", practicalTaskError);
  }
  if (officialComponent && data.duration !== assessmentProfile.paper.durationMinutes) {
    return preGenerationFailure("assessment_profile", "verified_component_duration_mismatch", `The verified ${assessmentProfile.paper.paperCode} component duration is ${assessmentProfile.paper.durationMinutes} minutes and cannot be silently overridden.`);
  }

  let resolvedScan: Awaited<ReturnType<typeof resolveTeacherScanGenerationSource>> | null = null;
  let topicRows: TopicRow[] | null;
  if (scanMode) {
    try {
      resolvedScan = await resolveTeacherScanGenerationSource({
        mode: "teacher_scan",
        sessionId: data.scanSessionId!,
        evidenceRevision: data.scanEvidenceRevision!,
        gradeId: grade.id,
        subjectId: subject.id,
      });
    } catch (error) {
      return preGenerationFailure("scan_evidence", "scan_evidence_unavailable", error instanceof Error ? error.message : "The selected scanned evidence is unavailable.");
    }
    if (resolvedScan.visuals.length && !providerCapabilities().imageInput) return preGenerationFailure("scan_visual", "image_provider_unavailable", "This confirmed scan contains exact crops, but the selected Anthropic model is not configured for image input. Use reviewed text or enable an authorized image-capable model.");
    if (!resolvedScan.evidence.length && !data.sectionSourceAssignments?.length) return preGenerationFailure("scan_visual", "image_assignment_required", "Image-only evidence needs reviewed exact crops assigned to every question slot in Step 7 before generation.");
    data = { ...data, topicIds: [TEACHER_SCAN_SCOPE_ID] };
    confirmedScope = {
      topicIds: [TEACHER_SCAN_SCOPE_ID],
      description: data.scanEvidenceSummary?.trim() ?? "",
      exclusions: "",
      confirmed: true,
    };
    topicRows = [teacherScanScopeRow(grade.id, subject.id, resolvedScan.revision)];
  } else {
    try {
      topicRows = await (await getCurriculumReadRepository()).getSelectionTopics(data.topicIds) as TopicRow[];
    } catch {
      return preGenerationFailure("curriculum_lookup", "selected_topics_lookup_failed", "Could not load every selected curriculum record. Please review the selection.");
    }
    if (!topicRows || topicRows.length !== data.topicIds.length) {
      return preGenerationFailure("curriculum_lookup", "selected_topics_incomplete", "Could not load every selected curriculum record. Please review the selection.");
    }
  }

  const rows = topicRows as TopicRow[];
  const selectionRows = toSelectionRows(rows);
  const coveragePolicy = resolveCurriculumCoveragePolicy({ gradeName: grade.name, assessmentType: data.examType, componentCode: officialComponent?.paperCode ?? null, year: data.year! });
  const availableGrades = await catalog.listGradesByCreation();
  const coverageGradeIds = coveragePolicy.status === "VERIFIED"
    ? coveragePolicy.allowedSourceGradeNames.map(name => availableGrades.find(candidate => candidate.name === name)?.id).filter((id): id is string => Boolean(id))
    : [grade.id];
  if (coveragePolicy.status === "VERIFIED" && coverageGradeIds.length !== coveragePolicy.allowedSourceGradeNames.length) {
    return preGenerationFailure("curriculum_validation", "coverage_grades_unavailable", "The complete assessment source-grade catalogue is unavailable.");
  }
  const curriculumError = validateNewExamCurriculumSelection({
    gradeId: grade.id,
    subjectId: subject.id,
    selectedIds: data.topicIds,
    rows: selectionRows,
    allowedSourceGradeIds: coverageGradeIds,
    taughtTopicIds: confirmedScope.topicIds,
    requireVerified: coveragePolicy.status === "VERIFIED",
  });
  if (curriculumError) return preGenerationFailure("curriculum_validation", "curriculum_selection_invalid", curriculumError);
  const sourceTextbookSelection = scanMode ? { sources: [], error: null } : validateSourceTextbookSelections({
    targetGradeId: grade.id,
    targetTextbookId: data.textbookId,
    selectedSourceGradeIds: selectionRows.map(row => row.strand?.grade_id ?? ""),
    allowedSourceGradeIds: coverageGradeIds,
    additionalTextbooks: data.additionalTextbooks ?? [],
  });
  if (sourceTextbookSelection.error || sourceTextbookSelection.sources.some(source => !UUID_PATTERN.test(source.textbookId))) {
    return preGenerationFailure("grounding_validation", "source_grade_evidence_missing", sourceTextbookSelection.error ?? "Choose a valid source textbook for every selected grade.");
  }
  if (!scanMode) {
    try {
      for (const source of sourceTextbookSelection.sources) {
        const ready = await listGroundedTextbooks(subject.id, source.gradeId);
        if (!ready.some(book => book.id === source.textbookId)) return preGenerationFailure("grounding_validation", "source_textbook_unavailable", "A selected source textbook is not ready or authorized for its curriculum grade.");
      }
    } catch {
      return preGenerationFailure("grounding_validation", "source_textbook_lookup_failed", "Could not verify the selected source textbooks. Please try again.");
    }
  }

  const curriculumSelection = buildCurriculumSelectionSnapshot(selectionRows);
  if (curriculumSelection.length === 0) {
    return preGenerationFailure("curriculum_validation", "curriculum_selection_empty", "Please select at least one active curriculum area.");
  }

  let blueprint;
  try {
    blueprint = buildExamBlueprint({
      educationSystem,
      educationLevel: grade.level,
      gradeId: grade.id,
      gradeName: grade.name,
      subjectId: subject.id,
      subjectName: subject.name,
      assessmentType,
      examStructure: data.examStructure,
      allowedExamStructures: assessmentRules.allowedExamStructures,
      component,
      allowedComponentIds:
        [
          ...(componentRule?.verificationStatus === "VERIFIED"
            ? componentRule.components.map((candidate) => candidate.id)
            : []),
          ...teacherDefinedComponents.map((candidate) => candidate.id),
        ],
      assessmentProfile,
      totalMarks: data.marks!,
      durationMinutes: data.duration!,
      difficulty: data.difficulty as "easy" | "medium" | "hard",
      curriculum: toBlueprintCurriculum(rows, educationSystem),
      curriculumCoverage: { ...coveragePolicy, allowedSourceGradeIds: coverageGradeIds },
    });
  } catch (error) {
    return preGenerationFailure("blueprint", error instanceof BlueprintBuildError ? "blueprint_build_invalid" : "blueprint_build_failed", error instanceof BlueprintBuildError ? error.message : "Could not build a valid exam plan. Please review the configuration.");
  }

  try {
    assertGenerationProviderBudget(blueprint);
  } catch (error) {
    return preGenerationFailure("generation_budget", error instanceof AiAbuseControlError ? "provider_budget_exceeded" : "provider_budget_validation_failed", error instanceof AiAbuseControlError ? error.message : "This exam exceeds the supported generation budget.");
  }

  let claim;
  try {
    claim = acquiredOrThrow(await claimFullGeneration(teacher.id, requestId), "generation");
  } catch (error) {
    return preGenerationFailure("generation_claim", error instanceof AiAbuseControlError ? `claim_${error.code.toLowerCase()}` : "claim_unavailable", error instanceof AiAbuseControlError ? error.message : "Generation controls are temporarily unavailable.", error instanceof AiAbuseControlError && (error.code === "BUSY" || error.code === "UNAVAILABLE"));
  }
  if (claim.outcome === "completed" && claim.operation === "generation") {
    if (process.env.NODE_ENV === "development") console.info("[Exam Generation]", JSON.stringify({ event: "pre_generation_completed_request", stage: "generation_claim", reason: "existing_completed_generation" }));
    redirect(`/teacher/exams/${claim.examId}`);
  }
  const reservationId = claim.reservationId;
  let reservationClosed = false;

  // Branding is presentation-only and intentionally resolved outside the AI
  // prompt. The resulting immutable snapshot is persisted with the exam.
  let schoolBranding = null;
  try { schoolBranding = await snapshotSchoolBranding(teacher.id, data.showSchoolBranding !== false); } catch { schoolBranding = null; }

  try {

  const topics = toTopicInputs(curriculumSelection, rows);
  let combined;
  let scanEvidence: import("@/lib/grounding/core").Evidence[] = [];
  let scanInstructions = "";
  try {
    developmentGenerationDiagnostic("grounding_started", {
      topicCount: data.topicIds.length,
      selectedBookTopicCount: data.bookTopicIds?.length ?? 0,
      noteCount: data.noteIds?.length ?? 0,
    });
    if(scanMode){const scan=resolvedScan!;scanEvidence=scan.evidence;scanInstructions=scan.instructions;const source={kind:"teacher_scan" as const,documentId:data.scanSessionId!,revision:scan.revision,sha256:scan.sha256,embeddingIdentity:"teacher_scan",chunks:scan.evidence.map(e=>({id:e.chunkId,pageStart:e.pageStart,pageEnd:e.pageEnd,topicId:e.topicId}))};combined={textbookName:"Teacher-confirmed scan",manifest:{version:1 as const,textbookId:"teacher_scan",scope:confirmedScope,sources:[source]},contract:{version:1 as const,textbookId:"teacher_scan",scope:confirmedScope,sources:[source],textbookEvidence:[],noteEvidence:[],teacherScanEvidence:scan.evidence,teacherScanVisualEvidence:scan.visuals},textbookContext:{textbookId:"teacher_scan",chunks:[],visuals:[]}};}
    else combined = await prepareCombinedGrounding({textbookId:data.textbookId,gradeId:grade.id,subjectId:subject.id,sourceTextbooks:sourceTextbookSelection.sources.filter(source => source.gradeId !== grade.id),selectedIds:data.topicIds,bookTopicIds:data.bookTopicIds ?? [],scope:confirmedScope,noteIds:data.noteIds ?? [],sectionSourceAssignments:data.sectionSourceAssignments,topics:rows.map((row)=>({id:row.id,gradeId:row.strands!.grade_id,strandName:row.strands!.name,subStrandName:row.name,outcomes:row.learning_outcomes.map(o=>o.description)}))});
    developmentGenerationDiagnostic("grounding_completed", {
      chunkCount: combined.textbookContext.chunks.length,
      visualCandidateCount: combined.textbookContext.visuals.length,
      sourceCount: combined.manifest.sources.length,
    });
  } catch(error) {
    developmentGenerationDiagnostic("grounding_failed", safeFetchFailure(error));
    const sourcePagesUnavailable = error instanceof Error && /assigned page \d+ has no authorized|assigned textbook pages must be/i.test(error.message);
    return {error:sourcePagesUnavailable ? "We couldn't use all the selected pages. Check the highlighted page range or choose another approved section. Your exam settings are kept." : error instanceof Error ? error.message : "We couldn't check the selected source. Your exam settings are kept; try again."};
  }
  try {
    const assignments = compileSectionSourceAssignments(blueprint, data.sectionSourceAssignments, combined.contract);
    if (assignments) {
      combined = { ...combined, manifest: { ...combined.manifest, sectionAssignments: assignments }, contract: { ...combined.contract, sectionAssignments: assignments } };
      assertSectionEvidenceSufficiency(blueprint, combined.contract);
    }
  } catch (error) {
    const sourcePagesUnavailable = error instanceof Error && /no approved, page-contained text|no approved text remains/i.test(error.message);
    return preGenerationFailure("section_sources", "section_source_invalid", sourcePagesUnavailable ? "We couldn't use all the selected pages. Check the highlighted page range or choose another approved section. Your exam settings are kept." : error instanceof Error ? error.message : "Review the approved source text for each paper section.");
  }
  const textbookName = combined.textbookName;
  const textbookContext = combined.textbookContext;
  const textbookGrounding: GroundingProvenance = {textbookId:scanMode?"teacher_scan":data.textbookId,documentIds:combined.manifest.sources.filter(s=>s.kind==='textbook').map(s=>s.documentId),chunkIds:scanMode?scanEvidence.map(c=>c.chunkId):textbookContext.chunks.map(c=>c.chunkId),pageReferences:scanMode?scanEvidence.map(c=>({documentId:c.documentId,pageStart:c.pageStart,pageEnd:c.pageEnd})):textbookContext.chunks.map(c=>({documentId:c.documentId,pageStart:c.pageStart,pageEnd:c.pageEnd})),embeddingModel:combined.manifest.sources[0].embeddingIdentity};
  blueprint.taughtScope = confirmedScope;
  for (const slot of blueprint.questionSlots) slot.constraints.push("Use only the confirmed taught scope; do not assess excluded content.");

  // Anti-repeat history is best-effort and must never block generation.
  const avoidQuestions: string[] = [];

  try {
    const { getTeacherExamReadRepository } = await import("@/lib/exam-read");
    const historyRepository = await getTeacherExamReadRepository();
    const history = await historyRepository.listRecentExamQuestionHistory(
      subject.id,
      grade.id,
      20
    );

    const selectedCurriculumIds = new Set(data.topicIds);
    const seen = new Set<string>();

    for (const historicalExam of history) {
      for (const section of historicalExam.content.sections ?? []) {
        for (const question of section.questions ?? []) {
          if (
            !Array.isArray(question.curriculumIds) ||
            !question.curriculumIds.some((id) => selectedCurriculumIds.has(id))
          ) {
            continue;
          }

          const text = question.text?.trim();
          if (!text) continue;

          const normalized = text.toLocaleLowerCase();
          if (seen.has(normalized)) continue;

          seen.add(normalized);
          avoidQuestions.push(text);

          if (avoidQuestions.length >= 120) break;
        }

        if (avoidQuestions.length >= 120) break;
      }

      if (avoidQuestions.length >= 120) break;
    }
  } catch {
    if (process.env.NODE_ENV === "development") {
      console.warn("[Exam Generation]", JSON.stringify({
        event: "anti_repeat_history_unavailable",
      }));
    }
  }

  let questionStyleGrounding:
    RuntimeStyleGrounding = {
      tier: "none",
      kind: "question_paper",
      evidenceIds: [],
      embeddingIdentity: null,
      evidence: [],
    };

  let markingStyleGrounding:
    RuntimeStyleGrounding = {
      tier: "none",
      kind: "marking_scheme",
      evidenceIds: [],
      embeddingIdentity: null,
      evidence: [],
    };

  try {
    [
      questionStyleGrounding,
      markingStyleGrounding,
    ] = await Promise.all([
      retrieveAssessmentStyle({
        level: grade.name,
        subject: subject.name,
        assessmentType:
          assessmentType.label,
        kind: "question_paper",
      }),

      retrieveAssessmentStyle({
        level: grade.name,
        subject: subject.name,
        assessmentType:
          assessmentType.label,
        kind: "marking_scheme",
      }),
    ]);
  } catch (error) {
    if (
      process.env.NODE_ENV ===
      "development"
    ) {
      console.warn(
        "[Exam Generation]",
        JSON.stringify({
          event:
            "assessment_style_retrieval_unavailable",
          message:
            error instanceof Error
              ? error.message
              : "unknown error",
        }),
      );
    }
  }

  let generated;
  try {
    developmentGenerationDiagnostic("ai_generation_started", {
      provider: process.env.AI_PROVIDER ?? "nvidia",
      visualCandidateCount: textbookContext.visuals.length,
      groundedChunkCount: textbookContext.chunks.length,
    });
    generated = await callAi({
      candidateOnly: true,
      ...(getDatabaseBackendName() === "postgres" ? { checkpoint: { teacherId: teacher.id, reservationId, requestId } } : {}),
      subjectName: subject.name,
      gradeName: grade.name,
      level: grade.level,
      examType: assessmentType.label,
      difficulty: data.difficulty as "easy" | "medium" | "hard",
      marks: data.marks!,
      duration: data.duration!,
      topics,
      textbookName,
      textbookContext,
      grounding: combined.contract,
      questionStyleEvidence: [scanInstructions, isCustomizedPractical ? `CUSTOMIZED_PRACTICAL_REQUIREMENT=${practicalSpecification || "Use only the reviewed scan evidence for the candidate-facing practical task."}\nGenerate practical tasks, observations/data and a matching practical marking scheme; do not convert this into an ordinary theory paper.` : "", prescribedWork ? `PRESCRIBED_WORK_IDENTITY=${JSON.stringify(prescribedTextProvenance(prescribedWork))}\nThis identifies the verified work only; use no facts, extracts, or claims unless supplied by the authorised grounding evidence.` : "", assessmentStyleEvidencePrompt(questionStyleGrounding)].filter(Boolean).join("\n"),
      blueprint,
      avoidQuestions,

      markingStyleEvidence:
        assessmentStyleEvidencePrompt(
          markingStyleGrounding,
        ),
    });
  } catch (error) {
    developmentGenerationDiagnostic("ai_generation_failed", safeFetchFailure(error));
    const saved = getDatabaseBackendName() === "postgres" ? await readOwnedGenerationProgress(teacher.id, requestId).catch(() => null) : null;
    if (saved?.accepted_slots && !(error instanceof GenerationPlanChangedError))
      return { error: `${publicGenerationFailure(error)} ${saved.accepted_slots} validated question${saved.accepted_slots === 1 ? "" : "s"} remain saved; retry resumes the unfinished batches.`, preserveRequest: true };
    return { error: publicGenerationFailure(error) };
  }

  let examId: string;
  try {
    if (!scanMode) await restoreCombinedGrounding(combined.manifest, {gradeId:grade.id,subjectId:subject.id,targets:data.topicIds});
    examId = await persistGeneratedExam({
    teacherId: teacher.id,
    reservationId,
    requestId,
    exam: {
      subjectId: subject.id,
      gradeId: grade.id,
      examType: assessmentType.label,
      marks: data.marks!,
      duration: data.duration!,
      difficulty: data.difficulty as "easy" | "medium" | "hard",
      term: data.term!,
      year: data.year!,
      content: {
        instructions: generated.instructions,
        sections: generated.sections,
        meta: {
          ...(data.paperTitle?.trim() ? { paperTitle: data.paperTitle.trim() } : {}),
          educationSystem,
          level: grade.level,
          subjectName: subject.name,
          gradeName: grade.name,
          textbookName: textbookName ?? null,
          textbookGrounding,
          prescribedWork: prescribedWork ? prescribedTextProvenance(prescribedWork) : null,
          prescribedApplicability: prescribedApplicability ? { mappingId: prescribedApplicability.id, mappingVersion: prescribedApplicability.mappingVersion, componentCode: prescribedApplicability.componentCode, effectiveFromYear: prescribedApplicability.effectiveFromYear, effectiveToYear: prescribedApplicability.effectiveToYear, verificationStatus: prescribedApplicability.verificationStatus, sourceReference: prescribedApplicability.sourceReference, assessmentYear: data.year } : null,
          client1Grounding: combined.manifest,
          sectionSourceAssignments: combined.manifest.sectionAssignments ?? null,
          questionProvenance: buildQuestionProvenance({ blueprint, manifest: combined.manifest, textbookId: data.textbookId, textbookTitle: textbookName ?? null, grade: grade.name, subject: subject.name, examType: assessmentType.label, difficulty: data.difficulty as "easy" | "medium" | "hard", durationMinutes: data.duration!, questions: generated.sections.flatMap(section => section.questions) }),

          styleGrounding: {
            version: 1,

            question: {
              tier:
                questionStyleGrounding.tier,

              evidenceIds:
                questionStyleGrounding
                  .evidenceIds,

              embeddingIdentity:
                questionStyleGrounding
                  .embeddingIdentity,
            },

            marking: {
              tier:
                markingStyleGrounding.tier,

              evidenceIds:
                markingStyleGrounding
                  .evidenceIds,

              embeddingIdentity:
                markingStyleGrounding
                  .embeddingIdentity,
            },
          },

          topicIds: data.topicIds,
          assessmentType: {
            id: assessmentType.id,
            label: assessmentType.label,
            category: "school_application",
          },
          examStructure: {
            id: data.examStructure,
            label: examStructureLabel(data.examStructure, assessmentType.id),
          },
          assessmentGenerationMode: generationMode,
          paperComponent: component
            ? isTeacherDefinedCbcComponent(component)
              ? {
                id: component.id,
                source: "teacher_defined",
                category: component.category,
                label: component.label,
                deliveryMode: component.deliveryMode,
                gradeBand: component.gradeBand,
                subjectName: component.subjectName,
                supportedAssessmentTypes: component.supportedAssessmentTypes,
                configuredDurationMinutes: data.duration,
                verificationScope: "TEACHER_DEFINED_CATEGORY",
                availabilityNote: component.availabilityNote,
              }
              : {
                id: component.id,
                paperNumber: component.paperNumber,
                paperCode: component.paperCode,
                label: component.label,
                officialLabel: component.officialLabel,
                componentType: component.componentType,
                verifiedDurationMinutes: component.durationMinutes,
                configuredDurationMinutes: data.duration,
                officialMarks: component.officialMarks,
                verificationStatus: component.verificationStatus,
                verificationScope:
                  assessmentProfile.ruleStatus === "OFFICIAL_VERIFIED"
                    ? "OFFICIAL_PROFILE"
                    : "COMPONENT_IDENTITY_AND_DURATION",
                source: component.source,
              }
            : null,
          componentRule: componentRule
            ? {
                id: componentRule.id,
                subjectCode: componentRule.subjectCode,
                officialSubjectName: componentRule.officialSubjectName,
                verificationStatus: componentRule.verificationStatus,
                verificationScope:
                  assessmentProfile.ruleStatus === "OFFICIAL_VERIFIED"
                    ? "OFFICIAL_PROFILE"
                    : componentRule.verificationStatus === "VERIFIED"
                      ? "COMPONENT_IDENTITY_AND_DURATION"
                      : "SOURCE_REQUIRED",
                source: componentRule.source,
              }
            : null,
          curriculumSelection,
          curriculumPolicy: "new_exam_active_roots_only",
          blueprint,
          assessmentProfile,
          teacherReviewRequired: true,
          ...(generated.markingStatus ? { markingStatus: generated.markingStatus, markingFailureReason: generated.markingFailureReason ?? "marking_generation_failed", markingInitialAllowance: true, questionIssues: generated.questionIssues ?? [], retainedMarkingEntries: generated.retainedMarkingEntries ?? [] } : {}),
          schoolBranding,
        },
      },
    },
    markingContent: generated.markingStatus ? null : { entries: generated.marking_scheme },
    });
  } catch (error) {
    developmentGenerationDiagnostic("exam_persistence_failed", safeFetchFailure(error));
    return { error: "We could not confirm the saved candidate paper. Retry this request to recover it safely.", preserveRequest: true };
  }
  reservationClosed = true;

  redirect(`/teacher/exams/${examId}`);
  } finally {
    if (!reservationClosed) await failAiReservation(teacher.id, reservationId);
  }
}
