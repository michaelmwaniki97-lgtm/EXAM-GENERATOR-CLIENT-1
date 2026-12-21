import assert from "node:assert/strict";
import test from "node:test";
import { pdfResourceEntriesForQuestion } from "./resource-projection.ts";
import type { ExamQuestion } from "../ai/generation-core.ts";

function question(): ExamQuestion {
  return { slotId: "slot-a", number: 1, sectionId: "section-a", curriculumIds: ["topic-a"], topic: "Graphs", text: "Use the supplied resources.", marks: 2, questionFamily: "short_response", type: "short_answer", cognitiveDemand: "APPLICATION", constraintAcknowledgements: [], resources: [
    { id: "figure-a", kind: "diagram", role: "stimulus", order: 1, scope: "question", displayLabel: "Figure A", caption: "A labelled figure", payload: { kind: "legacy_visual", visual: { type: "diagram", required: true, specification: { width: 200, height: 100, primitives: [{ type: "label", x: 20, y: 20, text: "A" }] } } }, placement: { kind: "after_stem" } },
    { id: "table-a", kind: "table", role: "stimulus", order: 2, scope: "question", payload: { kind: "rich_stimulus", stimulus: { type: "table", id: "table-payload", columns: ["Value"], rows: [["2"]] } }, placement: { kind: "after_stem" } },
    { id: "graph-a", kind: "graph", role: "stimulus", order: 3, scope: "question", payload: { kind: "rich_stimulus", stimulus: { type: "graph", id: "graph-payload", graphType: "line", xAxis: { label: "x", unit: "u", min: 0, max: 2 }, yAxis: { label: "y", unit: "u", min: 0, max: 2 }, series: [{ name: "S", points: [{ x: 0, y: 0 }, { x: 2, y: 2 }] }] } }, placement: { kind: "after_stem" } },
  ], resourceReferences: [{ resourceId: "figure-a" }, { resourceId: "table-a" }, { resourceId: "graph-a" }], markingResourceReferences: [{ resourceId: "graph-a" }] };
}

test("PDF projection consumes canonical multi-resource questions in stored order", () => {
  const entries = pdfResourceEntriesForQuestion(question());
  assert.deepEqual(entries.map((entry) => entry.resourceId), ["figure-a", "table-a", "graph-a"]);
  assert.deepEqual(entries.map((entry) => entry.payload.kind), ["legacy_visual", "rich_stimulus", "rich_stimulus"]);
});

test("PDF projection honors canonical precedence and keeps legacy-only questions compatible", () => {
  const canonical = question(); canonical.visual = { type: "table", required: true, specification: { columns: ["Legacy"], rows: [["ignore"]] } };
  assert.deepEqual(pdfResourceEntriesForQuestion(canonical).map((entry) => entry.resourceId), ["figure-a", "table-a", "graph-a"]);
  const legacy = { ...question(), resources: undefined, visual: { type: "table" as const, required: true, specification: { columns: ["Legacy"], rows: [["shown"]] } } };
  assert.deepEqual(pdfResourceEntriesForQuestion(legacy).map((entry) => entry.resourceId), ["legacy-visual"]);
});

test("PDF projection retains panel, response-surface, and external-material metadata", () => {
  const value = question(); value.resources = [
    { id: "response", kind: "work-area", role: "response_surface", order: 1, scope: "question", candidateActions: ["plot"], payload: { kind: "future", grammar: "technical", data: {} }, placement: { kind: "response_area", subpartId: "a" }, panels: [{ id: "panel-a", displayLabel: "A", caption: "Plot here", payload: { kind: "future", grammar: "technical", data: {} } }] },
    { id: "map-sheet", kind: "map", role: "external_material", order: 2, scope: "question", payload: { kind: "future", grammar: "map", data: {} }, placement: { kind: "after_stem" } },
  ];
  const entries = pdfResourceEntriesForQuestion(value);
  assert.deepEqual(entries.map((entry) => [entry.resourceId, entry.panelId, entry.role]), [["response", undefined, "response_surface"], ["response", "panel-a", "response_surface"], ["map-sheet", undefined, "external_material"]]);
  assert.deepEqual(entries[0].candidateActions, ["plot"]);
});

test("PDF projection separates teacher preparation from candidate-visible resources", () => {
  const value = question();
  value.resources = [
    { id: "candidate-table", kind: "table", role: "stimulus", order: 1, scope: "question", payload: { kind: "future", grammar: "technical", data: {} }, placement: { kind: "after_stem" } },
    { id: "teacher-prep", kind: "apparatus-list", role: "external_material", visibility: "teacher", order: 2, scope: "paper", payload: { kind: "future", grammar: "apparatus", data: {} }, placement: { kind: "paper_material" } },
  ];
  assert.deepEqual(pdfResourceEntriesForQuestion(value, "candidate").map((entry) => entry.resourceId), ["candidate-table"]);
  assert.deepEqual(pdfResourceEntriesForQuestion(value, "teacher").map((entry) => entry.resourceId), ["candidate-table", "teacher-prep"]);
});
