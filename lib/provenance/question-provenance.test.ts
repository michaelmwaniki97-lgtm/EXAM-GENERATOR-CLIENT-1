import assert from "node:assert/strict";
import test from "node:test";
import { buildQuestionProvenance, markManualEdit, markRegenerated } from "./question-provenance.ts";
import type { ExamBlueprint } from "../blueprint/types.ts";
import type { GroundingManifest } from "../grounding/core.ts";

test("manual edits retain authoritative provenance and record a lifecycle event", () => {
  const result = markManualEdit({ slot: { attempt: 2, lifecycle: "regenerated", history: [{ event: "generated", attempt: 1 }] } }) as { slot: { lifecycle: string; history: Array<{ event: string }> } };
  assert.equal(result.slot.lifecycle, "manually_edited");
  assert.equal(result.slot.history.at(-1)?.event, "manually_edited");
});

test("missing legacy provenance remains compatible", () => assert.equal(markManualEdit(undefined), undefined));
test("manual edits update only changed slots", () => {
  const result = markManualEdit({
    changed: { attempt: 1, lifecycle: "generated", history: [{ event: "generated", attempt: 1 }] },
    untouched: { attempt: 2, lifecycle: "regenerated", history: [{ event: "regenerated", attempt: 2 }] },
  }, ["changed"]) as { changed: { lifecycle: string }; untouched: { lifecycle: string } };
  assert.equal(result.changed.lifecycle, "manually_edited");
  assert.equal(result.untouched.lifecycle, "regenerated");
});
test("regeneration preserves the logical slot and increments its attempt", () => {
  const result = markRegenerated({ slot: { attempt: 1, lifecycle: "generated", history: [{ event: "generated", attempt: 1 }] } }, "slot") as { slot: { attempt: number; lifecycle: string; history: Array<{ event: string }> } };
  assert.equal(result.slot.attempt, 2); assert.equal(result.slot.lifecycle, "regenerated"); assert.equal(result.slot.history.at(-1)?.event, "regenerated");
});

test("multi-grade question provenance includes only the slot's pinned source grades", () => {
  const blueprint = { profileVersion: "2026.1", assessmentProfile: { profileId: "practice" }, questionSlots: [
    { id: "slot-7", sectionId: "section", targetMarks: 2, curriculumTargetIds: ["topic-7"], cognitiveDemand: "APPLICATION", questionFamily: "short_response", selectionRule: { kind: "ALL_COMPULSORY" }, response: { media: "answer_sheet" }, resourceRequirement: { intent: "none" } },
    { id: "slot-9", sectionId: "section", targetMarks: 2, curriculumTargetIds: ["topic-9"], cognitiveDemand: "APPLICATION", questionFamily: "short_response", selectionRule: { kind: "ALL_COMPULSORY" }, response: { media: "answer_sheet" }, resourceRequirement: { intent: "none" } },
  ] } as ExamBlueprint;
  const manifest = { version: 2, textbookId: "book-9", scope: { topicIds: ["topic-7", "topic-9"], description: "", exclusions: "", confirmed: true }, sources: [
    { kind: "textbook", textbookId: "book-7", gradeId: "grade-7", documentId: "doc-7", revision: 1, sha256: "hash-7", embeddingIdentity: "local", chunks: [{ id: "chunk-7", pageStart: 4, pageEnd: 4, topicId: "topic-7" }] },
    { kind: "textbook", textbookId: "book-9", gradeId: "grade-9", documentId: "doc-9", revision: 1, sha256: "hash-9", embeddingIdentity: "local", chunks: [{ id: "chunk-9", pageStart: 7, pageEnd: 7, topicId: "topic-9" }] },
  ] } as GroundingManifest;
  const result = buildQuestionProvenance({ blueprint, manifest, textbookId: "book-9", textbookTitle: "Selected books", grade: "Grade 9", subject: "Mathematics", examType: "KJSEA practice", difficulty: "medium", durationMinutes: 90 });
  assert.deepEqual(result["slot-7"].textbookSources, [{ textbookId: "book-7", gradeId: "grade-7", documentId: "doc-7" }]);
  assert.deepEqual(result["slot-7"].evidence.map(item => item.chunkId), ["chunk-7"]);
  assert.deepEqual(result["slot-9"].textbookSources, [{ textbookId: "book-9", gradeId: "grade-9", documentId: "doc-9" }]);
});

test("section assignment provenance contains only the passage supplied to that section", () => {
  const blueprint = { profileVersion: "1", assessmentProfile: { profileId: "school" }, questionSlots: [
    { id: "q-a", sectionId: "section-a", targetMarks: 2, curriculumTargetIds: ["scan-topic"], cognitiveDemand: "APPLICATION", questionFamily: "short_response", selectionRule: { kind: "ALL_COMPULSORY" }, response: { media: "question_paper" }, resourceRequirement: { intent: "none" } },
    { id: "q-b", sectionId: "section-b", targetMarks: 2, curriculumTargetIds: ["scan-topic"], cognitiveDemand: "APPLICATION", questionFamily: "short_response", selectionRule: { kind: "ALL_COMPULSORY" }, response: { media: "question_paper" }, resourceRequirement: { intent: "none" } },
  ] } as ExamBlueprint;
  const manifest = { version: 1, textbookId: "teacher_scan", scope: { topicIds: ["scan-topic"], description: "", exclusions: "", confirmed: true }, sources: [{ kind: "teacher_scan", documentId: "session", revision: 1, sha256: "sha", embeddingIdentity: "teacher_scan", chunks: [{ id: "scan:a", pageStart: 1, pageEnd: 1, topicId: "teacher_scan" }, { id: "scan:b", pageStart: 2, pageEnd: 2, topicId: "teacher_scan" }] }], sectionAssignments: [{ sectionId: "section-a", chunkIds: ["scan:a"], instructions: "" }, { sectionId: "section-b", chunkIds: ["scan:b"], instructions: "" }] } as GroundingManifest;
  const result = buildQuestionProvenance({ blueprint, manifest, textbookId: "teacher_scan", textbookTitle: null, grade: "Grade 8", subject: "Science", examType: "CAT", difficulty: "medium", durationMinutes: 30 });
  assert.deepEqual(result["q-a"].evidence.map(item => item.chunkId), ["scan:a"]);
  assert.deepEqual(result["q-b"].evidence.map(item => item.chunkId), ["scan:b"]);
  assert.equal(result["q-a"].validation.find(item => item.code === "grounding_scope")?.passed, true);
});

test("question provenance cites only its selected pages within a shared section", () => {
  const blueprint = { profileVersion: "1", assessmentProfile: { profileId: "school" }, questionSlots: [
    { id: "q1", sectionId: "one", targetMarks: 1, curriculumTargetIds: ["scan-topic"], cognitiveDemand: "APPLICATION", questionFamily: "short_response", selectionRule: { kind: "ALL_COMPULSORY" }, response: { media: "question_paper" }, resourceRequirement: { intent: "none" } },
    { id: "q2", sectionId: "one", targetMarks: 1, curriculumTargetIds: ["scan-topic"], cognitiveDemand: "APPLICATION", questionFamily: "short_response", selectionRule: { kind: "ALL_COMPULSORY" }, response: { media: "question_paper" }, resourceRequirement: { intent: "none" } },
  ] } as ExamBlueprint;
  const manifest = { version: 1, textbookId: "teacher_scan", scope: { topicIds: ["scan-topic"], description: "", exclusions: "", confirmed: true }, sources: [{ kind: "teacher_scan", documentId: "session", revision: 1, sha256: "sha", embeddingIdentity: "teacher_scan", chunks: [{ id: "scan:a", pageStart: 1, pageEnd: 1, topicId: "teacher_scan" }, { id: "scan:b", pageStart: 2, pageEnd: 2, topicId: "teacher_scan" }] }], sectionAssignments: [{ sectionId: "one", chunkIds: ["scan:a", "scan:b"], questionSources: [{ slotId: "q1", chunkIds: ["scan:a"] }, { slotId: "q2", chunkIds: ["scan:a", "scan:b"] }], instructions: "" }] } as GroundingManifest;
  const result = buildQuestionProvenance({ blueprint, manifest, textbookId: "teacher_scan", textbookTitle: null, grade: "Grade 8", subject: "Mathematics", examType: "CAT", difficulty: "medium", durationMinutes: 30 });
  assert.deepEqual(result.q1.evidence.map(item => item.chunkId), ["scan:a"]);
  assert.deepEqual(result.q2.evidence.map(item => item.chunkId), ["scan:a", "scan:b"]);
});

test("crop-only scan provenance records the pinned crop without inventing a text chunk", () => {
  const blueprint = { profileVersion: "1", assessmentProfile: { profileId: "school" }, questionSlots: [
    { id: "eye-slot", sectionId: "eye-section", targetMarks: 4, curriculumTargetIds: ["scan-topic"], cognitiveDemand: "APPLICATION", questionFamily: "short_response", selectionRule: { kind: "ALL_COMPULSORY" }, response: { media: "question_paper" }, resourceRequirement: { intent: "none" } },
  ] } as ExamBlueprint;
  const manifest = { version: 1, textbookId: "teacher_scan", scope: { topicIds: ["scan-topic"], description: "", exclusions: "", confirmed: true }, sources: [{ kind: "teacher_scan", documentId: "session", revision: 2, sha256: "sha", embeddingIdentity: "teacher_scan", chunks: [] }], sectionAssignments: [{ sectionId: "eye-section", chunkIds: [], cropIds: ["eye-crop"], questionCrops: [{ slotId: "eye-slot", cropId: "eye-crop" }], instructions: "" }] } as GroundingManifest;
  const crop = { id: "resource-eye", kind: "teacher_scan_visual_evidence", role: "stimulus", order: 0, scope: "question", placement: { kind: "after_stem" }, payload: { kind: "teacher_scan_visual_evidence", evidence: { sessionId: "session", evidenceRevision: 2, cropId: "eye-crop", pageId: "page", pageVersionId: "version", bounds: { x: 0, y: 0, width: 1, height: 1 }, name: "Human eye" } } } as const;
  const input = { blueprint, manifest, textbookId: "teacher_scan", textbookTitle: null, grade: "Grade 10", subject: "Biology", examType: "Quiz", difficulty: "medium", durationMinutes: 30 } as const;
  const result = buildQuestionProvenance({ ...input, questions: [{ slotId: "eye-slot", resources: [crop] }] });
  assert.deepEqual(result["eye-slot"].evidence, []);
  assert.deepEqual(result["eye-slot"].scanVisualEvidence?.map(item => item.cropId), ["eye-crop"]);
  assert.equal(result["eye-slot"].validation.find(item => item.code === "grounding_scope")?.passed, true);
  const missing = buildQuestionProvenance({ ...input, questions: [{ slotId: "eye-slot", resources: [] }] });
  assert.equal(missing["eye-slot"].validation.find(item => item.code === "grounding_scope")?.passed, false);
  const wrong = buildQuestionProvenance({ ...input, questions: [{ slotId: "eye-slot", resources: [{ ...crop, payload: { ...crop.payload, evidence: { ...crop.payload.evidence, cropId: "foreign-crop" } } }] }] });
  assert.equal(wrong["eye-slot"].validation.find(item => item.code === "grounding_scope")?.passed, false);
  const regenerated = markRegenerated(result, "eye-slot", [crop]) as Record<string, { scanVisualEvidence: Array<{ cropId: string }> }>;
  assert.deepEqual(regenerated["eye-slot"].scanVisualEvidence.map(item => item.cropId), ["eye-crop"]);
});
