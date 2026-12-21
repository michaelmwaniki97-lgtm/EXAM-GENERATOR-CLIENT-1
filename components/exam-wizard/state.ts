import type { ExamStructure } from "@/lib/assessment/rules";
import type { WizardData } from "./types";

type TransitionOptions = {
  allowedAssessmentTypeIds?: readonly string[];
  allowedExamStructureIds?: readonly ExamStructure[];
};

function defaultExamStructure(
  allowedExamStructureIds?: readonly ExamStructure[]
): ExamStructure {
  return allowedExamStructureIds?.length === 1 &&
    allowedExamStructureIds[0] === "kcse_style"
    ? "kcse_style"
    : "standard";
}

const SUBJECT_RESET: Partial<WizardData> = {
  subjectId: "",
  subjectName: "",
  textbookId: "",
  textbookName: "",
  additionalTextbooks: [],
  selectedSourceGradeIds: [],
  topicIds: [],
  examType: "",
  examStructure: "standard",
  componentId: "",
  schoolMcqMode: "written",
  schoolMcqCount: undefined,
  prescribedTextId: undefined,
};

export function transitionWizardData(
  previous: WizardData,
  patch: Partial<WizardData>,
  options: TransitionOptions = {}
): WizardData {
  let next = { ...previous, ...patch };
  if (["educationSystem", "level", "gradeId", "subjectId", "sourceMode", "scanSessionId", "scanEvidenceRevision", "textbookId", "additionalTextbooks", "topicIds", "examType", "examStructure", "componentId", "year", "assessmentGenerationMode", "marks", "duration", "schoolMcqMode", "schoolMcqCount"].some(key => key in patch && JSON.stringify(patch[key as keyof WizardData]) !== JSON.stringify(previous[key as keyof WizardData]))) {
    next.sectionSourceAssignments = undefined;
  }
  if (["educationSystem", "level", "gradeId", "subjectId"].some(key => key in patch && patch[key as keyof WizardData] !== previous[key as keyof WizardData])) {
    next = { ...next, scanSessionId: undefined, scanEvidenceRevision: undefined, scanPackageTitle: undefined, scanAssessmentInstructions: undefined, scanEvidenceSummary: undefined, scanEvidenceOptions: undefined, scanVisualOptions: undefined };
  }
  if (["scanSessionId", "scanEvidenceRevision"].some(key => key in patch && patch[key as keyof WizardData] !== previous[key as keyof WizardData])) {
    next = { ...next, scanEvidenceOptions: patch.scanEvidenceOptions, scanVisualOptions: patch.scanVisualOptions };
  }

  if (
    "educationSystem" in patch &&
    patch.educationSystem !== previous.educationSystem
  ) {
    next = {
      ...next,
      level: "",
      gradeId: "",
      gradeName: "",
      ...SUBJECT_RESET,
    };
  } else if ("level" in patch && patch.level !== previous.level) {
    next = {
      ...next,
      gradeId: "",
      gradeName: "",
      ...SUBJECT_RESET,
    };
  } else if ("gradeId" in patch && patch.gradeId !== previous.gradeId) {
    next = { ...next, ...SUBJECT_RESET };
  }

  if ("subjectId" in patch && patch.subjectId !== previous.subjectId) {
    const assessmentStillAllowed = Boolean(
      previous.examType &&
        options.allowedAssessmentTypeIds?.includes(previous.examType)
    );
    const structureStillAllowed = Boolean(
      assessmentStillAllowed &&
        options.allowedExamStructureIds?.includes(previous.examStructure)
    );
    next = {
      ...next,
      textbookId: "",
      textbookName: "",
      additionalTextbooks: [],
      selectedSourceGradeIds: [],
      topicIds: [],
      examType: assessmentStillAllowed ? previous.examType : "",
      examStructure: structureStillAllowed
        ? previous.examStructure
        : defaultExamStructure(options.allowedExamStructureIds),
      componentId: "",
      schoolMcqMode: "written",
      schoolMcqCount: undefined,
      prescribedTextId: undefined,
    };
  }

  if ("sourceMode" in patch && patch.sourceMode !== previous.sourceMode) {
    if (patch.sourceMode === "teacher_scan") {
      next = { ...next, textbookId: "", textbookName: "", topicIds: [], bookTopicIds: [], additionalTextbooks: [], selectedSourceGradeIds: [], taughtTopicIds: [], scopeConfirmed: false };
    } else {
      next = { ...next, scanSessionId: undefined, scanEvidenceRevision: undefined, scanPackageTitle: undefined, scanAssessmentInstructions: undefined, scanEvidenceSummary: undefined, scanEvidenceOptions: undefined, scanVisualOptions: undefined };
    }
  }

  if ("examType" in patch && patch.examType !== previous.examType) {
    const requestedStructure = patch.examStructure;
    next.examStructure =
      requestedStructure &&
      options.allowedExamStructureIds?.includes(requestedStructure)
        ? requestedStructure
        : defaultExamStructure(options.allowedExamStructureIds);
    next.componentId = patch.componentId ?? "";
    next.schoolMcqMode = "written";
    next.schoolMcqCount = undefined;
    next.prescribedTextId = undefined;
    next.additionalTextbooks = [];
    next.selectedSourceGradeIds = [];
  }

  if (
    "examStructure" in patch &&
    patch.examStructure !== previous.examStructure
  ) {
    next.examStructure =
      options.allowedExamStructureIds?.includes(patch.examStructure!)
        ? patch.examStructure!
        : defaultExamStructure(options.allowedExamStructureIds);
    next.componentId = patch.componentId ?? "";
    next.schoolMcqMode = "written";
    next.schoolMcqCount = undefined;
    next.prescribedTextId = undefined;
    next.additionalTextbooks = [];
    next.selectedSourceGradeIds = [];
  }

  if (
    "assessmentGenerationMode" in patch &&
    patch.assessmentGenerationMode !== previous.assessmentGenerationMode &&
    previous.componentId.startsWith("teacher-cbc-")
  ) {
    next.componentId = "";
    next.prescribedTextId = undefined;
  }

  if (("year" in patch && patch.year !== previous.year) || ("componentId" in patch && patch.componentId !== previous.componentId)) { next.prescribedTextId = undefined; next.additionalTextbooks = []; next.selectedSourceGradeIds = []; }

  if (["educationSystem","level","gradeId","subjectId","textbookId","topicIds"].some(key => key in patch)) {
    next = {...next, noteIds:[], noteTitles:[], taughtTopicIds:[...next.topicIds], scopeDescription:"", scopeExclusions:"", scopeConfirmed:false};
  }
  return next;
}

export function canProceedWizardStep(step: number, data: WizardData): boolean {
  switch (step) {
    case 1:
      return Boolean(data.educationSystem && data.level && data.gradeId);
    case 2:
      return Boolean(data.subjectId && (data.sourceMode === "teacher_scan" || data.textbookId));
    case 3:
      return data.sourceMode === "teacher_scan" || (data.topicIds.length > 0 && (data.selectedSourceGradeIds ?? []).filter(id => id !== data.gradeId).every(id => (data.additionalTextbooks ?? []).some(source => source.gradeId === id && source.textbookId)));
    case 4: {
      if (data.sourceMode === "teacher_scan") {
        return Boolean(data.scanSessionId && Number.isInteger(data.scanEvidenceRevision));
      }
      const taughtTopicIds = data.scopeConfirmed
        ? (data.taughtTopicIds ?? [])
        : data.topicIds;

      return (
        Boolean(taughtTopicIds.length) &&
        taughtTopicIds.every((id) =>
          data.topicIds.includes(id)
        )
      );
    }
    case 5:
      return Boolean(data.examType && data.term);
    case 6:
      return Boolean(
        data.difficulty &&
          Number.isInteger(data.marks) &&
          data.marks! > 0 &&
          Number.isInteger(data.duration) &&
          data.duration! > 0
      );
    default:
      return true;
  }
}
