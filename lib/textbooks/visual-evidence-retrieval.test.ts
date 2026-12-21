import assert from "node:assert/strict";
import test from "node:test";
import { rankTextbookVisualEvidence, type StoredTextbookVisualEvidence } from "./visual-evidence-retrieval-core.ts";
import { retrieveTextbookEvidenceCore, type RetrievedTextbookChunk } from "./retrieval-core.ts";

const visual = (id: string, page: number, hierarchy: string, caption: string, documentId = "doc-a", textbookId = "book-a"): StoredTextbookVisualEvidence => ({ visualRegionId: id, page, documentId, textbookId, bounds: { x: 1, y: 2, width: 30, height: 40 }, sourceType: "vector_drawing", extractionMethod: "pdfjs_operator_list", caption: { id: `${id}-caption`, text: caption, bounds: { x: 1, y: 50, width: 40, height: 10 }, direction: "above", distance: 2, confidence: 0.55, evidence: ["nearby layout"] }, nearbyText: [{ id: `${id}-text`, text: `${caption} explanation`, bounds: { x: 1, y: 10, width: 40, height: 10 }, direction: "beside", distance: 0 }], hierarchy: { id: hierarchy, name: hierarchy, depth: 3, pageStart: page - 2, pageEnd: page + 2 }, hierarchyPath: [{ id: hierarchy, name: hierarchy, depth: 3, pageStart: page - 2, pageEnd: page + 2 }], hierarchyPageRange: { pageStart: page - 2, pageEnd: page + 2 }, confidence: { caption: 0.55 }, evidence: ["pdfjs_operator_list"] });
const graph = visual("visual-p495-vector_drawing-6-063d041e9ff5", 495, "displacement-time-graphs-492-179", "Displacement-Time Graph");
const pentagon = visual("visual-p297-vector_drawing-7-ad8db870596a", 297, "area-of-regular-polygons-296-107", "Regular Pentagon");

test("retrieves verified graph and pentagon only inside their exact hierarchy/page scopes", () => {
  assert.deepEqual(rankTextbookVisualEvidence({ textbookId: "book-a", documentId: "doc-a", query: "graph", hierarchyIds: [graph.hierarchy!.id] }, [graph, pentagon]).map(item => item.visualRegionId), [graph.visualRegionId]);
  assert.deepEqual(rankTextbookVisualEvidence({ textbookId: "book-a", documentId: "doc-a", query: "polygon", pageRanges: [{ pageStart: 296, pageEnd: 310 }] }, [graph, pentagon]).map(item => item.visualRegionId), [pentagon.visualRegionId]);
});
test("ranks caption/nearby text only within a valid scope and returns no unsafe visual", () => {
  const scoped = rankTextbookVisualEvidence({ textbookId: "book-a", documentId: "doc-a", query: "displacement", pageRanges: [{ pageStart: 490, pageEnd: 500 }] }, [graph, pentagon]);
  assert.equal(scoped[0]?.relevanceReason, "page_scope"); assert.deepEqual(rankTextbookVisualEvidence({ textbookId: "book-a", documentId: "doc-a", query: "unrelated" }, [graph]), []);
});
test("excludes other documents, bounds results, and keeps text chunks distinct", async () => {
  const candidates = [graph, pentagon, visual("other-document", 495, graph.hierarchy!.id, "Displacement-Time Graph", "doc-b")];
  const chunks: RetrievedTextbookChunk[] = [{ chunkId: "chunk", documentId: "doc-a", textbookId: "book-a", pageStart: 495, pageEnd: 495, text: "Graph explanation", relevanceScore: 0.9 }];
  const result = await retrieveTextbookEvidenceCore({ textbookId: "book-a", documentId: "doc-a", curriculumIds: ["curriculum"], query: "graph", pageRanges: [{ pageStart: 490, pageEnd: 500 }], visualLimit: 1 }, { embedQuery: async () => [1], match: async () => chunks, matchVisuals: async () => candidates });
  assert.deepEqual(result.chunks, chunks); assert.equal(result.visuals.length, 1); assert.equal(result.visuals[0]?.documentId, "doc-a"); assert.notEqual("text" in result.visuals[0]!, true);
});
