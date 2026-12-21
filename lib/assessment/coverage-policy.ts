/** Versioned source-grade boundary. A school assessment never widens itself. */
export type CurriculumCoveragePolicy = {
  id: string;
  version: string;
  status: "VERIFIED" | "SCHOOL" | "RESEARCH";
  effectiveYear: number | null;
  allowedSourceGradeNames: readonly string[];
  emphasisGradeNames: readonly string[];
  sourceUrl: string | null;
  sourceDate: string | null;
  note: string;
};

const KNEC_USER_GUIDE = "https://www.knec.ac.ke/wp-content/uploads/2026/02/KPSEA-KJSEA-USER-GUIDE-1.pdf";
const KCSE_REGULATIONS = "https://www.knec.ac.ke/wp-content/uploads/2026/01/KCSE_Regulations_2024.pdf";

export function resolveCurriculumCoveragePolicy(input: {
  gradeName: string;
  assessmentType: string;
  componentCode: string | null;
  year: number;
}): CurriculumCoveragePolicy {
  if (input.gradeName === "Grade 9" && input.assessmentType === "kjsea_practice" && input.componentCode && input.year >= 2025) {
    return { id: "knec-kjsea-g7-g9", version: "2025.1", status: "VERIFIED", effectiveYear: 2025,
      allowedSourceGradeNames: ["Grade 7", "Grade 8", "Grade 9"], emphasisGradeNames: [], sourceUrl: KNEC_USER_GUIDE,
      sourceDate: "2025", note: "KNEC user guide section 11.5 covers work from Grades 7, 8 and 9; teacher selection remains narrower." };
  }
  if (input.gradeName === "Grade 6" && input.assessmentType === "kpsea_practice" && input.year >= 2025) {
    return { id: "knec-kpsea-g4-g6", version: "2025.1", status: "VERIFIED", effectiveYear: 2025,
      allowedSourceGradeNames: ["Grade 4", "Grade 5", "Grade 6"], emphasisGradeNames: [], sourceUrl: KNEC_USER_GUIDE,
      sourceDate: "2025", note: "KNEC user guide section 11.4 covers work from Grades 4, 5 and 6; paper formats remain separately unverified." };
  }
  if (input.gradeName === "Form 4" && input.assessmentType === "mock" && ["121/1", "121/2"].includes(input.componentCode ?? "")) {
    const paperOne = input.componentCode === "121/1";
    return { id: `knec-kcse-${input.componentCode}-scope`, version: "2024-research", status: "RESEARCH", effectiveYear: null,
      allowedSourceGradeNames: paperOne ? ["Form 1", "Form 2"] : ["Form 1", "Form 2", "Form 3", "Form 4"],
      emphasisGradeNames: paperOne ? ["Form 1", "Form 2"] : ["Form 3", "Form 4"], sourceUrl: KCSE_REGULATIONS,
      sourceDate: "2024", note: "Research record only: current 2026 applicability and paper scope must be reconciled before activation." };
  }
  return { id: "teacher-selected-current-grade", version: "1", status: "SCHOOL", effectiveYear: null,
    allowedSourceGradeNames: [input.gradeName], emphasisGradeNames: [], sourceUrl: null, sourceDate: null,
    note: "School paper uses explicitly selected taught content from the current Grade/Form." };
}

/** Every selected source grade needs an explicitly selected source for that grade. */
export function validateGroundingGradeCoverage(input: {
  selectedSourceGradeIds: readonly string[];
  groundedSourceGradeIds: readonly string[];
}): string | null {
  const grounded = new Set(input.groundedSourceGradeIds);
  if (input.selectedSourceGradeIds.some(id => !grounded.has(id))) {
    return "The selected curriculum includes earlier Grades/Forms that the chosen textbook does not cover. Select current-grade topics or provide a supported source for each selected grade.";
  }
  return null;
}

export type SourceTextbookSelection = { gradeId: string; textbookId: string };

/** Client selections may narrow the server's policy; they cannot add grades or duplicate a source. */
export function validateSourceTextbookSelections(input: {
  targetGradeId: string;
  targetTextbookId: string;
  selectedSourceGradeIds: readonly string[];
  allowedSourceGradeIds: readonly string[];
  additionalTextbooks: readonly SourceTextbookSelection[];
}): { sources: SourceTextbookSelection[]; error: string | null } {
  const selected = new Set(input.selectedSourceGradeIds);
  const allowed = new Set(input.allowedSourceGradeIds);
  const sources: SourceTextbookSelection[] = [{ gradeId: input.targetGradeId, textbookId: input.targetTextbookId }];
  if (!input.targetTextbookId || !selected.size || ![...selected].every(id => allowed.has(id))) {
    return { sources: [], error: "Selected curriculum is outside the assessment coverage policy." };
  }
  for (const source of input.additionalTextbooks) {
    if (!source.gradeId || !source.textbookId || source.gradeId === input.targetGradeId || !selected.has(source.gradeId) || !allowed.has(source.gradeId) || sources.some(item => item.gradeId === source.gradeId)) {
      return { sources: [], error: "The selected source textbooks do not match the chosen curriculum grades." };
    }
    sources.push(source);
  }
  const error = validateGroundingGradeCoverage({ selectedSourceGradeIds: [...selected], groundedSourceGradeIds: sources.map(source => source.gradeId) });
  return error ? { sources: [], error } : { sources, error: null };
}
