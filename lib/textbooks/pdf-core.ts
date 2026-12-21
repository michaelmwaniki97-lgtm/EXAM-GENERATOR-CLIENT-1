import { MAX_EXTRACTED_CHARACTERS } from "./constants.ts";
import { normalizeExtractedText, type ExtractedPage } from "./chunking.ts";
import { createHash } from "node:crypto";
import type { DocumentHierarchyNode } from "./document-hierarchy.ts";
export type ExtractedPdf = { pageCount: number; pages: ExtractedPage[]; characterCount: number };
export type NativePdfOutlineEntry = { title: string; page: number; depth: number };
export type PdfHeadingSignal = { text: string; page: number; styleScore: number };
export type ExtractedPdfStructure = { bookmarks: NativePdfOutlineEntry[]; headingSignals: PdfHeadingSignal[] };
export type PdfVisualBounds = { x: number; y: number; width: number; height: number };
export type TextbookVisualTextBlock = { id: string; text: string; bounds: PdfVisualBounds };
export type TextbookVisualCaptionCandidate = TextbookVisualTextBlock & { direction: "above" | "below" | "beside"; distance: number; confidence: number; evidence: string[] };
export type TextbookVisualContextBlock = TextbookVisualTextBlock & { direction: "above" | "below" | "beside"; distance: number };
export type TextbookVisualHierarchyContext = { id: string; name: string; depth: number; pageStart: number; pageEnd: number };
export type TextbookVisualRegion = { id: string; page: number; bounds: PdfVisualBounds; sourceType: "embedded_image" | "vector_drawing"; extractionMethod: "pdfjs_operator_list"; embeddedObjectId?: string; pageDimensions: { width: number; height: number }; captionCandidates: TextbookVisualCaptionCandidate[]; nearbyText: TextbookVisualContextBlock[]; hierarchy?: TextbookVisualHierarchyContext; panelEvidence: { captionKey?: string; nearbyRegionIds: string[] } };
export type ExtractedPdfVisualRegions = { pageCount: number; rawRegionCount: number; retainedRegions: TextbookVisualRegion[]; rejectedRegions: Array<{ page: number; sourceType: "embedded_image" | "vector_drawing"; reason: string }>; textBlocks: TextbookVisualTextBlock[] };

type PdfDocumentLike = {
  numPages: number;
  getOutline?: () => Promise<Array<{ title?: string; dest?: unknown; items?: unknown[] }> | null>;
  getDestination?: (name: string) => Promise<unknown>;
  getPageIndex?: (reference: unknown) => Promise<number>;
  getPage(pageNumber: number): Promise<{
    getTextContent(): Promise<{ items: Array<{ str?: string; fontName?: string; transform?: number[]; height?: number; width?: number }> }>;
    getViewport?: (input: { scale: number }) => { width: number; height: number };
    getOperatorList?: () => Promise<{ fnArray: Array<number | string>; argsArray: unknown[][] }>;
    objs?: { get(id: string): { width?: number; height?: number } | undefined };
  }>;
};
type PdfLoadingTaskLike = { promise: Promise<PdfDocumentLike>; destroy(): Promise<void> };
type PdfLoader = (input: { data: Uint8Array; useWorkerFetch: false; useSystemFonts: true }) => PdfLoadingTaskLike;

type Matrix = [number, number, number, number, number, number];
type RawRegion = { page: number; sourceType: "embedded_image" | "vector_drawing"; bounds: PdfVisualBounds; embeddedObjectId?: string; pageDimensions: { width: number; height: number } };
const identity: Matrix = [1, 0, 0, 1, 0, 0];
const isFiniteBounds = (bounds: PdfVisualBounds) => [bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isFinite) && bounds.width > 0 && bounds.height > 0;
const matrix = (left: Matrix, right: Matrix): Matrix => [left[0] * right[0] + left[2] * right[1], left[1] * right[0] + left[3] * right[1], left[0] * right[2] + left[2] * right[3], left[1] * right[2] + left[3] * right[3], left[0] * right[4] + left[2] * right[5] + left[4], left[1] * right[4] + left[3] * right[5] + left[5]];
function transformedBounds(transform: Matrix, source: PdfVisualBounds): PdfVisualBounds {
  const points = [[source.x, source.y], [source.x + source.width, source.y], [source.x, source.y + source.height], [source.x + source.width, source.y + source.height]].map(([x, y]) => ({ x: transform[0] * x + transform[2] * y + transform[4], y: transform[1] * x + transform[3] * y + transform[5] }));
  const xs = points.map(point => point.x); const ys = points.map(point => point.y); const x = Math.min(...xs); const y = Math.min(...ys); return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}
function visualId(raw: RawRegion, ordinal: number) { return `visual-p${raw.page}-${raw.sourceType}-${ordinal}-${createHash("sha256").update(`${raw.page}|${raw.sourceType}|${raw.embeddedObjectId ?? "vector"}|${raw.bounds.x.toFixed(2)}|${raw.bounds.y.toFixed(2)}|${raw.bounds.width.toFixed(2)}|${raw.bounds.height.toFixed(2)}`).digest("hex").slice(0, 12)}`; }
function layoutTextBlocks(page: number, items: Array<{ str?: string; transform?: number[]; height?: number; width?: number }>): TextbookVisualTextBlock[] { return items.flatMap((item, index) => { const text = item.str?.replace(/\s+/g, " ").trim(); const x = item.transform?.[4]; const top = item.transform?.[5]; const height = Math.abs(item.height ?? item.transform?.[3] ?? 0); const width = Math.abs(item.width ?? 0); return text && Number.isFinite(x) && Number.isFinite(top) && height > 0 && width > 0 ? [{ id: `text-p${page}-${index}`, text, bounds: { x: x!, y: top! - height, width, height } }] : []; }); }
function directionAndDistance(region: PdfVisualBounds, block: PdfVisualBounds) { const horizontal = Math.max(0, Math.max(region.x - (block.x + block.width), block.x - (region.x + region.width))); const vertical = Math.max(0, Math.max(region.y - (block.y + block.height), block.y - (region.y + region.height))); return vertical >= horizontal ? { direction: block.y >= region.y + region.height ? "above" as const : "below" as const, distance: vertical } : { direction: "beside" as const, distance: horizontal }; }
function hierarchyForPage(page: number, nodes: readonly DocumentHierarchyNode[]): TextbookVisualHierarchyContext | undefined { const flattened = nodes.flatMap(node => [node, ...hierarchyNodes(node.children)]); const match = flattened.filter(node => node.accepted && node.pageStart <= page && node.pageEnd >= page).sort((left, right) => right.depth - left.depth || (left.pageEnd - left.pageStart) - (right.pageEnd - right.pageStart))[0]; return match ? { id: match.id, name: match.name, depth: match.depth, pageStart: match.pageStart, pageEnd: match.pageEnd } : undefined; }
function hierarchyNodes(nodes: readonly DocumentHierarchyNode[]): DocumentHierarchyNode[] { return nodes.flatMap(node => [node, ...hierarchyNodes(node.children)]); }
function operatorName(value: number | string, names: Record<number, string>): string { return typeof value === "string" ? value : names[value] ?? "unknown"; }
function numericOperatorValues(value: unknown): unknown[] { if (Array.isArray(value)) return value; if (!ArrayBuffer.isView(value)) return []; const length = Reflect.get(value, "length"); return typeof length === "number" && Number.isSafeInteger(length) && length >= 0 ? Array.from({ length }, (_, index) => Reflect.get(value, String(index))) : []; }
function hasFourFiniteNumbers(values: unknown[]): values is [number, number, number, number] { return values.length === 4 && values.every(value => typeof value === "number" && Number.isFinite(value)); }
function rawRegionsFromOperators(page: number, dimensions: { width: number; height: number }, list: { fnArray: Array<number | string>; argsArray: unknown[][] }, names: Record<number, string>, objects?: { get(id: string): { width?: number; height?: number } | undefined }): RawRegion[] {
  const regions: RawRegion[] = []; const stack: Matrix[] = []; let current: Matrix = [...identity]; let pathBounds: PdfVisualBounds | undefined;
  for (let index = 0; index < list.fnArray.length; index += 1) { const name = operatorName(list.fnArray[index], names); const args = list.argsArray[index] ?? [];
    if (name === "save") { stack.push(current); continue; } if (name === "restore") { current = stack.pop() ?? identity; continue; }
    if (name === "transform" && args.length >= 6 && args.slice(0, 6).every(value => typeof value === "number" && Number.isFinite(value))) { current = matrix(current, args.slice(0, 6) as Matrix); continue; }
    if (name === "constructPath") { const values = numericOperatorValues(args.at(-1)); if (hasFourFiniteNumbers(values)) { const [x1, y1, x2, y2] = values; pathBounds = transformedBounds(current, { x: Math.min(x1, x2), y: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1) }); const bundledPaint = typeof args[0] === "number" ? operatorName(args[0], names) : ""; if (["fill", "stroke", "fillStroke", "eoFill", "eoFillStroke", "closeStroke", "closeFillStroke"].includes(bundledPaint) && isFiniteBounds(pathBounds)) { regions.push({ page, sourceType: "vector_drawing", bounds: pathBounds, pageDimensions: dimensions }); pathBounds = undefined; } } continue; }
    if (["clip", "eoClip", "endPath"].includes(name)) { pathBounds = undefined; continue; }
    if (["fill", "stroke", "fillStroke", "eoFill", "eoFillStroke", "closeStroke", "closeFillStroke"].includes(name) && pathBounds && isFiniteBounds(pathBounds)) { regions.push({ page, sourceType: "vector_drawing", bounds: pathBounds, pageDimensions: dimensions }); pathBounds = undefined; continue; }
    if (["paintImageXObject", "paintJpegXObject", "paintInlineImageXObject", "paintImageMaskXObject"].includes(name)) { const objectId = typeof args[0] === "string" ? args[0] : undefined; const image = objectId ? objects?.get(objectId) : undefined; const transformed = current[0] !== 1 || current[1] !== 0 || current[2] !== 0 || current[3] !== 1; const bounds = transformedBounds(current, { x: 0, y: 0, width: transformed ? 1 : image?.width ?? 1, height: transformed ? 1 : image?.height ?? 1 }); if (isFiniteBounds(bounds)) regions.push({ page, sourceType: "embedded_image", bounds, ...(objectId ? { embeddedObjectId: objectId } : {}), pageDimensions: dimensions }); }
  } return regions;
}

/** Local-only image/vector region extraction; it does not decode or upload image binaries. */
export async function extractPdfVisualRegionsWithLoader(bytes: Uint8Array, load: PdfLoader, input: { hierarchy?: readonly DocumentHierarchyNode[]; operatorNames?: Record<number, string>; pages?: readonly number[] } = {}): Promise<ExtractedPdfVisualRegions> {
  const task = load({ data: bytes, useWorkerFetch: false, useSystemFonts: true }); try { const document = await task.promise; const raw: RawRegion[] = []; const textBlocks: TextbookVisualTextBlock[] = [];
    const pages = input.pages ? [...new Set(input.pages.filter(page => Number.isInteger(page) && page >= 1 && page <= document.numPages))].sort((left, right) => left - right) : Array.from({ length: document.numPages }, (_, index) => index + 1);
    for (const page of pages) { const current = await document.getPage(page); const viewport = current.getViewport?.({ scale: 1 }) ?? { width: 612, height: 792 }; const text = await current.getTextContent(); textBlocks.push(...layoutTextBlocks(page, text.items)); const operators = await current.getOperatorList?.(); if (operators) raw.push(...rawRegionsFromOperators(page, viewport, operators, input.operatorNames ?? {}, current.objs)); }
    const repeated = new Map<string, number>(); for (const region of raw) { const key = `${region.sourceType}:${Math.round(region.bounds.x / Math.max(1, region.pageDimensions.width) * 20)}:${Math.round(region.bounds.y / Math.max(1, region.pageDimensions.height) * 20)}:${Math.round(region.bounds.width / Math.max(1, region.pageDimensions.width) * 20)}:${Math.round(region.bounds.height / Math.max(1, region.pageDimensions.height) * 20)}`; repeated.set(key, (repeated.get(key) ?? 0) + 1); }
    const rejectedRegions: ExtractedPdfVisualRegions["rejectedRegions"] = []; const retained: TextbookVisualRegion[] = []; let ordinal = 0;
    for (const region of raw) { const pageArea = region.pageDimensions.width * region.pageDimensions.height; const area = region.bounds.width * region.bounds.height; const headerFooter = region.bounds.y < region.pageDimensions.height * 0.05 || region.bounds.y + region.bounds.height > region.pageDimensions.height * 0.95; const key = `${region.sourceType}:${Math.round(region.bounds.x / Math.max(1, region.pageDimensions.width) * 20)}:${Math.round(region.bounds.y / Math.max(1, region.pageDimensions.height) * 20)}:${Math.round(region.bounds.width / Math.max(1, region.pageDimensions.width) * 20)}:${Math.round(region.bounds.height / Math.max(1, region.pageDimensions.height) * 20)}`; const pageText = textBlocks.filter(block => block.id.startsWith(`text-p${region.page}-`)); const containedText = pageText.filter(block => block.bounds.x >= region.bounds.x && block.bounds.x + block.bounds.width <= region.bounds.x + region.bounds.width && block.bounds.y >= region.bounds.y && block.bounds.y + block.bounds.height <= region.bounds.y + region.bounds.height); const textLayout = region.sourceType === "vector_drawing" && region.bounds.width > region.pageDimensions.width * 0.65 && containedText.length >= 5; const reason = headerFooter && (repeated.get(key) ?? 0) >= 3 ? "repeated page furniture" : area < pageArea * 0.002 ? "tiny asset" : area > pageArea * 0.94 ? "full-page background" : textLayout ? "text layout clipping region" : undefined; if (reason) { rejectedRegions.push({ page: region.page, sourceType: region.sourceType, reason }); continue; }
      const nearby = pageText.map(block => ({ ...block, ...directionAndDistance(region.bounds, block.bounds) })).filter(block => block.distance <= 120).sort((left, right) => left.distance - right.distance).slice(0, 8); const captionCandidates = nearby.filter(block => block.direction === "above" || block.direction === "below").map(block => { const labelled=/\b(?:figure|fig\.?|diagram|table)\s*\d/iu.test(block.text); const closeDescription=block.text.length >= 8 && block.text.length <= 180 && block.distance <= 36; return { ...block, confidence: labelled ? 0.9 : closeDescription ? 0.55 : 0.3, evidence: [labelled ? "caption label" : "nearby layout", `${block.direction} ${Math.round(block.distance)}pt`] }; }).filter(candidate => candidate.confidence >= 0.5);
      ordinal += 1; const id = visualId(region, ordinal); retained.push({ id, page: region.page, bounds: region.bounds, sourceType: region.sourceType, extractionMethod: "pdfjs_operator_list", ...(region.embeddedObjectId ? { embeddedObjectId: region.embeddedObjectId } : {}), pageDimensions: region.pageDimensions, captionCandidates, nearbyText: nearby, ...(input.hierarchy ? { hierarchy: hierarchyForPage(region.page, input.hierarchy) } : {}), panelEvidence: { ...(captionCandidates[0] ? { captionKey: captionCandidates[0].text.toLocaleLowerCase().replace(/\W+/g, " ").trim() } : {}), nearbyRegionIds: [] } });
    } for (const region of retained) region.panelEvidence.nearbyRegionIds = retained.filter(other => other.page === region.page && other.id !== region.id && Math.abs(other.bounds.y - region.bounds.y) < Math.max(region.bounds.height, other.bounds.height)).map(other => other.id);
    return { pageCount: document.numPages, rawRegionCount: raw.length, retainedRegions: retained, rejectedRegions, textBlocks };
  } finally { await task.destroy(); }
}
export async function extractPdfVisualRegionsCore(bytes: Uint8Array, input: { hierarchy?: readonly DocumentHierarchyNode[]; pages?: readonly number[] } = {}): Promise<ExtractedPdfVisualRegions> { const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs"); const operatorNames = Object.fromEntries(Object.entries(pdfjs.OPS as Record<string, number>).map(([name, code]) => [code, name])); return extractPdfVisualRegionsWithLoader(new Uint8Array(bytes), (options) => pdfjs.getDocument(options) as unknown as PdfLoadingTaskLike, { ...input, operatorNames }); }

export async function extractPdfTextWithLoader(bytes: Uint8Array, load: PdfLoader): Promise<ExtractedPdf> {
  const loadingTask = load({ data: bytes, useWorkerFetch: false, useSystemFonts: true });
  try {
    const document = await loadingTask.promise;
    const pages: ExtractedPage[] = []; let characterCount = 0;
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
      const page = await document.getPage(pageNumber); const content = await page.getTextContent();
      const text = normalizeExtractedText(content.items.map((item) => "str" in item ? item.str ?? "" : "").join(" "));
      characterCount += text.length;
      if (characterCount > MAX_EXTRACTED_CHARACTERS) throw new Error("The PDF contains more extractable text than this processing tier supports.");
      pages.push({ page: pageNumber, text });
    }
    if (characterCount < 100) throw new Error("The PDF has too little extractable text and may be scanned. OCR is not available in this phase.");
    return { pageCount: document.numPages, pages, characterCount };
  } finally {
    await loadingTask.destroy();
  }
}

export async function extractPdfTextCore(bytes: Uint8Array): Promise<ExtractedPdf> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  return extractPdfTextWithLoader(new Uint8Array(bytes), (input) => pdfjs.getDocument(input) as unknown as PdfLoadingTaskLike);
}

function textLines(items: Array<{ str?: string; fontName?: string; transform?: number[]; height?: number }>) {
  const rows = new Map<number, Array<{ text: string; size: number; font: string }>>();
  for (const item of items) {
    const text = item.str?.trim();
    if (!text) continue;
    const y = Math.round(item.transform?.[5] ?? 0);
    const row = rows.get(y) ?? [];
    row.push({ text, size: Math.abs(item.transform?.[3] ?? item.height ?? 0), font: item.fontName ?? "" });
    rows.set(y, row);
  }
  return [...rows.entries()].sort((a, b) => b[0] - a[0]).map(([, row]) => ({
    text: row.map(piece => piece.text).join(" ").replace(/\s+/g, " ").trim(),
    size: Math.max(...row.map(piece => piece.size)),
    bold: row.some(piece => /bold|black|heavy|semibold/iu.test(piece.font)),
  }));
}

async function destinationPage(document: PdfDocumentLike, destination: unknown): Promise<number | null> {
  try {
    const resolved = typeof destination === "string" ? await document.getDestination?.(destination) : destination;
    const reference = Array.isArray(resolved) ? resolved[0] : null;
    return reference == null ? null : (await document.getPageIndex?.(reference) ?? -1) + 1 || null;
  } catch { return null; }
}

/** Extracts bookmark and layout evidence locally; it never sends PDF content elsewhere. */
export async function extractPdfStructureCore(bytes: Uint8Array): Promise<ExtractedPdfStructure> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), useWorkerFetch: false, useSystemFonts: true }) as unknown as PdfLoadingTaskLike;
  try {
    const document = await task.promise;
    const bookmarks: NativePdfOutlineEntry[] = [];
    const walk = async (items: Array<{ title?: string; dest?: unknown; items?: unknown[] }>, depth: number): Promise<void> => {
      for (const item of items) {
        const title = item.title?.replace(/\s+/g, " ").trim();
        const page = await destinationPage(document, item.dest);
        if (title && page) bookmarks.push({ title, page, depth });
        if (Array.isArray(item.items)) await walk(item.items as Array<{ title?: string; dest?: unknown; items?: unknown[] }>, depth + 1);
      }
    };
    const outline = await document.getOutline?.();
    if (outline) await walk(outline, 1);
    const headingSignals: PdfHeadingSignal[] = [];
    for (let page = 1; page <= document.numPages; page += 1) {
      const content = await (await document.getPage(page)).getTextContent();
      const lines = textLines(content.items);
      const median = [...lines].map(line => line.size).sort((a, b) => a - b)[Math.floor(lines.length / 2)] ?? 0;
      for (const line of lines) {
        const text = line.text;
        const isolated = text.length >= 3 && text.length <= 120;
        const score = (line.size > median * 1.15 ? 0.08 : 0) + (line.bold ? 0.06 : 0) + (isolated ? 0.03 : 0);
        if (score >= 0.08) headingSignals.push({ text, page, styleScore: score });
      }
    }
    return { bookmarks, headingSignals };
  } finally { await task.destroy(); }
}
