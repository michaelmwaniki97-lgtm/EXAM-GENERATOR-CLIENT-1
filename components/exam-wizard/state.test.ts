import assert from "node:assert/strict";
import test from "node:test";
import { canProceedWizardStep, transitionWizardData } from "./state.ts";
import { EMPTY_WIZARD_DATA, type WizardData } from "./types.ts";

function filledData(): WizardData {
  return {
    ...EMPTY_WIZARD_DATA,
    educationSystem: "CBC",
    level: "Lower Primary",
    gradeId: "grade-3",
    gradeName: "Grade 3",
    term: "Term 1",
    subjectId: "math",
    subjectName: "Mathematics",
    textbookId: "book",
    textbookName: "Book",
    topicIds: ["sub-strand"],
    examType: "cat",
    componentId: "component",
    marks: 30,
    duration: 45,
    difficulty: "medium",
  };
}

test("changing Grade/Form clears subject, assessment, component, and curriculum", () => {
  const next = transitionWizardData(filledData(), {
    gradeId: "grade-4",
    gradeName: "Grade 4",
  });

  assert.equal(next.subjectId, "");
  assert.equal(next.examType, "");
  assert.equal(next.examStructure, "standard");
  assert.equal(next.componentId, "");
  assert.deepEqual(next.topicIds, []);
});

test("changing grade, subject, collection, or paper plan clears incompatible assignments", () => {
  const selected: WizardData = { ...filledData(), sourceMode: "teacher_scan", scanSessionId: "history", scanEvidenceRevision: 1, scanEvidenceOptions: [{ chunkId: "history-page", page: 1, preview: "Nationalism" }], scanVisualOptions: [], sectionSourceAssignments: [{ sectionId: "section", scanChunkIds: ["history-page"], instructions: "" }] };
  for (const patch of [{ gradeId: "grade-8" }, { subjectId: "science" }]) {
    const next = transitionWizardData(selected, patch);
    assert.equal(next.scanSessionId, undefined);
    assert.equal(next.scanEvidenceOptions, undefined);
    assert.equal(next.sectionSourceAssignments, undefined);
  }
  assert.equal(transitionWizardData(selected, { scanSessionId: "math" }).sectionSourceAssignments, undefined);
  assert.equal(transitionWizardData(selected, { year: 2027 }).sectionSourceAssignments, undefined);
});

test("school MCQ choice and count reset when the subject or assessment identity changes", () => {
  const selected = { ...filledData(), schoolMcqMode: "mixed" as const, schoolMcqCount: 8 };
  assert.equal(transitionWizardData(selected, { gradeId: "grade-4" }).schoolMcqMode, "written");
  assert.equal(transitionWizardData(selected, { gradeId: "grade-4" }).schoolMcqCount, undefined);
  assert.equal(transitionWizardData(selected, { subjectId: "science" }).schoolMcqMode, "written");
  assert.equal(transitionWizardData(selected, { subjectId: "science" }).schoolMcqCount, undefined);
  assert.equal(transitionWizardData(selected, { examType: "midterm" }).schoolMcqMode, "written");
  assert.equal(transitionWizardData(selected, { examType: "midterm" }).schoolMcqCount, undefined);
  assert.equal(transitionWizardData(selected, { examStructure: "kjsea_style" }).schoolMcqMode, "written");
  assert.equal(transitionWizardData(selected, { examStructure: "kjsea_style" }).schoolMcqCount, undefined);
});

test("an empty Senior School curriculum cannot advance to exam generation", () => {
  const selection: WizardData = {
    ...filledData(),
    level: "Senior School",
    gradeId: "grade-11",
    gradeName: "Grade 11",
    subjectId: "general-science",
    subjectName: "General Science",
    topicIds: [],
  };

  assert.equal(canProceedWizardStep(3, selection), false);
});

test("reviewed scan mode can advance without a textbook or manual curriculum topics", () => {
  const scan: WizardData = {
    ...filledData(),
    sourceMode: "teacher_scan",
    textbookId: "",
    textbookName: "",
    topicIds: [],
    taughtTopicIds: [],
    scanSessionId: "11111111-1111-4111-8111-111111111111",
    scanEvidenceRevision: 1,
  };

  assert.equal(canProceedWizardStep(2, scan), true);
  assert.equal(canProceedWizardStep(3, scan), true);
  assert.equal(canProceedWizardStep(4, scan), true);
});

test("Grade 11 scan mode requires a subject but not local strands or a textbook", () => {
  const scan: WizardData = {
    ...filledData(), level: "Senior School", gradeId: "grade-11", gradeName: "Grade 11",
    sourceMode: "teacher_scan", textbookId: "", textbookName: "", topicIds: [], taughtTopicIds: [],
    scanSessionId: "11111111-1111-4111-8111-111111111111", scanEvidenceRevision: 2,
  };
  assert.equal(canProceedWizardStep(2, scan), true);
  assert.equal(canProceedWizardStep(3, scan), true);
  assert.equal(canProceedWizardStep(4, scan), true);
  assert.equal(canProceedWizardStep(2, { ...scan, subjectId: "", subjectName: "" }), false);
  assert.equal(canProceedWizardStep(4, { ...scan, scanEvidenceRevision: undefined }), false);
});

test("switching source modes clears only the incompatible wizard selection", () => {
  const textbookToScan = transitionWizardData(filledData(), { sourceMode: "teacher_scan" });
  assert.equal(textbookToScan.textbookId, "");
  assert.deepEqual(textbookToScan.topicIds, []);
  const scanToTextbook = transitionWizardData(
    { ...textbookToScan, scanSessionId: "11111111-1111-4111-8111-111111111111", scanEvidenceRevision: 1 },
    { sourceMode: "textbook" }
  );
  assert.equal(scanToTextbook.scanSessionId, undefined);
  assert.equal(scanToTextbook.scanEvidenceRevision, undefined);
});

test("changing subject clears curriculum and component while preserving a valid school type", () => {
  const next = transitionWizardData(
    filledData(),
    { subjectId: "english", subjectName: "English" },
    { allowedAssessmentTypeIds: ["cat", "custom"] }
  );

  assert.equal(next.examType, "cat");
  assert.equal(next.componentId, "");
  assert.equal(next.textbookId, "");
  assert.deepEqual(next.topicIds, []);
});

test("changing context clears an assessment type that is no longer valid", () => {
  const previous = { ...filledData(), examType: "quiz" as const };
  const next = transitionWizardData(
    previous,
    { subjectId: "physics", subjectName: "Physics" },
    { allowedAssessmentTypeIds: ["cat", "mock"] }
  );

  assert.equal(next.examType, "");
});

test("changing assessment type always clears the previous component", () => {
  const next = transitionWizardData(filledData(), { examType: "end_term" });
  assert.equal(next.componentId, "");
});

test("revisiting KJSEA curriculum invalidates the previous taught-scope confirmation", () => {
  const previous = { ...filledData(), bookTopicIds: ["old-book-leaf"], taughtTopicIds: ["sub-strand"], scopeConfirmed: true, noteIds: ["note"], noteTitles: ["Note"] };
  const next = transitionWizardData(previous, { bookTopicIds: [], topicIds: ["sub-strand", "grade-7-area"] });
  assert.deepEqual(next.taughtTopicIds, ["sub-strand", "grade-7-area"]);
  assert.equal(next.scopeConfirmed, false);
  assert.deepEqual(next.noteIds, []);
});

test("earlier-grade KJSEA topics require an explicit grade-matched textbook", () => {
  const chosen = { ...filledData(), gradeId: "grade-9", selectedSourceGradeIds: ["grade-7", "grade-9"], additionalTextbooks: [] };
  assert.equal(canProceedWizardStep(3, chosen), false);
  assert.equal(canProceedWizardStep(3, { ...chosen, additionalTextbooks: [{ gradeId: "grade-7", textbookId: "book-7" }] }), true);
  const changed = transitionWizardData({ ...chosen, additionalTextbooks: [{ gradeId: "grade-7", textbookId: "book-7" }] }, { subjectId: "english", subjectName: "English" });
  assert.deepEqual(changed.additionalTextbooks, []);
});

test("changing year or component clears a stale prescribed-work selection", () => {
  const selected = { ...filledData(), prescribedTextId: "fixture-work" };
  assert.equal(transitionWizardData(selected, { year: 2027 }).prescribedTextId, undefined);
  assert.equal(transitionWizardData(selected, { componentId: "other" }).prescribedTextId, undefined);
});

test("changing a Form 4 Mock subject clears the previous KCSE component", () => {
  const chemistry: WizardData = {
    ...filledData(),
    educationSystem: "8-4-4",
    level: "Secondary",
    gradeId: "form-4",
    gradeName: "Form 4",
    subjectId: "chemistry",
    subjectName: "Chemistry",
    examType: "mock",
    examStructure: "kcse_style",
    componentId: "kcse-2026-233-3",
  };
  const mathematics = transitionWizardData(
    chemistry,
    { subjectId: "mathematics", subjectName: "Mathematics" },
    {
      allowedAssessmentTypeIds: ["mock"],
      allowedExamStructureIds: ["kcse_style"],
    }
  );

  assert.equal(mathematics.examType, "mock");
  assert.equal(mathematics.componentId, "");
  assert.equal(mathematics.examStructure, "kcse_style");
});

function formThreeChemistry(): WizardData {
  return {
    ...filledData(),
    educationSystem: "8-4-4",
    level: "Secondary",
    gradeId: "form-3",
    gradeName: "Form 3",
    subjectId: "chemistry",
    subjectName: "Chemistry",
    examType: "end_term",
    examStructure: "kcse_style",
    componentId: "kcse-2026-233-3",
  };
}

test("switching KCSE-style to Standard clears the component", () => {
  const next = transitionWizardData(
    formThreeChemistry(),
    { examStructure: "standard" },
    { allowedExamStructureIds: ["standard", "kcse_style"] }
  );

  assert.equal(next.examStructure, "standard");
  assert.equal(next.componentId, "");
});

test("changing Form 3 to Form 2 clears structure and component", () => {
  const next = transitionWizardData(formThreeChemistry(), {
    gradeId: "form-2",
    gradeName: "Form 2",
  });

  assert.equal(next.examType, "");
  assert.equal(next.examStructure, "standard");
  assert.equal(next.componentId, "");
});

test("changing End Term to CAT clears KCSE-style structure and component", () => {
  const next = transitionWizardData(
    formThreeChemistry(),
    { examType: "cat" },
    {
      allowedAssessmentTypeIds: ["cat"],
      allowedExamStructureIds: ["standard"],
    }
  );

  assert.equal(next.examType, "cat");
  assert.equal(next.examStructure, "standard");
  assert.equal(next.componentId, "");
});

test("changing Chemistry to Mathematics clears the Chemistry component", () => {
  const next = transitionWizardData(
    formThreeChemistry(),
    { subjectId: "mathematics", subjectName: "Mathematics" },
    {
      allowedAssessmentTypeIds: ["end_term"],
      allowedExamStructureIds: ["standard", "kcse_style"],
    }
  );

  assert.equal(next.examType, "end_term");
  assert.equal(next.examStructure, "kcse_style");
  assert.equal(next.componentId, "");
});

test("switching out of teacher-customized mode clears a teacher-defined component", () => {
  const next = transitionWizardData(
    { ...filledData(), assessmentGenerationMode: "teacher_customized", componentId: "teacher-cbc-junior_school-integrated-science-written" },
    { assessmentGenerationMode: "official_format" }
  );
  assert.equal(next.componentId, "");
});
