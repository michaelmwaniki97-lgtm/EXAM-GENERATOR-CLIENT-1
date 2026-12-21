import assert from "node:assert/strict";
import test from "node:test";
import { candidateSchoolTask, describeSchoolAssessorTask, scoreSchoolAssessorTask, type SchoolAssessorTask } from "./school-assessor.ts";

const task: SchoolAssessorTask = {
  version: 1, category: "PERFORMANCE", title: "Demonstrate seed planting",
  candidateTask: "Demonstrate safe preparation and planting of a seed in the supplied container.",
  evidenceInstructions: ["The teacher observes the demonstration and records criterion evidence."],
  teacherGuidance: "Prepare a clean container, soil and seed; supervise tool use.", totalMarks: 10,
  criteria: [
    { id: "prepare", label: "Preparation", observableEvidence: "Sets out the materials and fills the container safely", maxMarks: 4,
      levels: [{ score: 0, descriptor: "No observable preparation" }, { score: 2, descriptor: "Partial safe preparation" }, { score: 4, descriptor: "Complete safe preparation" }] },
    { id: "plant", label: "Planting", observableEvidence: "Places and covers the seed at an appropriate depth", maxMarks: 6,
      levels: [{ score: 0, descriptor: "No observed planting" }, { score: 3, descriptor: "Partial planting sequence" }, { score: 6, descriptor: "Complete planting sequence" }] },
  ],
};

test("school performance task separates candidate view and calculates complete criterion scores", () => {
  assert.deepEqual(describeSchoolAssessorTask(task), []);
  const candidate = candidateSchoolTask(task);
  assert.doesNotMatch(JSON.stringify(candidate), /Prepare a clean container|Partial safe preparation/);
  const result = scoreSchoolAssessorTask(task, [
    { criterionId: "plant", awardedMarks: 3, evidenceRefs: ["observation-2"], feedback: "Seed covered but the depth was inconsistent." },
    { criterionId: "prepare", awardedMarks: 4, evidenceRefs: ["observation-1"], feedback: "Materials prepared and handled safely." },
  ]);
  assert.equal(result.awardedMarks, 7);
  assert.equal(result.attainableMarks, 10);
  assert.deepEqual(result.scores.map(item => item.criterionId), ["prepare", "plant"]);
});

test("school assessor task rejects incomplete rubrics and invented score or evidence", () => {
  assert.match(describeSchoolAssessorTask({ ...task, totalMarks: 9 }).join(" "), /maxima must equal/);
  assert.match(describeSchoolAssessorTask({ ...task, criteria: [{ ...task.criteria[0], levels: [{ score: 2, descriptor: "Partial" }] }] }).join(" "), /zero to its maximum/);
  assert.throws(() => scoreSchoolAssessorTask(task, [{ criterionId: "prepare", awardedMarks: 4, evidenceRefs: ["observation-1"], feedback: "Complete." }]), /Score every criterion/);
  assert.throws(() => scoreSchoolAssessorTask(task, [
    { criterionId: "prepare", awardedMarks: 5, evidenceRefs: ["observation-1"], feedback: "Complete." },
    { criterionId: "plant", awardedMarks: 6, evidenceRefs: ["observation-2"], feedback: "Complete." },
  ]), /defined score level/);
  assert.throws(() => scoreSchoolAssessorTask(task, [
    { criterionId: "prepare", awardedMarks: 4, evidenceRefs: [], feedback: "Complete." },
    { criterionId: "plant", awardedMarks: 6, evidenceRefs: ["observation-2"], feedback: "Complete." },
  ]), /evidence references/);
});

test("school project and observation tasks retain separate school categories without exposing assessor guidance", () => {
  for (const category of ["PROJECT", "OBSERVATION"] as const) {
    const schoolTask = { ...task, category };
    const candidate = candidateSchoolTask(schoolTask);
    assert.equal(candidate.category, category);
    assert.equal(candidate.totalMarks, 10);
    assert.equal("teacherGuidance" in candidate, false);
    assert.equal(scoreSchoolAssessorTask(schoolTask, [
      { criterionId: "prepare", awardedMarks: 0, evidenceRefs: ["record-1"], feedback: "Preparation was not observed." },
      { criterionId: "plant", awardedMarks: 6, evidenceRefs: ["record-2"], feedback: "Planting sequence was complete." },
    ]).awardedMarks, 6);
  }
});
