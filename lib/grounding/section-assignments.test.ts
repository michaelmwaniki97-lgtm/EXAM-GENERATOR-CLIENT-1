import assert from "node:assert/strict";
import test from "node:test";
import type { ExamBlueprint } from "../blueprint/types.ts";
import { compileScanTextEvidence, type ScanEvidenceSnapshot } from "../scan-to-exam/evidence-compiler.ts";
import { groundingPrompt, scopedGroundingPrompt, type GroundingEvidence } from "./core.ts";
import { compileSectionSourceAssignments } from "./section-assignments.ts";

const blueprint = { sections: [{ id: "objective", label: "Objective", targetMarks: 2, slotIds: ["q1", "q2"] }, { id: "structured", label: "Structured", targetMarks: 4, slotIds: ["q3"] }] } as unknown as ExamBlueprint;
const snapshot: ScanEvidenceSnapshot = { version: 3, source: "teacher_scan", sessionId: "owned-session", assessmentInstructions: "", pages: [{ pageVersionId: "v1", position: 0, text: "Plants need water. PRIVATE", extractionStatus: "corrected" }, { pageVersionId: "v2", position: 1, text: "Leaves make food.", extractionStatus: "corrected" }], selections: [{ id: "a", type: "whole_page", pageVersionId: "v1" }, { id: "x", type: "exclude_text_span", pageVersionId: "v1", textStart: 19, textEnd: 26 }, { id: "b", type: "whole_page", pageVersionId: "v2" }] };
const scanEvidence = compileScanTextEvidence(snapshot, snapshot.sessionId);
const scan: GroundingEvidence = { version: 1, textbookId: "teacher_scan", scope: { topicIds: ["topic"], description: "", exclusions: "", confirmed: true }, sources: [{ kind: "teacher_scan", documentId: "owned-session", revision: 2, sha256: "sha", embeddingIdentity: "teacher_scan", chunks: scanEvidence.map(item => ({ id: item.chunkId, pageStart: item.pageStart, pageEnd: item.pageEnd, topicId: item.topicId })) }], textbookEvidence: [], noteEvidence: [], teacherScanEvidence: scanEvidence };

test("different confirmed scan pages and instructions remain isolated by real section ID", () => {
  const assignments = compileSectionSourceAssignments(blueprint, [{ sectionId: "objective", scanChunkIds: [scanEvidence[0].chunkId], instructions: "Ask short questions about water." }, { sectionId: "structured", scanChunkIds: [scanEvidence[1].chunkId], instructions: "Use the leaf explanation." }], scan)!;
  const contract = { ...scan, sectionAssignments: assignments };
  const first = scopedGroundingPrompt(contract, ["topic"], 12_000, "objective");
  const second = scopedGroundingPrompt(contract, ["topic"], 12_000, "structured");
  assert.match(first, /Plants need water/); assert.doesNotMatch(first, /Leaves make food|PRIVATE|leaf explanation/);
  assert.match(second, /Leaves make food/); assert.doesNotMatch(second, /Plants need water|PRIVATE|short questions/);
  assert.throws(() => groundingPrompt(contract), /section-scoped/);
  assert.deepEqual(JSON.parse(JSON.stringify(assignments)), assignments);
});

test("stale, excluded and cross-tenant scan references are rejected", () => {
  const assignments = [{ sectionId: "objective", scanChunkIds: ["scan:excluded"], instructions: "" }, { sectionId: "structured", scanChunkIds: [scanEvidence[1].chunkId], instructions: "" }];
  assert.throws(() => compileSectionSourceAssignments(blueprint, assignments, scan), /excluded, stale, or unavailable/);
  const forged = { ...scan, teacherScanEvidence: [...scanEvidence, { ...scanEvidence[0], chunkId: "scan:foreign", documentId: "foreign-session" }] };
  assert.throws(() => compileSectionSourceAssignments(blueprint, [{ ...assignments[0], scanChunkIds: ["scan:foreign"] }, assignments[1]], forged), /excluded, stale, or unavailable/);
  const valid = compileSectionSourceAssignments(blueprint, [{ ...assignments[0], scanChunkIds: [scanEvidence[0].chunkId] }, assignments[1]], scan)!;
  assert.throws(() => scopedGroundingPrompt({ ...scan, sectionAssignments: valid }, ["topic"], 12_000, "unknown"), /no confirmed source assignment/);
});

test("textbook page assignments must resolve to authorized retrieved chunks", () => {
  const textbook: GroundingEvidence = { ...scan, textbookId: "book", sources: [{ kind: "textbook", textbookId: "book", gradeId: "grade", documentId: "doc", revision: 1, sha256: "sha", embeddingIdentity: "embed", chunks: [{ id: "c4", pageStart: 4, pageEnd: 5, topicId: "topic" }, { id: "c6", pageStart: 6, pageEnd: 6, topicId: "topic" }] }], teacherScanEvidence: undefined, textbookEvidence: [{ chunkId: "c4", documentId: "doc", topicId: "topic", pageStart: 4, pageEnd: 5, text: "Geometry examples" }, { chunkId: "c6", documentId: "doc", topicId: "topic", pageStart: 6, pageEnd: 6, text: "Area examples" }] };
  const assignments = compileSectionSourceAssignments(blueprint, [{ sectionId: "objective", textbookPages: [{ textbookId: "book", page: 4 }, { textbookId: "book", page: 5 }], instructions: "Use page 4 examples." }, { sectionId: "structured", textbookPages: [{ textbookId: "book", page: 6 }], instructions: "Use the area examples." }], textbook)!;
  assert.deepEqual(assignments.map(item => item.chunkIds), [["c4"], ["c6"]]);
  assert.throws(() => compileSectionSourceAssignments(blueprint, [{ sectionId: "objective", textbookPages: [{ textbookId: "other", page: 4 }], instructions: "" }, { sectionId: "structured", textbookPages: [{ textbookId: "book", page: 6 }], instructions: "" }], textbook), /not authorized/);
  assert.throws(() => compileSectionSourceAssignments(blueprint, [{ sectionId: "objective", textbookPages: [{ textbookId: "book", page: 9 }], instructions: "" }, { sectionId: "structured", textbookPages: [{ textbookId: "book", page: 6 }], instructions: "" }], textbook), /no approved, page-contained text/);
  assert.throws(() => compileSectionSourceAssignments(blueprint, [{ sectionId: "objective", textbookPages: [{ textbookId: "book", page: 4 }], instructions: "" }, { sectionId: "structured", textbookPages: [{ textbookId: "book", page: 6 }], instructions: "" }], textbook), /Include every page spanned/);
});

test("blueprint changes and structural instruction conflicts fail before provider use", () => {
  assert.throws(() => compileSectionSourceAssignments(blueprint, [{ sectionId: "section-a", scanChunkIds: [scanEvidence[0].chunkId], instructions: "" }, { sectionId: "structured", scanChunkIds: [scanEvidence[1].chunkId], instructions: "" }], scan), /sections changed/);
  assert.throws(() => compileSectionSourceAssignments(blueprint, [{ sectionId: "objective", scanChunkIds: [scanEvidence[0].chunkId], instructions: "Change this section to 30 marks." }, { sectionId: "structured", scanChunkIds: [scanEvidence[1].chunkId], instructions: "" }], scan), /cannot change/);
  assert.throws(() => compileSectionSourceAssignments(blueprint, [{ sectionId: "objective", scanChunkIds: [scanEvidence[0].chunkId], instructions: "Answer only 2 of 4 questions." }, { sectionId: "structured", scanChunkIds: [scanEvidence[1].chunkId], instructions: "" }], scan), /cannot change/);
});

test("crop-only source assignment is pinned to its own section and question slots", () => {
  const plan = { ...blueprint, questionSlots: [{ id: "q1", sectionId: "objective", targetMarks: 1 }, { id: "q2", sectionId: "objective", targetMarks: 1 }, { id: "q3", sectionId: "structured", targetMarks: 4 }] } as ExamBlueprint;
  const visuals = [{ cropId: "c1", pageId: "p1", pageVersionId: "v1", page: 1, name: "Triangle", instructions: "", bounds: { x: 0.1, y: 0.1, width: 0.4, height: 0.4 } }, { cropId: "c2", pageId: "p2", pageVersionId: "v2", page: 2, name: "Graph", instructions: "", bounds: { x: 0.1, y: 0.1, width: 0.4, height: 0.4 } }];
  const source = { ...scan, teacherScanVisualEvidence: visuals };
  const inputs = [{ sectionId: "objective", scanChunkIds: [], scanCropIds: ["c1"], questionCrops: [{ slotId: "q1", cropId: "c1" }, { slotId: "q2", cropId: "c1" }], instructions: "Use the diagram on page 1." }, { sectionId: "structured", scanChunkIds: [], scanCropIds: ["c2"], questionCrops: [{ slotId: "q3", cropId: "c2" }], instructions: "Use page 2." }];
  const assigned = compileSectionSourceAssignments(plan, inputs, source)!;
  assert.deepEqual(assigned.map(item => item.cropIds), [["c1"], ["c2"]]);
  assert.throws(() => compileSectionSourceAssignments(plan, [{ ...inputs[0], questionCrops: [{ slotId: "q1", cropId: "c2" }] }, inputs[1]], source), /only this section/);
  assert.throws(() => compileSectionSourceAssignments(plan, [{ ...inputs[0], questionCrops: [{ slotId: "q1", cropId: "c1" }] }, inputs[1]], source), /every question slot/);
  assert.throws(() => compileSectionSourceAssignments(plan, [{ ...inputs[0], scanCropIds: ["excluded"] }, inputs[1]], source), /excluded, stale, or unavailable/);
});

test("question pages can overlap, combine, and fall back to their section", () => {
  const plan = { ...blueprint, questionSlots: [{ id: "q1", sectionId: "objective", targetMarks: 1 }, { id: "q2", sectionId: "objective", targetMarks: 1 }, { id: "q3", sectionId: "structured", targetMarks: 4 }] } as ExamBlueprint;
  const a = scanEvidence[0].chunkId, b = scanEvidence[1].chunkId;
  const inputs = [
    { sectionId: "objective", scanChunkIds: [a, b], questionSources: [{ slotId: "q1", scanChunkIds: [a] }, { slotId: "q2", scanChunkIds: [a, b] }], instructions: "" },
    { sectionId: "structured", scanChunkIds: [b], instructions: "" },
  ];
  const assignments = compileSectionSourceAssignments(plan, inputs, scan)!;
  const contract = { ...scan, sectionAssignments: assignments };
  assert.match(scopedGroundingPrompt(contract, ["topic"], 12_000, "objective", "q1"), /Plants need water/);
  assert.doesNotMatch(scopedGroundingPrompt(contract, ["topic"], 12_000, "objective", "q1"), /Leaves make food/);
  assert.match(scopedGroundingPrompt(contract, ["topic"], 12_000, "objective", "q2"), /Leaves make food/);
  assert.match(scopedGroundingPrompt(contract, ["topic"], 12_000, "structured", "q3"), /Leaves make food/);
  assert.throws(() => compileSectionSourceAssignments(plan, [{ ...inputs[0], questionSources: [{ slotId: "q1", scanChunkIds: ["scan:foreign"] }] }, inputs[1]], scan), /question pages must be approved/);
  assert.throws(() => compileSectionSourceAssignments(plan, [{ ...inputs[0], questionSources: [{ slotId: "q3", scanChunkIds: [a] }] }, inputs[1]], scan), /current slots/);
});

test("authorized selected pages work after exact evidence is added beyond semantic top-K", () => {
  const plan = { sections: [{ id: "only", label: "Core", slotIds: ["q1", "q2"] }], questionSlots: [{ id: "q1", sectionId: "only" }, { id: "q2", sectionId: "only" }] } as unknown as ExamBlueprint;
  const first = { chunkId: "exact-one", documentId: "doc", textbookId: "book", topicId: "topic", pageStart: 22, pageEnd: 22, text: "Approved page twenty-two explains one method." };
  const second = { ...first, chunkId: "exact-two", pageStart: 23, pageEnd: 23, text: "Approved page twenty-three gives another method." };
  const contract: GroundingEvidence = { version: 1, textbookId: "book", scope: { topicIds: ["topic"], description: "", exclusions: "", confirmed: true }, sources: [{ kind: "textbook", textbookId: "book", documentId: "doc", revision: 1, sha256: "sha", embeddingIdentity: "embed", chunks: [first, second].map(item => ({ id: item.chunkId, pageStart: item.pageStart, pageEnd: item.pageEnd, topicId: item.topicId })) }], textbookEvidence: [first, second], noteEvidence: [] };
  const assignments = compileSectionSourceAssignments(plan, [{ sectionId: "only", textbookPages: [{ textbookId: "book", page: 22 }, { textbookId: "book", page: 23 }], questionSources: [{ slotId: "q1", textbookPages: [{ textbookId: "book", page: 22 }] }, { slotId: "q2", textbookPages: [{ textbookId: "book", page: 22 }, { textbookId: "book", page: 23 }] }], instructions: "" }], contract)!;
  const scoped = { ...contract, sectionAssignments: assignments };
  assert.deepEqual(assignments[0].chunkIds, ["exact-one", "exact-two"]);
  assert.match(scopedGroundingPrompt(scoped, ["topic"], 12_000, "only", "q2"), /twenty-three/);
  assert.doesNotMatch(scopedGroundingPrompt(scoped, ["topic"], 12_000, "only", "q1"), /twenty-three/);
});

test("every assigned question page reaches a fitting prompt and excess evidence fails closed", () => {
  const pages = scanEvidence.map((item, index) => ({ ...item, topicId: index === 0 ? "topic" : "another-topic", text: `${index === 0 ? "FIRST_PAGE" : "SECOND_PAGE"} ${"evidence ".repeat(80)}` }));
  const source = {
    ...scan,
    teacherScanEvidence: pages,
    sources: [{ ...scan.sources[0], chunks: pages.map(item => ({ id: item.chunkId, pageStart: item.pageStart, pageEnd: item.pageEnd, topicId: item.topicId })) }],
    sectionAssignments: [{ sectionId: "objective", chunkIds: pages.map(item => item.chunkId), instructions: "", questionSources: [{ slotId: "q1", chunkIds: pages.map(item => item.chunkId) }] }],
  } as GroundingEvidence;
  const fitting = scopedGroundingPrompt(source, ["topic"], 4_000, "objective", "q1");
  assert.match(fitting, /FIRST_PAGE/);
  assert.match(fitting, /SECOND_PAGE/);
  assert.throws(() => scopedGroundingPrompt(source, ["topic"], 1_000, "objective", "q1"), /Assigned source evidence exceeds/);
});
