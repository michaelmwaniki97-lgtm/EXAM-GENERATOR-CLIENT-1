import assert from "node:assert/strict";
import test from "node:test";
import { linkTextbookVisualEvidence } from "./visual-evidence.ts";
import type { TextbookVisualRegion } from "./pdf-core.ts";

const graph: TextbookVisualRegion = { id: "visual-p495-vector_drawing-6-063d041e9ff5", page: 495, bounds: { x: 188.75918488, y: 399.22437394, width: 236.89882154, height: 138.19097392 }, sourceType: "vector_drawing", extractionMethod: "pdfjs_operator_list", pageDimensions: { width: 595, height: 842 }, captionCandidates: [{ id: "text-p495-1", text: "Displacement-Time Graph", bounds: { x: 200, y: 540, width: 150, height: 12 }, direction: "above", distance: 3, confidence: 0.55, evidence: ["nearby layout", "above 3pt"] }], nearbyText: [{ id: "text-p495-2", text: "Displacement (m)", bounds: { x: 160, y: 430, width: 70, height: 12 }, direction: "beside", distance: 0 }], hierarchy: { id: "displacement-time-graphs-492-179", name: "Displacement-Time Graphs", depth: 3, pageStart: 492, pageEnd: 501 }, panelEvidence: { nearbyRegionIds: [] } };
const pentagon: TextbookVisualRegion = { ...graph, id: "visual-p297-vector_drawing-7-ad8db870596a", page: 297, bounds: { x: 416.968209, y: 527.561381, width: 94.136085, height: 94.136063 }, captionCandidates: [{ ...graph.captionCandidates[0], text: "Regular Pentagon" }], nearbyText: [{ ...graph.nearbyText[0], text: "Regular Octagon" }], hierarchy: { id: "area-of-regular-polygons-296-107", name: "Area of Regular Polygons", depth: 3, pageStart: 296, pageEnd: 310 } };

test("links the verified INNODEMS graph and polygon to existing caption, text, and hierarchy context", () => {
  const graphEvidence = linkTextbookVisualEvidence(graph); const pentagonEvidence = linkTextbookVisualEvidence(pentagon);
  assert.equal(graphEvidence.visualRegionId, graph.id); assert.equal(graphEvidence.caption?.text, "Displacement-Time Graph"); assert.equal(graphEvidence.nearbyText[0]?.text, "Displacement (m)"); assert.equal(graphEvidence.hierarchy?.id, graph.hierarchy?.id);
  assert.equal(pentagonEvidence.visualRegionId, pentagon.id); assert.equal(pentagonEvidence.caption?.text, "Regular Pentagon"); assert.equal(pentagonEvidence.hierarchyPageRange?.pageStart, 296);
});

test("preserves a visual without a caption or hierarchy", () => {
  const evidence = linkTextbookVisualEvidence({ ...graph, captionCandidates: [], hierarchy: undefined });
  assert.equal(evidence.caption, undefined); assert.equal(evidence.hierarchy, undefined); assert.deepEqual(evidence.hierarchyPath, []); assert.equal(evidence.confidence.caption, undefined);
});

test("is deterministic and does not mutate extracted evidence", () => {
  const first = linkTextbookVisualEvidence(graph); const second = linkTextbookVisualEvidence(graph); first.nearbyText[0].text = "changed";
  assert.deepEqual(second, linkTextbookVisualEvidence(graph)); assert.equal(graph.nearbyText[0].text, "Displacement (m)");
});
