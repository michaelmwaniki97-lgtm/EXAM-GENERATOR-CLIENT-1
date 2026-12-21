import assert from "node:assert/strict";
import test from "node:test";
import {
  createSbaRecord, learnerSbaReport, recordSbaEvidence, removeSbaEvidence, replaceSbaEvidence, scoreSbaRecord,
} from "./sba-record.ts";
import type { CompetencyTask, CurriculumProvenance } from "./competency-task.ts";

const curriculum: CurriculumProvenance = {
  strandId: "strand-3", subStrandId: "sub-3", sourceGrade: 3,
  sourceGradeId: "grade-3", sourceRef: "teacher-selected curriculum row",
  verificationStatus: "unverified",
};
const task: CompetencyTask = {
  version: 1, source: "teacher_defined", educationSystem: "CBC",
  grade: 3, stage: "lower_primary", learningAreaId: "creative-activities",
  learningAreaName: "Creative Activities", method: "performance",
  outcomes: [{ id: "outcome-3", text: "Demonstrate a rhythmic pattern.", curriculum }],
  competencies: [], laboratory: null,
  assessment: {
    version: 1, category: "PERFORMANCE", title: "Rhythm demonstration",
    candidateTask: "Demonstrate the rehearsed rhythmic pattern.",
    evidenceInstructions: ["The teacher records an observation during the performance."],
    teacherGuidance: "Observe the complete pattern before scoring.",
    criteria: [{ id: "pattern", label: "Rhythmic pattern", observableEvidence: "Maintains the pattern",
      maxMarks: 3, levels: [
        { score: 0, descriptor: "No recognizable pattern" },
        { score: 1, descriptor: "Partial pattern" },
        { score: 3, descriptor: "Complete pattern" },
      ] }],
    totalMarks: 3,
  },
  evidenceRequirements: [{ id: "observation", label: "Teacher observation",
    medium: "observation_note", collector: "teacher", criterionIds: ["pattern"] }],
};
const authorization = {
  grade: task.grade, learningAreaId: task.learningAreaId, learningAreaName: task.learningAreaName,
  outcomes: task.outcomes, methods: ["performance" as const],
};
const evidence = {
  id: "evidence-1", requirementId: "observation", medium: "observation_note" as const,
  collector: "teacher" as const, note: "The learner kept the opening rhythm but missed the ending.",
  privateAssetId: null, recordedAt: "2026-10-15T09:00:00.000Z",
};
const scores = [{ criterionId: "pattern", awardedMarks: 1,
  evidenceRefs: ["evidence-1"], feedback: "Keep the same rhythm through the ending." }];

test("CBC performance evidence, rubric score and learner report preserve exact marks", () => {
  const draft = createSbaRecord("task-1", "learner-1");
  const observed = recordSbaEvidence(task, authorization, draft, 1, evidence);
  assert.equal(observed.revision, 2);
  assert.equal(draft.evidence.length, 0);
  const edited = replaceSbaEvidence(task, authorization, observed, 2,
    { ...evidence, note: "Opening rhythm was steady; the ending was missed." });
  assert.equal(edited.revision, 3);
  assert.match(edited.evidence[0].note, /ending was missed/);
  const scored = scoreSbaRecord(task, authorization, edited, 3, scores,
    "Practice the final sequence and demonstrate it again.");
  const report = learnerSbaReport(task, authorization, scored);
  assert.equal(report.awardedMarks, 1);
  assert.equal(report.attainableMarks, 3);
  assert.equal(report.criteria[0].feedback, scores[0].feedback);
  assert.doesNotMatch(JSON.stringify(report), /Observe the complete pattern|evidence-1|privateAssetId/);
  assert.throws(() => learnerSbaReport(task, authorization, {
    ...scored, evidence: [], scores,
  }), /not recorded/);
});

test("SBA scoring rejects invented evidence, wrong criterion links and stale edits", () => {
  const draft = createSbaRecord("task-1", "learner-1");
  assert.throws(() => scoreSbaRecord(task, authorization, draft, 1, scores, "Review needed."),
    /not recorded/);
  const observed = recordSbaEvidence(task, authorization, draft, 1, evidence);
  const removed = removeSbaEvidence(observed, 2, evidence.id);
  assert.equal(removed.evidence.length, 0);
  assert.equal(removed.revision, 3);
  assert.throws(() => scoreSbaRecord(task, authorization, removed, 3, scores, "Review needed."),
    /not recorded/);
  assert.throws(() => recordSbaEvidence(task, authorization, observed, 1, { ...evidence, id: "evidence-2" }),
    /changed/);
  assert.throws(() => recordSbaEvidence(task, authorization, observed, 2, { ...evidence, id: "evidence-2", collector: "learner" }),
    /required medium and collector/);
  assert.throws(() => scoreSbaRecord(task, authorization, observed, 2,
    [{ ...scores[0], evidenceRefs: ["not-collected"] }], "Review needed."), /not recorded/);
  const scored = scoreSbaRecord(task, authorization, observed, 2, scores, "Review needed.");
  assert.throws(() => recordSbaEvidence(task, authorization, scored, 3, { ...evidence, id: "evidence-2" }),
    /Only draft/);
});

test("physical project evidence can be observed without a file; digital media needs private storage", () => {
  const project: CompetencyTask = {
    ...task, method: "project", assessment: { ...task.assessment, category: "PROJECT" },
    evidenceRequirements: [{ ...task.evidenceRequirements[0], medium: "artifact" }],
  };
  const allowed = { ...authorization, methods: ["project" as const] };
  const draft = createSbaRecord("project-1", "learner-1");
  const physical = recordSbaEvidence(project, allowed, draft, 1, {
    ...evidence, medium: "artifact", note: "Physical model was inspected in class.",
  });
  assert.equal(physical.evidence[0].privateAssetId, null);
  const digital: CompetencyTask = {
    ...project, evidenceRequirements: [...project.evidenceRequirements,
      { ...project.evidenceRequirements[0], id: "photo", medium: "photo" }],
  };
  assert.throws(() => recordSbaEvidence(digital, allowed, draft, 1,
    { ...evidence, requirementId: "photo", medium: "photo" }), /authorized private asset/);
});
