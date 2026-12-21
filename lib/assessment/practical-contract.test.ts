import assert from "node:assert/strict";
import test from "node:test";
import { describeLaboratoryPracticalContract, projectLaboratoryPracticalContract, type LaboratoryPracticalContract } from "./practical-contract.ts";

const task: LaboratoryPracticalContract = {
  version: 1, kind: "laboratory_measurement", subject: "Integrated Science",
  title: "Water cooling investigation",
  candidateInstructions: "Measure how the temperature of warm water changes over five minutes.",
  materials: ["Thermometer", "Beaker with warm water", "Stopwatch"],
  safetyInstructions: ["Use warm water supplied by the teacher; do not handle boiling water."],
  procedure: ["Read and record the starting temperature.", "Record temperature at one-minute intervals for five minutes."],
  recording: { columns: ["Time (min)", "Temperature (°C)"], blankRows: 6 },
  interpretationPrompts: ["Describe the temperature trend using your recorded values."],
  interpretationResponseLines: 8,
  teacherPreparation: ["Provide warm water at a safe temperature and check each thermometer."],
  expectedObservations: ["Recorded temperatures should generally decrease over time; allow measurement variation."],
  rubric: [
    { id: "measure", criterion: "Temperature readings", observableEvidence: "Six plausible readings with units", marks: 6 },
    { id: "interpret", criterion: "Trend interpretation", observableEvidence: "Describes a decrease with reference to the recorded values", marks: 4 },
  ], totalMarks: 10, teacherSafetyConfirmed: true,
};

test("school laboratory contract projects candidate table and keeps teacher guidance private", () => {
  assert.deepEqual(describeLaboratoryPracticalContract(task), []);
  const output = projectLaboratoryPracticalContract(task);
  assert.equal(output.candidate.recording.rows.length, 6);
  assert.deepEqual(output.candidate.recording.rows[0], ["", ""]);
  assert.equal(output.marking.rubric.reduce((total, item) => total + item.marks, 0), 10);
  assert.doesNotMatch(JSON.stringify(output.candidate), /Provide warm water|generally decrease/);
  assert.match(JSON.stringify(output.marking), /generally decrease/);
});

test("school laboratory contract rejects fake written tasks, ambiguous marks and unsafe payloads", () => {
  const incomplete = { ...task, materials: [], procedure: ["Explain cooling."], recording: { columns: ["Answer"], blankRows: 0 }, rubric: task.rubric.map(item => ({ ...item, marks: 1 })) };
  const errors = describeLaboratoryPracticalContract(incomplete).join(" ");
  assert.match(errors, /equipment, materials or specimens/);
  assert.match(errors, /two executable candidate procedure steps/);
  assert.match(errors, /recording table/);
  assert.match(errors, /Rubric marks must equal/);
  assert.match(describeLaboratoryPracticalContract({ ...task, candidateInstructions: "<script>alert(1)</script>", teacherSafetyConfirmed: false }).join(" "), /concrete candidate instructions.*teacher must confirm/);
  assert.throws(() => projectLaboratoryPracticalContract(incomplete as LaboratoryPracticalContract));
});
