import assert from "node:assert/strict";
import test from "node:test";
import {
  describeCompetencyTask, projectCompetencyTask, scoreCompetencyTask,
  type CompetencyTask, type CurriculumProvenance,
} from "./competency-task.ts";

const source: CurriculumProvenance = {
  strandId: "strand-8", subStrandId: "sub-8", sourceGrade: 8,
  sourceGradeId: "grade-8", sourceRef: "KICD Grade 8 design",
  verificationStatus: "verified_official",
};
const task: CompetencyTask = {
  version: 1, source: "teacher_defined", educationSystem: "CBC",
  grade: 8, stage: "junior_school", learningAreaId: "integrated-science",
  learningAreaName: "Integrated Science", method: "observation",
  outcomes: [{ id: "outcome-1", text: "Observe and describe plant growth.", curriculum: source }],
  competencies: [{ id: "communication", description: "Communicate observations clearly." }],
  assessment: {
    version: 1, category: "OBSERVATION", title: "Observe plant growth",
    candidateTask: "Observe the plant and record changes over the week.",
    evidenceInstructions: ["The teacher records observable evidence during the task."],
    teacherGuidance: "Check observations against the dated record.",
    criteria: [{ id: "record", label: "Observation record",
      observableEvidence: "Dated record of visible changes", maxMarks: 4,
      levels: [{ score: 0, descriptor: "No dated observations" },
        { score: 2, descriptor: "Some dated observations" },
        { score: 4, descriptor: "Complete dated observations" }] }],
    totalMarks: 4,
  },
  evidenceRequirements: [{ id: "observation-1", label: "Teacher observation note",
    medium: "observation_note", collector: "teacher", criterionIds: ["record"] }],
  laboratory: null,
};
const authorization = {
  grade: task.grade, learningAreaId: task.learningAreaId, learningAreaName: task.learningAreaName,
  outcomes: task.outcomes, methods: ["observation" as const],
};

test("Grade 8 observation pins curriculum, projects learner content and scores rubric evidence", () => {
  assert.deepEqual(describeCompetencyTask(task, authorization), []);
  const projected = projectCompetencyTask(task, authorization);
  assert.equal(projected.candidate.stage, "junior_school");
  assert.doesNotMatch(JSON.stringify(projected.candidate), /Check observations|KICD Grade 8 design|Some dated observations/);
  assert.match(JSON.stringify(projected.teacher), /Check observations|KICD Grade 8 design/);
  const result = scoreCompetencyTask(task, authorization, [{ criterionId: "record", awardedMarks: 2,
    evidenceRefs: ["observation-1"], feedback: "Two dates were recorded; add the final observation." }]);
  assert.equal(result.awardedMarks, 2);
  assert.equal(result.attainableMarks, 4);
});

test("teacher photo can be optional while a scored observation remains required", () => {
  const photo = { id: "teacher-photo", label: "Teacher photo documenting this task",
    medium: "photo" as const, collector: "teacher" as const,
    criterionIds: ["record"], optional: true };
  const withPhoto: CompetencyTask = { ...task,
    evidenceRequirements: [...task.evidenceRequirements, photo] };
  assert.deepEqual(describeCompetencyTask(withPhoto, authorization), []);
  const candidate = projectCompetencyTask(withPhoto, authorization).candidate;
  assert.equal(candidate.evidenceRequirements[1].optional, true);
  assert.match(describeCompetencyTask({ ...task, evidenceRequirements: [photo] }, authorization).join(" "),
    /no required evidence/);
});

test("Grade 3 portfolio and Grade 10 project use their own explicit method and stage", () => {
  for (const [grade, stage, method, medium] of [
    [3, "lower_primary", "portfolio", "portfolio_entry"],
    [10, "senior_school", "project", "artifact"],
  ] as const) {
    const provenance = { ...source, sourceGrade: grade, sourceGradeId: `grade-${grade}` };
    const variant: CompetencyTask = {
      ...task, grade, stage, method, outcomes: [{ ...task.outcomes[0], curriculum: provenance }],
      assessment: { ...task.assessment, category: method.toUpperCase() as CompetencyTask["assessment"]["category"] },
      evidenceRequirements: [{ ...task.evidenceRequirements[0], medium, collector: "learner" }],
    };
    const allowed = { ...authorization, grade, outcomes: variant.outcomes, methods: [method] };
    assert.deepEqual(describeCompetencyTask(variant, allowed), []);
    assert.equal(projectCompetencyTask(variant, allowed).candidate.method, method);
  }
});

test("rejects forged curriculum, wrong stage, method mismatch and uncollected criteria", () => {
  assert.match(describeCompetencyTask(task, { ...authorization, outcomes: [] })[0], /outside the authorized curriculum/);
  assert.match(describeCompetencyTask({ ...task, stage: "senior_school" }, authorization).join(" "), /correct CBC stage/);
  assert.match(describeCompetencyTask({ ...task, method: "project" }, authorization).join(" "), /method must match/);
  assert.match(describeCompetencyTask({ ...task, source: "official" }, authorization).join(" "), /verified profile/);
  assert.match(describeCompetencyTask(task, { ...authorization, methods: ["project"] }).join(" "), /not authorized/);
  assert.match(describeCompetencyTask({ ...task, learningAreaId: "other-area" }, authorization).join(" "), /authorized teacher selection/);
  assert.match(describeCompetencyTask({ ...task, evidenceRequirements: [
    { ...task.evidenceRequirements[0], criterionIds: ["wrong"] },
  ] }, authorization).join(" "), /rubric criteria|no required evidence/);
  assert.match(describeCompetencyTask({ ...task, outcomes: [
    { ...task.outcomes[0], curriculum: { ...source, sourceGrade: 9 } },
  ] }, authorization).join(" "), /outside the authorized curriculum/);
  assert.match(describeCompetencyTask({ ...task, outcomes: [
    { ...task.outcomes[0], text: "Invented outcome wording." },
  ] }, authorization).join(" "), /outside the authorized curriculum/);
});

test("laboratory is a specialized investigation with matching criteria, never a generic task", () => {
  const laboratory = {
    version: 1 as const, kind: "laboratory_measurement" as const,
    subject: "Integrated Science" as const, title: "Measure cooling",
    candidateInstructions: "Measure the water temperature over time.",
    materials: ["Beaker", "Thermometer"], safetyInstructions: ["Use teacher-supplied warm water."],
    procedure: ["Read the starting temperature.", "Read it again after one minute."],
    recording: { columns: ["Time", "Temperature"], blankRows: 2 },
    interpretationPrompts: ["Describe the temperature change."],
    interpretationResponseLines: 8,
    teacherPreparation: ["Supply safe warm water."], expectedObservations: ["Temperature falls."],
    rubric: [{ id: "record", criterion: "Record readings",
      observableEvidence: "Two readings with units", marks: 4 }],
    totalMarks: 4, teacherSafetyConfirmed: true as const,
  };
  const experiment: CompetencyTask = {
    ...task, method: "experiment",
    assessment: { ...task.assessment, category: "EXPERIMENT" },
    evidenceRequirements: [{ ...task.evidenceRequirements[0], medium: "recording_table", collector: "learner" }],
    laboratory,
  };
  // The laboratory specialization itself requires two observable rubric criteria.
  const allowed = { ...authorization, methods: ["experiment" as const] };
  assert.match(describeCompetencyTask(experiment, allowed).join(" "), /2–16 observable rubric criteria/);
  const complete = { ...experiment, laboratory: {
    ...laboratory, rubric: [
      { id: "record", criterion: "Record readings", observableEvidence: "Two readings with units", marks: 2 },
      { id: "interpret", criterion: "Interpret change", observableEvidence: "Trend from readings", marks: 2 },
    ],
  }, assessment: { ...experiment.assessment, criteria: [
    { ...experiment.assessment.criteria[0], maxMarks: 2,
      levels: [{ score: 0, descriptor: "No readings" }, { score: 2, descriptor: "Complete readings" }] },
    { id: "interpret", label: "Interpretation", observableEvidence: "Describes trend", maxMarks: 2,
      levels: [{ score: 0, descriptor: "No interpretation" }, { score: 2, descriptor: "Correct trend" }] },
  ] }, evidenceRequirements: [{ ...experiment.evidenceRequirements[0], criterionIds: ["record", "interpret"] }] };
  assert.deepEqual(describeCompetencyTask(complete, allowed), []);
  const candidate = projectCompetencyTask(complete, allowed).candidate;
  assert.equal(candidate.laboratory?.recording.rows.length, 2);
  assert.doesNotMatch(JSON.stringify(candidate), /Supply safe warm water|Temperature falls/);
});
