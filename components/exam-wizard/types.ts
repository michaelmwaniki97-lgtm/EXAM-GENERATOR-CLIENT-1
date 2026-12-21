import type {
  EducationSystem,
  ExamStructure,
  SchoolAssessmentTypeId,
} from "@/lib/assessment/rules";
import type {
  CurriculumVerificationStatus,
  ExamStrand,
  ExamSubStrand,
  SubjectAvailability,
} from "@/lib/curriculum/exam-selection";
import type { SectionSourceInput } from "@/lib/grounding/section-assignments";

export type Grade = { id: string; name: string; level: string; sort_order: number };
export type Subject = SubjectAvailability;
export type Textbook = { id: string; name: string; publisher: string | null; development_only?: boolean };
export type SourceGradeBooks = { gradeId: string; gradeName: string; textbooks: Textbook[] };

export type BookSubtopic = {
  id: string;
  name: string;
  pageStart: number;
  pageEnd: number;
  curriculumIds: string[];
  subtopics: BookSubtopic[];
};

export type BookTopic = {
  id: string;
  name: string;
  pageStart: number;
  pageEnd: number;
  curriculumIds: string[];
  subtopics: BookSubtopic[];
};

export type TopicSelectionMode = "book" | "kicd";
export type { CurriculumVerificationStatus };
export type SubStrand = ExamSubStrand;
export type Strand = ExamStrand;

export type Difficulty = "easy" | "medium" | "hard";
export type AssessmentGenerationMode = "official_format" | "teacher_customized";
export type Term = "Term 1" | "Term 2" | "Term 3";

export type WizardData = {
  paperTitle?: string;
  sourceMode?: "textbook" | "teacher_scan";
  scanSessionId?: string;
  scanEvidenceRevision?: number;
  scanPackageTitle?: string;
  scanAssessmentInstructions?: string;
  scanEvidenceSummary?: string;
  scanEvidenceOptions?: { chunkId: string; page: number; preview: string; label?: string }[];
  scanVisualOptions?: { cropId: string; page: number; name: string; instructions: string }[];
  sectionSourceAssignments?: SectionSourceInput[];
  prescribedTextId?: string;
  assessmentGenerationMode?: AssessmentGenerationMode;
  schoolMcqMode?: "written" | "mcq" | "mixed";
  schoolMcqCount?: number;
  practicalTaskSpecification?: string;
  bookTopicIds?: string[];
  additionalTextbooks?: { gradeId: string; textbookId: string }[];
  selectedSourceGradeIds?: string[];
  noteIds?: string[];
  noteTitles?: string[];
  taughtTopicIds?: string[];
  scopeDescription?: string;
  scopeExclusions?: string;
  scopeConfirmed?: boolean;
  educationSystem: EducationSystem | "";
  level: string;
  gradeId: string;
  gradeName: string;
  term: Term | "";
  year: number | null;
  subjectId: string;
  subjectName: string;
  textbookId: string;
  textbookName: string;
  topicIds: string[];
  examType: SchoolAssessmentTypeId | "";
  examStructure: ExamStructure;
  componentId: string;
  marks: number | null;
  duration: number | null;
  difficulty: Difficulty | "";
  showSchoolBranding: boolean;
};

export const EMPTY_WIZARD_DATA: WizardData = {
  sourceMode: "textbook",
  assessmentGenerationMode: "official_format",
  schoolMcqMode: "written",
  educationSystem: "",
  level: "",
  gradeId: "",
  gradeName: "",
  term: "",
  year: new Date().getFullYear(),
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
  marks: null,
  duration: null,
  difficulty: "",
  showSchoolBranding: true,
};

export const STEP_LABELS = [
  "Class Details",
  "Subject + source",
  "Curriculum",
  "Notes & taught scope",
  "Assessment",
  "Settings",
  "Review",
];
