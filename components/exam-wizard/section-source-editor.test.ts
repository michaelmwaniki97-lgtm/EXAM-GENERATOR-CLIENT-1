import assert from "node:assert/strict";
import test from "node:test";
import { buildPreview } from "./blueprint-preview.ts";
import { transitionWizardData } from "./state.ts";
import { EMPTY_WIZARD_DATA, type WizardData } from "./types.ts";

const scan: WizardData = { ...EMPTY_WIZARD_DATA, sourceMode: "teacher_scan", educationSystem: "CBC", level: "Lower Primary", gradeId: "grade-3", gradeName: "Grade 3", term: "Term 1", year: 2026, subjectId: "math", subjectName: "Mathematics", scanSessionId: "session", scanEvidenceRevision: 2, examType: "cat", examStructure: "standard", componentId: "", marks: 30, duration: 45, difficulty: "medium", textbookId: "", textbookName: "", topicIds: [] };

test("scan section selector uses the same grade-specific blueprint builder as the paper preview", () => {
  const plan = buildPreview(scan, []);
  assert.ok(plan);
  assert.ok(plan.sections.length > 0);
  assert.deepEqual(plan.sections.flatMap(section => section.slotIds).length, plan.questionSlots.length);
  assert.equal(plan.subjectName, "Mathematics");
});

test("section selector follows the configured mixed-paper structure instead of fixed section names", () => {
  const plan = buildPreview({ ...scan, level: "Junior School", gradeId: "grade-8", gradeName: "Grade 8", subjectId: "science", subjectName: "Integrated Science", schoolMcqMode: "mixed", schoolMcqCount: 8 }, []);
  assert.ok(plan);
  assert.deepEqual(plan.sections.map(section => section.id), ["school-mcq", "school-written"]);
  assert.deepEqual(plan.sections.map(section => section.targetMarks), [8, 22]);
});

test("changing paper or scan revision clears stale section assignments", () => {
  const selected: WizardData = { ...scan, sectionSourceAssignments: [{ sectionId: "section-01", scanChunkIds: ["scan:one"], instructions: "Use page one." }] };
  assert.equal(transitionWizardData(selected, { scanEvidenceRevision: 3 }).sectionSourceAssignments, undefined);
  assert.equal(transitionWizardData(selected, { marks: 20 }).sectionSourceAssignments, undefined);
});
