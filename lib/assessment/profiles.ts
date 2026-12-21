import type { CanonicalAssessmentComponent, EducationSystem, ExamStructure, SchoolAssessmentTypeId } from "./rules.ts";
import { isTeacherDefinedCbcComponent, kpseaPracticeDuration } from "./rules.ts";
import type { QuestionFamily } from "../blueprint/types.ts";

export type AssessmentRuleStatus = "OFFICIAL_VERIFIED" | "SCHOOL_HEURISTIC" | "UNKNOWN";
export type MarkingModelHint = "point_based" | "numerical_method" | "essay_rubric" | "composition_rubric" | "practical_rubric" | "performance_rubric" | "mixed";
export type StimulusCapability = "none" | "passage" | "table" | "dataset" | "diagram" | "graph" | "map" | "extract";

export type AssessmentProfileSection = {
  id: string;
  title: string;
  marks: number | null;
  questionCount: { exact?: number; min?: number; max?: number } | null;
  /** Exact per-question marks where the dated source actually supplies them. */
  itemMarks?: readonly number[];
  /** Optional source-backed part trees, in exact question order. */
  itemParts?: readonly (readonly import("./question-hierarchy.ts").QuestionPartContract[] | null)[];
  allowedQuestionFamilies: readonly QuestionFamily[];
  fixedFamilyCounts?: Partial<Record<QuestionFamily, number>>;
  compulsory: boolean | null;
  instructions: readonly string[];
  order: number;
  /** Generic component-tree metadata.  It is deliberately independent of paper labels. */
  selectionRule?: SelectionRule;
  response?: ResponseDefinition;
  resourceRequirement?: ResourceRequirement;
  markingRequirement?: MarkingRequirement;
};

export type ProfileEvidenceStatus = "VERIFIED_OFFICIAL" | "VERIFIED_PAPER_EVIDENCE" | "SUPPORTED_SECONDARY" | "UNVERIFIED";
export type ProfileProductionStatus = "DRAFT_BLOCKED" | "RESEARCH" | "READY" | "ACTIVE" | "RETIRED";
export type SelectionRule =
  | { kind: "ALL_COMPULSORY" }
  | { kind: "ANSWER_N_OF_M"; answerCount: number; candidateCount: number }
  | { kind: "ANSWER_ANY_N"; answerCount: number }
  | { kind: "ANSWER_SPECIFIC_PLUS_N_OF_M"; requiredNodeIds: readonly string[]; answerCount: number; candidateCount: number }
  | { kind: "ANSWER_ONE_FROM_EACH_GROUP"; groups: readonly SelectionRule[] }
  | { kind: "CONDITIONAL_CHOICE"; condition: string; whenTrue: SelectionRule; whenFalse: SelectionRule };
export type ScoreDefinition = { printedMarks: number | null; attainableMarks: number | null; weighting: number | null };
export type ResponseDefinition = { media: "question_paper" | "answer_booklet" | "answer_sheet" | "omr" | "graph_drawing" | "practical_observation" | "digital_output" | "project_artifact" | "oral_performance" | "teacher_observation" | "unknown" };
export type ResourceRequirement = { intent: "none" | "provided_stimulus" | "identification" | "interpretation" | "completion" | "construction" | "drawing_response" | "plotting" | "comparison" | "process_sequence" | "unknown"; required: boolean | null };
export type MarkingRequirement = { model: "mcq_key" | "accepted_answer" | "marking_points" | "method_final_units" | "analytic_rubric" | "checklist" | "tolerance_range" | "visual_criteria" | "practical_observation" | "project_performance" | "unknown"; required: boolean | null };
export type ProfileEvidence = { status: ProfileEvidenceStatus; sourceTitle: string; reference: string | null; note: string };
export type ProfileVariant = { id: string; baseProfileId: string; baseProfileVersion: string; evidence: ProfileEvidence; overrides: Readonly<Record<string, unknown>> };
export type AssessmentComponent = { id: string; source: "official_profile" | "teacher_defined"; category: string | null; officialCode: string | null; displayName: string; deliveryMode: "WRITTEN" | "PRACTICAL" | "PROJECT" | "ORAL" | "PERFORMANCE" | "COURSEWORK" | "OBSERVATION" | "DIGITAL" | "UNKNOWN"; competencyAssessed: readonly string[]; stimulusModalities: readonly string[]; responseMethods: readonly ResponseDefinition["media"][]; score: ScoreDefinition; selectionRule: SelectionRule; evidence: readonly ProfileEvidence[] };

export type AssessmentProfile = {
  profileId: string;
  /** Immutable registry revision, retained inside every generated blueprint. */
  profileVersion: string;
  productionStatus: ProfileProductionStatus;
  assessmentSystem: "KJSEA" | "SCHOOL_CUSTOM" | "KCSE_STYLE" | "UNKNOWN";
  effectiveFrom: string | null;
  curriculumSystem: EducationSystem;
  level: string;
  subject: string;
  assessmentType: SchoolAssessmentTypeId;
  componentId: string | null;
  ruleStatus: AssessmentRuleStatus;
  authority: {
    authorityName: string;
    sourceTitle: string;
    sourceDate: string | null;
    sourceUrl: string | null;
    reference: string | null;
    verificationNotes: string;
  };
  paper: {
    paperCode: string | null;
    paperName: string;
    totalMarks: number | null;
    durationMinutes: number | null;
    paperCount: number | null;
  };
  sections: readonly AssessmentProfileSection[];
  generalInstructions: readonly string[];
  markingModelHint: MarkingModelHint;
  stimulusCapabilities: readonly StimulusCapability[];
  coveragePolicy: "VERY_NARROW" | "NARROW_SELECTED" | "TAUGHT_TO_DATE" | "BROAD_SELECTED" | "TEACHER_CONFIGURED" | "OFFICIAL_COMPONENT";
  component: AssessmentComponent | null;
  evidence: readonly ProfileEvidence[];
  variants: readonly ProfileVariant[];
};

export type AssessmentProfileInput = {
  educationSystem: EducationSystem;
  level: string;
  gradeName: string;
  subjectName: string;
  assessmentType: SchoolAssessmentTypeId;
  examStructure: ExamStructure;
  component: CanonicalAssessmentComponent | null;
  requestedMarks: number;
  requestedDurationMinutes: number;
  schoolMcqMode?: "written" | "mcq" | "mixed";
  schoolMcqCount?: number;
};

const KJSEA_SOURCE = {
  authorityName: "Kenya National Examinations Council",
  sourceTitle: "KJSEA Regulations",
  sourceDate: "2026-02",
  sourceUrl: "https://www.knec.ac.ke/wp-content/uploads/2026/02/KJSEA-REGULATIONS.pdf",
  reference: "KJSEA subject and paper format schedules",
  verificationNotes: "Current official KNEC regulations verified for paper identity, marks, duration and stated section allocations.",
} as const;

const section = (id: string, title: string, marks: number | null, families: readonly QuestionFamily[], order: number, options: Partial<AssessmentProfileSection> = {}): AssessmentProfileSection => ({
  id, title, marks, questionCount: null, allowedQuestionFamilies: families, compulsory: true,
  instructions: ["Answer all questions in this section."], order, ...options,
});

type NationalDefinition = Omit<AssessmentProfile, "assessmentType" | "componentId" | "curriculumSystem" | "level" | "authority" | "ruleStatus" | "coveragePolicy" | "component" | "profileVersion" | "productionStatus" | "assessmentSystem" | "effectiveFrom" | "evidence" | "variants"> & Partial<Pick<AssessmentProfile, "profileVersion" | "productionStatus" | "assessmentSystem" | "effectiveFrom" | "evidence" | "variants">>;

function componentFrom(input: AssessmentProfileInput, score: ScoreDefinition, evidence: readonly ProfileEvidence[]): AssessmentComponent | null {
  if (!input.component) return null;
  if (isTeacherDefinedCbcComponent(input.component)) {
    return { id: input.component.id, source: "teacher_defined", category: input.component.category, officialCode: null, displayName: input.component.label,
      deliveryMode: input.component.deliveryMode, competencyAssessed: [], stimulusModalities: [],
      responseMethods: ["unknown"], score, selectionRule: { kind: "ALL_COMPULSORY" }, evidence };
  }
  return { id: input.component.id, source: "official_profile", category: null, officialCode: input.component.paperCode, displayName: input.component.officialName,
    deliveryMode: input.component.deliveryMode, competencyAssessed: [], stimulusModalities: [],
    responseMethods: ["unknown"], score, selectionRule: { kind: "ALL_COMPULSORY" }, evidence };
}

function profileEvidence(status: ProfileEvidenceStatus, sourceTitle: string, reference: string | null, note: string): ProfileEvidence {
  return { status, sourceTitle, reference, note };
}

const KJSEA: Readonly<Record<string, NationalDefinition>> = {
  "901/1": { profileId: "kjsea-901-1", profileVersion: "2026.2", productionStatus: "DRAFT_BLOCKED", subject: "English", paper: { paperCode: "901/1", paperName: "English Paper 1", totalMarks: 50, durationMinutes: 100, paperCount: 2 }, sections: [
    section("listening-speaking", "Listening and Speaking", 5, ["objective"], 1, { response: { media: "omr" }, markingRequirement: { model: "mcq_key", required: true } }),
    section("cloze", "Cloze Test", 10, ["objective"], 2, { response: { media: "omr" }, markingRequirement: { model: "mcq_key", required: true } }),
    section("reading", "Reading Comprehension", 20, ["objective"], 3, { response: { media: "omr" }, markingRequirement: { model: "mcq_key", required: true }, instructions: ["Reading comprehension covers four passages; the number of items per passage has not been verified."] }),
    section("grammar", "Grammar", 15, ["objective"], 4, { response: { media: "omr" }, markingRequirement: { model: "mcq_key", required: true } }),
  ], generalInstructions: ["Select one answer for each multiple-choice item.", "Use the designated answer sheet."], markingModelHint: "point_based", stimulusCapabilities: ["passage", "extract"] },
  "901/2": { profileId: "kjsea-901-2", subject: "English", paper: { paperCode: "901/2", paperName: "English Paper 2", totalMarks: 50, durationMinutes: 105, paperCount: 2 }, sections: [
    section("composition", "Composition", 15, ["creative_composition"], 1, { questionCount: { exact: 1 }, fixedFamilyCounts: { creative_composition: 1 } }),
    section("oral-literature", "Oral Literature", 10, ["literary_appreciation"], 2), section("novella-short-story", "Novella / Short Story", 10, ["literary_appreciation"], 3),
    section("play", "Play", 10, ["literary_appreciation"], 4), section("poetry", "Poetry", 5, ["literary_appreciation"], 5),
  ], generalInstructions: ["Answer all questions.", "Observe the marks shown for each question."], markingModelHint: "mixed", stimulusCapabilities: ["passage", "extract"] },
  "902/1": { profileId: "kjsea-902-1", profileVersion: "2026.2", productionStatus: "DRAFT_BLOCKED", subject: "Kiswahili", paper: { paperCode: "902/1", paperName: "Kiswahili Karatasi ya 1", totalMarks: 50, durationMinutes: 100, paperCount: 2 }, sections: [
    section("ufahamu", "Ufahamu", 20, ["objective"], 1, { response: { media: "omr" }, markingRequirement: { model: "mcq_key", required: true }, instructions: ["Ufahamu covers four passages; the number of items per passage has not been verified."] }),
    section("kusikiliza-kuzungumza", "Kusikiliza na Kuzungumza", 5, ["objective"], 2, { response: { media: "omr" }, markingRequirement: { model: "mcq_key", required: true } }),
    section("sarufi", "Sarufi", 25, ["objective"], 3, { response: { media: "omr" }, markingRequirement: { model: "mcq_key", required: true } }),
  ], generalInstructions: ["Chagua jibu moja kwa kila swali la kuchagua.", "Tumia karatasi maalumu ya majibu."], markingModelHint: "point_based", stimulusCapabilities: ["passage", "extract"] },
  "902/2": { profileId: "kjsea-902-2", subject: "Kiswahili", paper: { paperCode: "902/2", paperName: "Kiswahili Karatasi ya 2", totalMarks: 50, durationMinutes: 105, paperCount: 2 }, sections: [
    section("insha", "Insha", 15, ["insha"], 1, { questionCount: { exact: 1 }, fixedFamilyCounts: { insha: 1 } }), section("fasihi-simulizi", "Fasihi Simulizi", 10, ["fasihi"], 2),
    section("novela", "Novela", 10, ["fasihi"], 3), section("tamthilia", "Tamthilia", 10, ["fasihi"], 4), section("ushairi", "Ushairi", 5, ["fasihi"], 5),
  ], generalInstructions: ["Jibu maswali yote.", "Zingatia alama zilizoonyeshwa."], markingModelHint: "mixed", stimulusCapabilities: ["passage", "extract"] },
  "903": { profileId: "kjsea-903", profileVersion: "2026.1", productionStatus: "ACTIVE", assessmentSystem: "KJSEA", effectiveFrom: "2026-01-01", subject: "Mathematics", paper: { paperCode: "903", paperName: "Mathematics", totalMarks: 100, durationMinutes: 120, paperCount: 1 }, sections: [
    section("section-a", "Section A", 20, ["objective"], 1, { questionCount: { exact: 20 }, fixedFamilyCounts: { objective: 20 }, instructions: [], selectionRule: { kind: "ALL_COMPULSORY" }, response: { media: "unknown" }, resourceRequirement: { intent: "unknown", required: null }, markingRequirement: { model: "mcq_key", required: true } }),
    section("section-b", "Section B", 80, ["structured_calculation", "multi_step_problem_solving", "application_context_problem", "mathematical_reasoning"], 2, { selectionRule: { kind: "ALL_COMPULSORY" }, response: { media: "unknown" }, resourceRequirement: { intent: "unknown", required: null }, markingRequirement: { model: "method_final_units", required: null } }),
  ], generalInstructions: [], markingModelHint: "numerical_method", stimulusCapabilities: ["table", "dataset", "diagram", "graph"], evidence: [profileEvidence("VERIFIED_PAPER_EVIDENCE", KJSEA_SOURCE.sourceTitle, KJSEA_SOURCE.reference, "Only duration, attainable marks, Section A count/marks and Section B marks/families are activated in this proof fixture.")], variants: [] },
  "905/1": { profileId: "kjsea-905-1", subject: "Integrated Science", paper: { paperCode: "905/1", paperName: "Integrated Science Paper 1", totalMarks: 70, durationMinutes: 100, paperCount: 2 }, sections: [
    section("section-a", "Section A", 30, ["objective"], 1, { questionCount: { exact: 30 }, fixedFamilyCounts: { objective: 30 }, instructions: ["Answer all 30 multiple-choice questions."] }),
    section("section-b", "Section B", 40, ["structured_response", "explanation", "scientific_calculation", "scientific_application"], 2),
  ], generalInstructions: ["Answer all questions.", "For Section A, select one answer for each item."], markingModelHint: "mixed", stimulusCapabilities: ["table", "dataset", "diagram", "graph"] },
  "905/2": { profileId: "kjsea-905-2", subject: "Integrated Science", paper: { paperCode: "905/2", paperName: "Integrated Science Paper 2 — Written Practical Skills", totalMarks: 30, durationMinutes: 60, paperCount: 2 }, sections: [
    section("chemistry", "Chemistry Practical Skills", null, ["practical_observation", "practical_data_handling", "practical_interpretation"], 1, { questionCount: { exact: 1 } }),
    section("biology", "Biology Practical Skills", null, ["practical_observation", "practical_data_handling", "practical_interpretation"], 2, { questionCount: { exact: 1 } }),
    section("physics", "Physics Practical Skills", null, ["practical_measurement", "practical_calculation", "practical_interpretation"], 3, { questionCount: { exact: 1 } }),
  ], generalInstructions: ["Answer all three written practical-skills questions.", "Record observations, working and conclusions where required."], markingModelHint: "practical_rubric", stimulusCapabilities: ["table", "dataset", "diagram", "graph"] },
  "906/1": { profileId: "kjsea-906-1", profileVersion: "2026.1", productionStatus: "ACTIVE", subject: "Agriculture", paper: { paperCode: "906/1", paperName: "Agriculture Written Paper", totalMarks: 70, durationMinutes: 100, paperCount: 2 }, sections: [
    section("section-a", "Section A", 30, ["objective"], 1, { questionCount: { exact: 30 }, fixedFamilyCounts: { objective: 30 }, instructions: ["Answer all 30 multiple-choice questions."] }),
    section("section-b", "Section B", 40, ["structured_response", "interpretation_application", "extended_response"], 2),
  ], generalInstructions: ["Answer all questions.", "For Section A, select one answer for each item."], markingModelHint: "mixed", stimulusCapabilities: ["table", "dataset", "diagram", "graph", "extract"], evidence: [profileEvidence("VERIFIED_OFFICIAL", KJSEA_SOURCE.sourceTitle, "Table 1, Agriculture 906/1, p. 6", "Thirty MCQs/30 marks and 40 marks of structured and essay questions; no project or practical scoring contract is inferred.")] },
  "907": { profileId: "kjsea-907", subject: "Social Studies", paper: { paperCode: "907", paperName: "Social Studies", totalMarks: 100, durationMinutes: 90, paperCount: 1 }, sections: [section("section-a", "Section A", 20, ["objective"], 1, { questionCount: { exact: 20 }, fixedFamilyCounts: { objective: 20 } }), section("section-b", "Section B", 80, ["structured_response", "interpretation_application", "extended_response"], 2)], generalInstructions: ["Answer all questions.", "For Section A, select one answer for each item."], markingModelHint: "point_based", stimulusCapabilities: ["passage", "table", "map", "extract"] },
  "908": { profileId: "kjsea-908", subject: "Christian Religious Education", paper: { paperCode: "908", paperName: "Christian Religious Education", totalMarks: 100, durationMinutes: 90, paperCount: 1 }, sections: [section("section-a", "Section A", 20, ["objective"], 1, { questionCount: { exact: 20 }, fixedFamilyCounts: { objective: 20 } }), section("section-b", "Section B", 80, ["structured_explanation", "interpretation_application", "extended_response"], 2)], generalInstructions: ["Answer all questions.", "For Section A, select one answer for each item."], markingModelHint: "point_based", stimulusCapabilities: ["passage", "extract"] },
  "909": { profileId: "kjsea-909", profileVersion: "2026.1", productionStatus: "ACTIVE", subject: "Islamic Religious Education", paper: { paperCode: "909", paperName: "Islamic Religious Education", totalMarks: 100, durationMinutes: 90, paperCount: 1 }, sections: [
    section("section-a", "Section A", 20, ["objective"], 1, { questionCount: { exact: 20 }, fixedFamilyCounts: { objective: 20 } }),
    section("section-b", "Section B", 80, ["structured_explanation", "interpretation_application", "extended_response"], 2),
  ], generalInstructions: ["Answer all questions.", "For Section A, select one answer for each item."], markingModelHint: "point_based", stimulusCapabilities: ["passage", "extract"], evidence: [profileEvidence("VERIFIED_OFFICIAL", KJSEA_SOURCE.sourceTitle, "Table 1, Islamic Religious Education 909, p. 7", "Twenty MCQs/20 marks and 80 marks of structured questions.")] },
  "910": { profileId: "kjsea-910", profileVersion: "2026.1", productionStatus: "ACTIVE", subject: "Hindu Religious Education", paper: { paperCode: "910", paperName: "Hindu Religious Education", totalMarks: 100, durationMinutes: 90, paperCount: 1 }, sections: [
    section("section-a", "Section A", 20, ["objective"], 1, { questionCount: { exact: 20 }, fixedFamilyCounts: { objective: 20 } }),
    section("section-b", "Section B", 80, ["structured_explanation", "interpretation_application", "extended_response"], 2),
  ], generalInstructions: ["Answer all questions.", "For Section A, select one answer for each item."], markingModelHint: "point_based", stimulusCapabilities: ["passage", "extract"], evidence: [profileEvidence("VERIFIED_OFFICIAL", KJSEA_SOURCE.sourceTitle, "Table 1, Hindu Religious Education 910, p. 7", "Twenty MCQs/20 marks and 80 marks of structured questions.")] },
  "911/2": { profileId: "kjsea-911-2", profileVersion: "2026.1", productionStatus: "ACTIVE", subject: "Creative Arts", paper: { paperCode: "911/2", paperName: "Creative Arts & Sports Written Paper", totalMarks: 100, durationMinutes: 100, paperCount: 2 }, sections: [
    section("section-a", "Section A", 40, ["objective"], 1, { questionCount: { exact: 40 }, fixedFamilyCounts: { objective: 40 } }),
    section("section-b", "Section B", 60, ["structured_response", "interpretation_application"], 2),
  ], generalInstructions: ["Answer all questions.", "For Section A, select one answer for each item."], markingModelHint: "mixed", stimulusCapabilities: ["passage", "table", "diagram", "extract"], evidence: [profileEvidence("VERIFIED_OFFICIAL", KJSEA_SOURCE.sourceTitle, "Table 1, Creative Arts & Sports 911/2, p. 7", "Forty MCQs/40 marks and 60 marks of structured questions. The local Creative Arts alias is limited to KICD's Grade 7–9 Creative Arts and Sports source designs; project 911/1 remains gated.")] },
  "912/1": { profileId: "kjsea-912-1", profileVersion: "2026.1", productionStatus: "ACTIVE", subject: "Pre-Technical Studies", paper: { paperCode: "912/1", paperName: "Pre-Technical Studies Written Paper", totalMarks: 80, durationMinutes: 100, paperCount: 2 }, sections: [
    section("section-a", "Section A", 30, ["objective"], 1, { questionCount: { exact: 30 }, fixedFamilyCounts: { objective: 30 } }),
    section("section-b", "Section B", 50, ["structured_response", "interpretation_application", "extended_response"], 2),
  ], generalInstructions: ["Answer all questions.", "For Section A, select one answer for each item."], markingModelHint: "mixed", stimulusCapabilities: ["table", "dataset", "diagram", "graph", "extract"], evidence: [profileEvidence("VERIFIED_OFFICIAL", KJSEA_SOURCE.sourceTitle, "Table 1, Pre-technical Studies 912/1, p. 7", "Thirty MCQs/30 marks and 50 marks of structured and essay questions; the 912/2 project remains outside written-paper generation.")] },
};

const COVERAGE: Record<SchoolAssessmentTypeId, AssessmentProfile["coveragePolicy"]> = { quiz: "VERY_NARROW", cat: "NARROW_SELECTED", midterm: "TAUGHT_TO_DATE", end_term: "BROAD_SELECTED", revision_test: "BROAD_SELECTED", diagnostic_assessment: "NARROW_SELECTED", assignment: "TEACHER_CONFIGURED", kjsea_practice: "OFFICIAL_COMPONENT", kpsea_practice: "OFFICIAL_COMPONENT", mock: "TEACHER_CONFIGURED", custom: "TEACHER_CONFIGURED" };

export function resolveAssessmentProfile(input: AssessmentProfileInput): AssessmentProfile {
  if (input.schoolMcqMode === "mixed") {
    const count = input.schoolMcqCount;
    if (input.examStructure !== "standard" || input.assessmentType === "kjsea_practice" || input.assessmentType === "kpsea_practice" || (input.component && (!isTeacherDefinedCbcComponent(input.component) || !["WRITTEN", "SBA_WRITTEN"].includes(input.component.category))) || !Number.isInteger(input.requestedMarks) || !Number.isInteger(count) || count! < 1 || count! >= input.requestedMarks || count! > 100) {
      throw new Error("School mixed mode requires a standard school written assessment, 1–100 one-mark MCQs, and positive remaining written marks; it cannot override a national component.");
    }
    const evidence = [profileEvidence("UNVERIFIED", "School / teacher", null, "Teacher-selected mixed paper; MCQ count, four options and answer sheet are school conventions, not national-paper rules.")];
    return {
      profileId: `school-mcq-mixed-${input.assessmentType}-${input.subjectName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`, profileVersion: "1", productionStatus: "ACTIVE", assessmentSystem: "SCHOOL_CUSTOM", effectiveFrom: null,
      curriculumSystem: input.educationSystem, level: input.level, subject: input.subjectName, assessmentType: input.assessmentType, componentId: input.component?.id ?? null, ruleStatus: "SCHOOL_HEURISTIC",
      authority: { authorityName: "School / teacher", sourceTitle: "Teacher-selected mixed paper configuration", sourceDate: null, sourceUrl: null, reference: null, verificationNotes: "Section split and answer sheet are teacher choices; no KNEC paper format is claimed." },
      paper: { paperCode: null, paperName: "School mixed assessment", totalMarks: input.requestedMarks, durationMinutes: input.requestedDurationMinutes, paperCount: null },
      sections: [
        section("school-mcq", "Section A: Multiple-choice questions", count!, ["objective"], 1, { questionCount: { exact: count! }, fixedFamilyCounts: { objective: count! }, response: { media: "answer_sheet" }, markingRequirement: { model: "mcq_key", required: true }, instructions: ["Select one answer for each item on the separate school answer sheet."] }),
        section("school-written", "Section B: Written questions", input.requestedMarks - count!, ["short_response", "structured_response", "structured_calculation", "interpretation_application", "extended_response"], 2, { response: { media: "question_paper" }, instructions: ["Answer all questions in this section. Show working where required."] }),
      ],
      generalInstructions: ["Answer all questions in both sections.", "Use the separate school answer sheet for Section A. Write Section B answers on the question paper."], markingModelHint: "mixed", stimulusCapabilities: ["passage", "table", "dataset", "diagram", "graph", "extract"], coveragePolicy: COVERAGE[input.assessmentType],
      component: componentFrom(input, { printedMarks: input.requestedMarks, attainableMarks: input.requestedMarks, weighting: null }, evidence), evidence, variants: [],
    };
  }
  if (input.schoolMcqMode === "mcq") {
    if (input.examStructure !== "standard" || input.assessmentType === "kjsea_practice" || input.assessmentType === "kpsea_practice" || (input.component && (!isTeacherDefinedCbcComponent(input.component) || !["WRITTEN", "SBA_WRITTEN"].includes(input.component.category))) || !Number.isInteger(input.requestedMarks) || input.requestedMarks < 1 || input.requestedMarks > 100) {
      throw new Error("School MCQ mode requires a standard school written assessment of 1–100 one-mark items; it cannot override a national component.");
    }
    const evidence = [profileEvidence("UNVERIFIED", "School / teacher", null, "Teacher-selected MCQ practice format, one mark and four school-convention options per item; not a national-paper rule.")];
    return {
      profileId: `school-mcq-${input.assessmentType}-${input.subjectName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`, profileVersion: "1", productionStatus: "ACTIVE", assessmentSystem: "SCHOOL_CUSTOM", effectiveFrom: null,
      curriculumSystem: input.educationSystem, level: input.level, subject: input.subjectName, assessmentType: input.assessmentType, componentId: input.component?.id ?? null, ruleStatus: "SCHOOL_HEURISTIC",
      authority: { authorityName: "School / teacher", sourceTitle: "Teacher-selected MCQ practice configuration", sourceDate: null, sourceUrl: null, reference: null, verificationNotes: "Item count, one-mark allocation, four options and answer sheet are school choices; no KNEC section or option-count claim." },
      paper: { paperCode: null, paperName: "School MCQ assessment", totalMarks: input.requestedMarks, durationMinutes: input.requestedDurationMinutes, paperCount: null },
      sections: [section("school-mcq", "School multiple-choice questions", input.requestedMarks, ["objective"], 1, { questionCount: { exact: input.requestedMarks }, fixedFamilyCounts: { objective: input.requestedMarks }, response: { media: "answer_sheet" }, markingRequirement: { model: "mcq_key", required: true }, instructions: ["Answer every question on the separate school answer sheet."] })],
      generalInstructions: ["Select one answer for each item.", "Use the separate school answer sheet. This is not a KNEC personalized mark sheet."], markingModelHint: "point_based", stimulusCapabilities: ["passage", "table", "dataset", "diagram", "graph", "extract"], coveragePolicy: COVERAGE[input.assessmentType],
      component: componentFrom(input, { printedMarks: input.requestedMarks, attainableMarks: input.requestedMarks, weighting: null }, evidence), evidence, variants: [],
    };
  }
  if (input.assessmentType === "kpsea_practice") {
    const duration = kpseaPracticeDuration(input.subjectName);
    if (input.educationSystem !== "CBC" || input.level !== "Upper Primary" || input.gradeName !== "Grade 6" || input.examStructure !== "standard" || input.component || !duration || input.requestedDurationMinutes !== duration || !Number.isInteger(input.requestedMarks) || input.requestedMarks < 1 || input.requestedMarks > 100) {
      throw new Error("KPSEA school practice requires a supported Grade 6 subject, the verified duration, and teacher-configured marks up to 100.");
    }
    return {
      profileId: `school-kpsea-practice-${input.subjectName.toLowerCase()}`, profileVersion: "2026.1", productionStatus: "ACTIVE",
      assessmentSystem: "SCHOOL_CUSTOM", effectiveFrom: "2026-01-01", curriculumSystem: "CBC", level: input.level,
      subject: input.subjectName, assessmentType: input.assessmentType, componentId: null, ruleStatus: "SCHOOL_HEURISTIC",
      authority: { authorityName: "Kenya National Examinations Council", sourceTitle: "2025 KPSEA/KJSEA User Guide and 2026 KPSEA Timetable", sourceDate: "2026-02", sourceUrl: "https://www.knec.ac.ke/wp-content/uploads/2026/02/2026-KPSEA-TIMETABLE.pdf", reference: "KPSEA age-based MCQ/OMR and 2026 subject durations", verificationNotes: "Only coverage, MCQ response method, subject and duration are source-backed. The teacher chooses the number of one-mark practice items; four options and the printable practice answer sheet are school conventions." },
      paper: { paperCode: null, paperName: "School-generated KPSEA MCQ practice", totalMarks: input.requestedMarks, durationMinutes: duration, paperCount: null },
      sections: [section("practice-mcq", "Multiple-choice practice", input.requestedMarks, ["objective"], 1, { questionCount: { exact: input.requestedMarks }, fixedFamilyCounts: { objective: input.requestedMarks }, response: { media: "omr" }, markingRequirement: { model: "mcq_key", required: true }, instructions: ["Answer every question on the separate school practice answer sheet."] })],
      generalInstructions: ["Select one answer for each item.", "Use the separate school practice answer sheet. This is not a KNEC mark sheet."],
      markingModelHint: "point_based", stimulusCapabilities: ["passage", "table", "diagram", "graph", "extract"], coveragePolicy: "OFFICIAL_COMPONENT", component: null,
      evidence: [profileEvidence("VERIFIED_OFFICIAL", "KNEC 2025 user guide and 2026 timetable", "https://www.knec.ac.ke/wp-content/uploads/2026/02/KPSEA-KJSEA-USER-GUIDE-1.pdf", "Verified MCQ/OMR, Grades 4–6 and subject duration only; all item and option counts are school-configured practice conventions.")], variants: [],
    };
  }
  if (input.component && isTeacherDefinedCbcComponent(input.component)) {
    if (input.examStructure !== "standard" || !["WRITTEN", "SBA_WRITTEN"].includes(input.component.category)) {
      throw new Error("Only teacher-defined CBC written and SBA written assessments are supported for blueprint compilation.");
    }
    const evidence = [profileEvidence("UNVERIFIED", "Teacher-defined CBC component catalogue", null, "Teacher-configured CBC written or SBA written assessment category; not an official national component.")];
    return { profileId: `teacher-cbc-${input.component.id}`, profileVersion: "1", productionStatus: "ACTIVE", assessmentSystem: "SCHOOL_CUSTOM", effectiveFrom: null, curriculumSystem: input.educationSystem, level: input.level, subject: input.subjectName, assessmentType: input.assessmentType, componentId: input.component.id, ruleStatus: "SCHOOL_HEURISTIC", authority: { authorityName: "School / teacher", sourceTitle: "Teacher-defined CBC component catalogue", sourceDate: null, sourceUrl: null, reference: null, verificationNotes: "Teacher-customized CBC written assessment; no national-paper claim." }, paper: { paperCode: null, paperName: input.component.label, totalMarks: input.requestedMarks, durationMinutes: input.requestedDurationMinutes, paperCount: null }, sections: [], generalInstructions: ["Answer all questions unless a section states otherwise.", "Observe the marks shown for each question."], markingModelHint: "mixed", stimulusCapabilities: ["passage", "table", "dataset", "diagram", "graph", "map", "extract"], coveragePolicy: COVERAGE[input.assessmentType], component: componentFrom(input, { printedMarks: input.requestedMarks, attainableMarks: input.requestedMarks, weighting: null }, evidence), evidence, variants: [] };
  }
  if (input.examStructure === "kjsea_style" && input.assessmentType !== "kjsea_practice") {
    throw new Error("KJSEA-style profiles require the canonical KJSEA Practice assessment mode.");
  }
  if (input.examStructure === "kjsea_style" && input.component) {
    const definition = KJSEA[input.component.paperCode];
    if (!definition || input.gradeName !== "Grade 9" || definition.subject !== input.subjectName) throw new Error("No verified KJSEA profile matches the canonical selection.");
    const evidence = definition.evidence?.length ? definition.evidence : [profileEvidence("VERIFIED_OFFICIAL", KJSEA_SOURCE.sourceTitle, KJSEA_SOURCE.reference, KJSEA_SOURCE.verificationNotes)];
    return { ...definition, profileVersion: definition.profileVersion ?? "2026.1", productionStatus: definition.productionStatus ?? "ACTIVE", assessmentSystem: "KJSEA", effectiveFrom: definition.effectiveFrom ?? "2026-01-01", curriculumSystem: "CBC", level: input.level, assessmentType: input.assessmentType, componentId: input.component.id, ruleStatus: "OFFICIAL_VERIFIED", authority: KJSEA_SOURCE, coveragePolicy: "OFFICIAL_COMPONENT", component: componentFrom(input, { printedMarks: definition.paper.totalMarks, attainableMarks: definition.paper.totalMarks, weighting: null }, evidence), sections: definition.sections.map(section => section.allowedQuestionFamilies.length === 1 && section.allowedQuestionFamilies[0] === "objective" ? { ...section, response: { media: "omr" as const }, markingRequirement: { model: "mcq_key" as const, required: true } } : { ...section, response: { media: "answer_sheet" as const } }), evidence, variants: definition.variants ?? [] };
  }
  if (input.examStructure === "kcse_style" && input.component) {
    const evidence = [profileEvidence("VERIFIED_OFFICIAL", input.component.source.title, input.component.source.reference, "Only component identity and duration are verified.")];
    return { profileId: `kcse-${input.component.paperCode}`, profileVersion: "1", productionStatus: "RESEARCH", assessmentSystem: "KCSE_STYLE", effectiveFrom: input.component.source.publishedOn, curriculumSystem: input.educationSystem, level: input.level, subject: input.subjectName, assessmentType: input.assessmentType, componentId: input.component.id, ruleStatus: "UNKNOWN", authority: { authorityName: input.component.source.issuer, sourceTitle: input.component.source.title, sourceDate: input.component.source.publishedOn, sourceUrl: null, reference: input.component.source.reference, verificationNotes: "Component identity and duration are verified; exact marks, sections and question counts remain unknown and use school-derived blueprint rules." }, paper: { paperCode: input.component.paperCode, paperName: input.component.label, totalMarks: null, durationMinutes: input.component.durationMinutes, paperCount: null }, sections: [], generalInstructions: ["Answer questions according to the school-generated paper instructions.", "Observe the marks shown."], markingModelHint: input.component.deliveryMode === "PRACTICAL" ? "practical_rubric" : "mixed", stimulusCapabilities: ["passage", "table", "dataset", "diagram", "graph", "map", "extract"], coveragePolicy: "OFFICIAL_COMPONENT", component: componentFrom(input, { printedMarks: null, attainableMarks: null, weighting: null }, evidence), evidence, variants: [] };
  }
  const evidence = [profileEvidence("UNVERIFIED", "School / teacher", null, "Teacher-selected school assessment configuration; no national-paper claim.")];
  return { profileId: `school-${input.assessmentType}-${input.subjectName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`, profileVersion: "1", productionStatus: "ACTIVE", assessmentSystem: "SCHOOL_CUSTOM", effectiveFrom: null, curriculumSystem: input.educationSystem, level: input.level, subject: input.subjectName, assessmentType: input.assessmentType, componentId: null, ruleStatus: "SCHOOL_HEURISTIC", authority: { authorityName: "School / teacher", sourceTitle: "Application school-assessment policy", sourceDate: null, sourceUrl: null, reference: null, verificationNotes: "Teacher-selected marks, duration and curriculum; no national-paper claim." }, paper: { paperCode: null, paperName: "School assessment", totalMarks: input.requestedMarks, durationMinutes: input.requestedDurationMinutes, paperCount: null }, sections: [], generalInstructions: ["Answer all questions unless a section states otherwise.", "Observe the marks shown for each question."], markingModelHint: "mixed", stimulusCapabilities: ["passage", "table", "dataset", "diagram", "graph", "map", "extract"], coveragePolicy: COVERAGE[input.assessmentType], component: null, evidence, variants: [] };
}

export function officialKjseaProfileCodes(): readonly string[] { return Object.keys(KJSEA); }
