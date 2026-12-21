import assert from "node:assert/strict";
import test from "node:test";
import { resourceRenderEntries } from "./resource-rendering.ts";

const table = { type: "table" as const, id: "table-source", columns: ["A"], rows: [["1"]] };

test("legacy visual and stimuli render through the canonical resource projection", () => {
  const entries = resourceRenderEntries({
    stimuli: [{ type: "extract", id: "extract-a", sourceType: "generated", content: "Read this." }],
    visual: { type: "table", required: true, specification: { columns: ["A"], rows: [["1"]] } },
  });
  assert.deepEqual(entries.map((entry) => entry.resourceId), ["legacy-stimulus-1", "legacy-visual"]);
  assert.equal(entries[0].payload.kind, "rich_stimulus");
  assert.equal(entries[1].payload.kind, "legacy_visual");
});

test("canonical resources win over legacy fields and retain deterministic ordering", () => {
  const entries = resourceRenderEntries({
    resources: [
      { id: "later", kind: "table", role: "stimulus", order: 2, scope: "question", payload: { kind: "rich_stimulus", stimulus: { ...table, id: "later-table" } }, placement: { kind: "after_stem" } },
      { id: "first", kind: "table", role: "stimulus", order: 1, scope: "question", payload: { kind: "rich_stimulus", stimulus: table }, placement: { kind: "after_stem" } },
    ],
    stimuli: [{ type: "extract", id: "legacy", sourceType: "generated", content: "Must not render." }],
  });
  assert.deepEqual(entries.map((entry) => entry.resourceId), ["first", "later"]);
});

test("panels retain resource, panel, label, caption, and order at the rendering boundary", () => {
  const entries = resourceRenderEntries({ resources: [{
    id: "group-a", kind: "diagram", role: "stimulus", order: 1, scope: "question_group", displayLabel: "Figure", caption: "Whole figure", placement: { kind: "after_stem" }, payload: { kind: "future", grammar: "biology", data: {} },
    panels: [
      { id: "panel-b", displayLabel: "B", caption: "Second", payload: { kind: "future", grammar: "biology", data: {} } },
      { id: "panel-a", payload: { kind: "future", grammar: "biology", data: {} } },
    ],
  }] });
  assert.deepEqual(entries.map((entry) => [entry.resourceId, entry.panelId, entry.order]), [["group-a", undefined, 1000], ["group-a", "panel-b", 1001], ["group-a", "panel-a", 1002]]);
  assert.equal(entries[2].displayLabel, "Figure");
  assert.equal(entries[2].caption, "Whole figure");
});

test("response surfaces and external materials remain safe renderable resources", () => {
  const entries = resourceRenderEntries({ resources: [
    { id: "work-area", kind: "answer-space", role: "response_surface", order: 1, scope: "question", candidateActions: ["plot"], payload: { kind: "future", grammar: "technical", data: {} }, placement: { kind: "response_area", subpartId: "a" } },
    { id: "map-sheet", kind: "map", role: "external_material", order: 2, scope: "question", payload: { kind: "future", grammar: "map", data: {} }, placement: { kind: "after_stem" } },
  ] });
  assert.deepEqual(entries.map((entry) => [entry.role, entry.candidateActions]), [["response_surface", ["plot"]], ["external_material", undefined]]);
});
