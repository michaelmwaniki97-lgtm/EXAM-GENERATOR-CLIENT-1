import assert from "node:assert/strict";
import test from "node:test";
import { FinalExamValidationError, validateFinalStagedExam } from "./generate-exam.ts";
import { createOfflineProductionExam, offlineGrounding } from "./offline-production-pipeline.fixture.ts";
import { applyEditableChanges, editableExamOrThrow, replaceOneSlot, validateCanonicalStructure } from "../exam-editor/core.ts";
import { buildExamDocument } from "../exam-document/model.ts";

async function failure(mutator: (exam: Awaited<ReturnType<typeof createOfflineProductionExam>>["exam"]) => void) {
  const { exam, blueprint } = await createOfflineProductionExam();
  mutator(exam);
  try { validateFinalStagedExam(exam, blueprint, offlineGrounding); assert.fail("Expected final validation failure"); }
  catch (error) { assert.ok(error instanceof FinalExamValidationError); return error.diagnostics; }
}

test("16:08 rejected inline-data marking passes full six-question assembly and final validation", async () => {
  const { exam, blueprint } = await createOfflineProductionExam(true);
  assert.equal(exam.sections.flatMap(section => section.questions).length, 6);
  assert.equal(exam.marking_scheme.length, 6);
  assert.equal(exam.marking_scheme.reduce((sum, entry) => sum + (entry.marks ?? 0), 0), 30);
  assert.equal(exam.marking_scheme[2].numericalMethod?.finalAnswer, "18 pawpaws per day");
  assert.doesNotThrow(() => validateFinalStagedExam(exam, blueprint, offlineGrounding));
});

test("complete Grade 8 Mathematics 30-mark offline fixture traverses compact normalization, assembly, grounding and final validation", async () => {
  const { exam, blueprint } = await createOfflineProductionExam();
  assert.equal(exam.sections.flatMap((section) => section.questions).length, 6);
  assert.equal(exam.sections.flatMap((section) => section.questions).reduce((sum, question) => sum + question.marks, 0), 30);
  assert.equal(exam.marking_scheme.length, 6);
  assert.equal(exam.marking_scheme.reduce((sum, entry) => sum + (entry.marks ?? 0), 0), 30);
  assert.equal(exam.sections[0].questions[0].visual?.type, "graph");
  assert.match(exam.marking_scheme[0].answer ?? "", /graph/i);
  assert.doesNotThrow(() => validateFinalStagedExam(exam, blueprint, offlineGrounding));
});

test("offline generated pair survives a saved JSON round trip, editor load, and both document projections", async () => {
  const { documentInput } = await createOfflineProductionExam();
  // The production repository stores exam and marking content as JSON columns.
  // This round trip tests that contract without writing to a live database.
  const saved = JSON.parse(JSON.stringify({ content: documentInput.content, markingContent: documentInput.markingContent }));
  const { exam, marking, blueprint } = editableExamOrThrow(saved.content, saved.markingContent);
  validateCanonicalStructure(exam, marking, blueprint);
  const candidate = buildExamDocument({ ...documentInput, content: exam, markingContent: marking }, "student");
  const scheme = buildExamDocument({ ...documentInput, content: exam, markingContent: marking }, "marking");
  assert.deepEqual(candidate.sections.flatMap(section => section.questions).map(question => question.slotId), scheme.markingEntries.map(entry => entry.slotId));
  assert.equal(candidate.sections.flatMap(section => section.questions).reduce((total, question) => total + question.marks, 0), scheme.markingEntries.reduce((total, entry) => total + (entry.marks ?? 0), 0));
  assert.equal(candidate.kind, "student");
  assert.equal(scheme.kind, "marking");
});

test("pinned section instructions survive persistence-shaped JSON, editor load and both document projections", async () => {
  const { documentInput } = await createOfflineProductionExam();
  const sectionId = documentInput.content.sections[0].id;
  const assignments = [{ sectionId, chunkIds: ["fractions-source"], instructions: "Use the reviewed fraction examples for this section." }];
  const saved = JSON.parse(JSON.stringify({ content: { ...documentInput.content, meta: { ...documentInput.content.meta, sectionSourceAssignments: assignments } }, markingContent: documentInput.markingContent }));
  const { exam, marking } = editableExamOrThrow(saved.content, saved.markingContent);
  assert.deepEqual(exam.meta.sectionSourceAssignments, assignments);
  const candidate = buildExamDocument({ ...documentInput, content: exam, markingContent: marking }, "student");
  const scheme = buildExamDocument({ ...documentInput, content: exam, markingContent: marking }, "marking");
  assert.equal(candidate.sections[0].questions.reduce((sum, question) => sum + question.marks, 0), scheme.markingEntries.reduce((sum, entry) => sum + (entry.marks ?? 0), 0));
});

test("offline editor update and one-slot replacement keep candidate and marking content synchronized", async () => {
  const { documentInput } = await createOfflineProductionExam();
  const { exam, marking } = editableExamOrThrow(documentInput.content, documentInput.markingContent);
  const entries = new Map(marking.entries.map(entry => [entry.slotId, entry]));
  const inputs = exam.sections.flatMap(section => section.questions.map(question => {
    const entry = entries.get(question.slotId)!;
    return { slotId: question.slotId, questionText: question.text, answer: entry.answer ?? entry.numericalMethod?.finalAnswer ?? "", markingNotes: entry.marking_notes, allocationLabels: (entry.allocations ?? []).map(allocation => allocation.label), stimulusTextEdits: (question.stimuli ?? []).filter(stimulus => stimulus.type === "passage" || stimulus.type === "extract").map(stimulus => ({ id: stimulus.id, content: stimulus.content })) };
  }));
  inputs[1].questionText = "A rectangular school garden is 9 m long and 5 m wide. Calculate its perimeter.";
  inputs[1].answer = "The perimeter is 28 m.";
  const edited = applyEditableChanges(exam, marking, inputs);
  assert.deepEqual(edited.changedSlotIds, ["slot-02"]);
  assert.match(edited.marking.entries[1].answer ?? "", /28 m/);
  const replacement = { ...edited.exam.sections[0].questions[2], text: "The scores in three quizzes were 7, 9 and 11. Calculate their mean score." };
  const replacementEntry = { ...edited.marking.entries[2], answer: "The mean score is 9.", allocations: [{ label: "Calculates the mean score as 9", marks: 5 }] };
  const regenerated = replaceOneSlot(edited.exam, edited.marking, "slot-03", replacement, replacementEntry);
  const candidate = buildExamDocument({ ...documentInput, content: regenerated.exam, markingContent: regenerated.marking }, "student");
  const scheme = buildExamDocument({ ...documentInput, content: regenerated.exam, markingContent: regenerated.marking }, "marking");
  assert.match(candidate.sections[0].questions[2].text, /7, 9 and 11/);
  assert.match(scheme.markingEntries[2].answer ?? "", /mean score is 9/);
  assert.deepEqual(regenerated.exam.sections[0].questions[0], exam.sections[0].questions[0]);
});

test("marking-only semantic heuristics remain advisory at final validation", async () => {
  const { exam, blueprint } =
    await createOfflineProductionExam();

  // Structurally valid but deliberately heuristic-triggering wording.
  exam.marking_scheme[1].marking_notes =
    "Award marks according to the graph shown.";

  assert.doesNotThrow(() =>
    validateFinalStagedExam(
      exam,
      blueprint,
      offlineGrounding
    )
  );
});


test("final validation hard-fails structural and grounding corruption while visual metadata stays non-blocking", async () => {
  assert.ok((await failure((exam) => { exam.sections[0].questions[0].marks = 4; })).categories.includes("question_mark_total_mismatch"));
  assert.ok((await failure((exam) => { exam.sections[0].questions.pop(); })).categories.includes("question_slot_mismatch"));
  assert.ok((await failure((exam) => { exam.marking_scheme[0].slotId = "slot-02"; })).categories.includes("marking_question_reference_mismatch"));

  {
    const { exam, blueprint } = await createOfflineProductionExam();
    const visual = exam.sections[0].questions[0].visual!;
    if (visual.type === "graph") {
      visual.specification.xAxis.min = visual.specification.xAxis.max;
    }
    assert.doesNotThrow(() =>
      validateFinalStagedExam(exam, blueprint, offlineGrounding)
    );
  }

  {
    const { exam, blueprint } = await createOfflineProductionExam();
    exam.sections[0].questions[1].stimuli = [
      { type: "table", id: "invalid", columns: ["A"], rows: [["1"]] },
    ];
    assert.doesNotThrow(() =>
      validateFinalStagedExam(exam, blueprint, offlineGrounding)
    );
  }

  assert.ok(
    (await failure((exam) => {
      const stimulus = exam.sections[0].questions[5].stimuli?.[0];
      if (
        stimulus &&
        (stimulus.type === "passage" || stimulus.type === "extract")
      ) {
        stimulus.provenance!.chunkIds = ["forged"];
      }
    })).categories.includes("grounding_validation")
  );
});
