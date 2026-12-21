import assert from "node:assert/strict";
import test from "node:test";
import { summarizeCandidateChoice, validateCandidateAnswers, planUniformSectionChoice, candidateChoiceInstruction, type OfferedQuestion } from "./candidate-choice.ts";

test("five of eight offered KCSE Mathematics-style questions print 80 but attain 50 marks", () => {
  const offered = Array.from({ length: 8 }, (_, index) => ({ id: `q${index + 1}`, marks: 10 }));
  const rule = { kind: "ANSWER_N_OF_M" as const, answerCount: 5, candidateCount: 8 };
  assert.deepEqual(summarizeCandidateChoice(rule, offered), { printedMarks: 80, attainableMarks: 50, offeredQuestionIds: offered.map(item => item.id), requiredQuestionIds: [], answerCount: 5 });
  assert.equal(validateCandidateAnswers(rule, offered, ["q1", "q3", "q5", "q6", "q8"]), true);
  assert.equal(validateCandidateAnswers(rule, offered, ["q1", "q3", "q5", "q6"]), false);
});

test("compulsory plus elective choices preserve printed versus attainable totals", () => {
  const offered: OfferedQuestion[] = [{ id: "required", marks: 20 }, ...["a", "b", "c"].map(id => ({ id, marks: 20 }))];
  const rule = { kind: "ANSWER_SPECIFIC_PLUS_N_OF_M" as const, requiredNodeIds: ["required"], answerCount: 1, candidateCount: 3 };
  assert.equal(summarizeCandidateChoice(rule, offered)?.printedMarks, 80);
  assert.equal(summarizeCandidateChoice(rule, offered)?.attainableMarks, 40);
  assert.equal(validateCandidateAnswers(rule, offered, ["required", "b"]), true);
  assert.equal(validateCandidateAnswers(rule, offered, ["a", "b"]), false);
});

test("one of two and compulsory plus three alternatives are representable without assuming an official item count", () => {
  assert.equal(summarizeCandidateChoice({ kind: "ANSWER_N_OF_M", answerCount: 1, candidateCount: 2 }, [{ id: "essay-a", marks: 20 }, { id: "essay-b", marks: 20 }])?.attainableMarks, 20);
  const offered = [{ id: "required", marks: 20 }, ...Array.from({ length: 6 }, (_, index) => ({ id: `choice-${index}`, marks: 20 }))];
  assert.equal(summarizeCandidateChoice({ kind: "ANSWER_SPECIFIC_PLUS_N_OF_M", requiredNodeIds: ["required"], answerCount: 3, candidateCount: 6 }, offered)?.attainableMarks, 80);
});

test("choice arithmetic fails closed on missing, uneven, duplicate or unsupported offers", () => {
  assert.equal(summarizeCandidateChoice({ kind: "ANSWER_N_OF_M", answerCount: 5, candidateCount: 8 }, [{ id: "q1", marks: 10 }]), null);
  assert.equal(summarizeCandidateChoice({ kind: "ANSWER_N_OF_M", answerCount: 1, candidateCount: 2 }, [{ id: "q1", marks: 10 }, { id: "q2", marks: 20 }]), null);
  assert.equal(summarizeCandidateChoice({ kind: "ANSWER_N_OF_M", answerCount: 1, candidateCount: 2 }, [{ id: "q1", marks: 10 }, { id: "q1", marks: 10 }]), null);
  assert.equal(summarizeCandidateChoice({ kind: "CONDITIONAL_CHOICE", condition: "unknown", whenTrue: { kind: "ALL_COMPULSORY" }, whenFalse: { kind: "ALL_COMPULSORY" } }, [{ id: "q1", marks: 10 }]), null);
});

test("uniform section planning distinguishes printed offers from attainable marks", () => {
  assert.deepEqual(planUniformSectionChoice({ kind: "ANSWER_N_OF_M", answerCount: 5, candidateCount: 8 }, 50, 8), { offeredCount: 8, marksPerQuestion: 10, printedMarks: 80 });
  assert.deepEqual(planUniformSectionChoice({ kind: "ANSWER_SPECIFIC_PLUS_N_OF_M", requiredNodeIds: ["q1"], answerCount: 1, candidateCount: 3 }, 40, 4), { offeredCount: 4, marksPerQuestion: 20, printedMarks: 80 });
  assert.equal(planUniformSectionChoice({ kind: "ANSWER_N_OF_M", answerCount: 3, candidateCount: 5 }, 50, 5), null);
  assert.equal(planUniformSectionChoice({ kind: "ANSWER_N_OF_M", answerCount: 5, candidateCount: 8 }, 50, 7), null);
});

test("choice instructions use canonical question numbers and required slot identities", () => {
  assert.equal(candidateChoiceInstruction({ kind: "ANSWER_N_OF_M", answerCount: 1, candidateCount: 2 }, [{ id: "a", number: 3 }, { id: "b", number: 4 }]), "Answer any 1 of: Question 3, Question 4.");
  assert.equal(candidateChoiceInstruction({ kind: "ANSWER_SPECIFIC_PLUS_N_OF_M", requiredNodeIds: ["a"], answerCount: 1, candidateCount: 2 }, [{ id: "a", number: 1 }, { id: "b", number: 2 }, { id: "c", number: 3 }]), "Answer Question 1, then answer any 1 of: Question 2, Question 3.");
  assert.equal(candidateChoiceInstruction({ kind: "ANSWER_SPECIFIC_PLUS_N_OF_M", requiredNodeIds: ["missing"], answerCount: 1, candidateCount: 2 }, [{ id: "a", number: 1 }, { id: "b", number: 2 }]), null);
});
