import assert from "node:assert/strict";
import test from "node:test";
import { createOfflineProductionExam, offlineGrounding } from "./offline-production-pipeline.fixture.ts";
import { assessPaperWithoutMarking } from "./paper-only.ts";
import { buildExamDocument } from "../exam-document/model.ts";

test("a valid candidate paper remains viewable without marking while marking export is blocked", async () => {
  const { exam, blueprint, documentInput } = await createOfflineProductionExam();
  const paper = { ...exam, marking_scheme: [] };
  const assessment = assessPaperWithoutMarking(paper, { blueprint, textbookContext: offlineGrounding });
  assert.deepEqual(assessment.hard, []);
  assert.deepEqual(assessment.questionIssues, []);
  const candidate = buildExamDocument({ ...documentInput, content: { ...documentInput.content, sections: exam.sections }, markingContent: undefined }, "student");
  assert.equal(candidate.totalMarks, blueprint.totalMarks);
  assert.equal(candidate.markingEntries.length, 0);
  assert.throws(() => buildExamDocument({ ...documentInput, content: { ...documentInput.content, sections: exam.sections }, markingContent: undefined }, "marking"));
});

test("an unanswerable question remains flagged and cannot be considered candidate-ready", async () => {
  const { exam, blueprint } = await createOfflineProductionExam();
  const paper = { ...exam, marking_scheme: [], sections: structuredClone(exam.sections) };
  paper.sections[0].questions[0].text = "This question is unsupported by source evidence.";
  const assessment = assessPaperWithoutMarking(paper, { blueprint, textbookContext: offlineGrounding });
  assert.ok(assessment.questionIssues.length || assessment.hard.length);
});

test("candidate validation rejects incorrect equalities and repeated arithmetic scenarios", async () => {
  const { exam, blueprint } = await createOfflineProductionExam();
  const paper = { ...exam, marking_scheme: [], sections: structuredClone(exam.sections) };
  paper.sections[0].questions[0].text = "Show that 12 + 8 = 21.";
  paper.sections[0].questions[1].text = "A class has 12 red books and 8 blue books. Find the number of books.";
  paper.sections[0].questions[2].text = "A class has 12 red books and 8 blue books. Determine the number of books.";
  const result = assessPaperWithoutMarking(paper, { blueprint, textbookContext: offlineGrounding });
  assert.ok(result.hard.some(issue => /incorrect integer equality/.test(issue)));
  assert.ok(result.hard.some(issue => /duplicat|repeat/i.test(issue)));
});
