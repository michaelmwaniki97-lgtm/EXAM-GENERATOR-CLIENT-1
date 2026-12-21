import assert from "node:assert/strict";
import test from "node:test";
import { extractPdfVisualRegionsWithLoader } from "./pdf-core.ts";

type PageSpec = { operators?: { fnArray: Array<string>; argsArray: unknown[][] }; text?: Array<{ str: string; transform: number[]; width: number; height: number }>; objects?: Record<string, { width: number; height: number }> };
function loader(pages: PageSpec[]) { return () => ({ promise: Promise.resolve({ numPages: pages.length, getPage: async (number: number) => { const page = pages[number - 1]; return { getViewport: () => ({ width: 600, height: 800 }), getTextContent: async () => ({ items: page.text ?? [] }), getOperatorList: page.operators ? async () => page.operators! : undefined, objs: { get: (id: string) => page.objects?.[id] } }; } }), destroy: async () => undefined }); }
const image = (id: string, x: number, y: number, width: number, height: number) => ({ fnArray: ["save", "transform", "paintImageXObject", "restore"], argsArray: [[], [width, 0, 0, height, x, y], [id], []] });

test("extracts deterministic embedded-image regions with captions above and below, nearby text, and hierarchy evidence", async () => {
  const result = await extractPdfVisualRegionsWithLoader(new Uint8Array([1]), loader([{ operators: image("image-7", 40, 220, 180, 100), objects: { "image-7": { width: 900, height: 500 } }, text: [{ str: "Figure 3.2 Filtration apparatus", transform: [1, 0, 0, 12, 40, 210], width: 180, height: 12 }, { str: "Diagram 3.2 water flow", transform: [1, 0, 0, 12, 40, 345], width: 150, height: 12 }, { str: "Water passes through the filter.", transform: [1, 0, 0, 11, 250, 260], width: 160, height: 11 }] }]), { hierarchy: [{ id: "chapter-3", name: "Filtration", depth: 2, pageStart: 1, pageEnd: 3, confidence: 1, accepted: true, reason: "fixture", evidence: [], children: [] }] });
  assert.equal(result.rawRegionCount, 1); assert.equal(result.retainedRegions.length, 1); const region = result.retainedRegions[0]; assert.equal(region.embeddedObjectId, "image-7"); assert.equal(region.bounds.width, 180); assert.ok(region.captionCandidates.some(candidate => candidate.text === "Figure 3.2 Filtration apparatus" && candidate.direction === "below")); assert.ok(region.captionCandidates.some(candidate => candidate.text === "Diagram 3.2 water flow" && candidate.direction === "above")); assert.equal(region.hierarchy?.id, "chapter-3"); assert.ok(region.nearbyText.length >= 1);
  const repeated = await extractPdfVisualRegionsWithLoader(new Uint8Array([1]), loader([{ operators: image("image-7", 40, 220, 180, 100), objects: { "image-7": { width: 900, height: 500 } } }])); assert.equal(repeated.retainedRegions[0].id, region.id);
});

test("retains multiple image/vector regions but filters tiny, background, and repeated page furniture", async () => {
  const body = { fnArray: ["save", "transform", "paintImageXObject", "restore", "save", "transform", "paintImageXObject", "restore", "save", "transform", "constructPath", "fill", "restore", "save", "transform", "paintImageXObject", "restore", "save", "transform", "paintImageXObject", "restore"], argsArray: [[], [120, 0, 0, 80, 20, 200], ["one"], [], [], [100, 0, 0, 70, 250, 200], ["two"], [], [], [2, 0, 0, 2, 60, 100], [[], [], [0, 0, 50, 30]], [], [], [], [5, 0, 0, 5, 5, 5], ["logo"], [], [], [600, 0, 0, 800, 0, 0], ["background"], []] };
  const header = { fnArray: ["save", "transform", "paintImageXObject", "restore"], argsArray: [[], [40, 0, 0, 20, 10, 770], ["header"], []] };
  const result = await extractPdfVisualRegionsWithLoader(new Uint8Array([1]), loader([{ operators: body, objects: { one: { width: 1, height: 1 }, two: { width: 1, height: 1 }, logo: { width: 1, height: 1 }, background: { width: 1, height: 1 } } }, { operators: header, objects: { header: { width: 1, height: 1 } } }, { operators: header, objects: { header: { width: 1, height: 1 } } }, { operators: header, objects: { header: { width: 1, height: 1 } } }]));
  assert.equal(result.retainedRegions.filter(region => region.page === 1).length, 3); assert.ok(result.retainedRegions.some(region => region.sourceType === "vector_drawing")); assert.deepEqual(result.rejectedRegions.map(region => region.reason).sort(), ["full-page background", "repeated page furniture", "repeated page furniture", "repeated page furniture", "tiny asset"].sort());
});

test("recognizes a PDF.js constructPath carrying its bundled paint operation", async () => {
  const result = await extractPdfVisualRegionsWithLoader(new Uint8Array([1]), loader([{ operators: { fnArray: ["constructPath"], argsArray: [[22, [], [20, 30, 220, 180]]] } }]), { operatorNames: { 22: "fill" } });
  assert.equal(result.retainedRegions.length, 1); assert.equal(result.retainedRegions[0]?.sourceType, "vector_drawing");
});

test("handles pages without visuals and malformed operator metadata safely", async () => {
  const noVisual = await extractPdfVisualRegionsWithLoader(new Uint8Array([1]), loader([{ text: [{ str: "Text only", transform: [1, 0, 0, 12, 20, 700], width: 50, height: 12 }] }])); assert.equal(noVisual.retainedRegions.length, 0);
  const clippingOnly = await extractPdfVisualRegionsWithLoader(new Uint8Array([1]), loader([{ operators: { fnArray: ["constructPath", "clip", "endPath"], argsArray: [[[], [], [0, 0, 400, 300]], [], []] } }])); assert.equal(clippingOnly.retainedRegions.length, 0);
  const malformed = await extractPdfVisualRegionsWithLoader(new Uint8Array([1]), loader([{ operators: { fnArray: ["transform", "paintImageXObject"], argsArray: [[Infinity, 0, 0, 1, 0, 0], ["bad"]] }, objects: { bad: { width: 10, height: 10 } } }])); assert.equal(malformed.retainedRegions.length, 0);
});
