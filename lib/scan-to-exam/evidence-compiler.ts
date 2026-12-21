import type { Evidence } from "../grounding/core.ts";
import type { ScanSession } from "./contracts.ts";
import { MAX_SCAN_EVIDENCE_CHARACTERS } from "./config.ts";

type Page = { pageVersionId: string; position: number; text: string; extractionStatus?: string };
type Selection = { id: string; type: "whole_page" | "text_span" | "crop" | "exclude_page" | "exclude_text_span"; pageVersionId?: string; textStart?: number; textEnd?: number; cropId?: string; cropMode?: "exact" | "reference" | "exclude" };
export type ScanVisualEvidence = { cropId: string; pageId: string; pageVersionId: string; page: number; bounds: { x: number; y: number; width: number; height: number }; name: string; instructions: string };
export type ScanEvidenceSnapshot = { version: 3; source: "teacher_scan"; sessionId: string; assessmentInstructions: string; pages: Page[]; selections: Selection[]; visualGenerationAuthorized?: boolean; crops?: ScanVisualEvidence[] };
type Range = { start: number; end: number };

export function snapshotScanEvidence(session: ScanSession, visualGenerationAuthorized = false): ScanEvidenceSnapshot {
  if (session.selections.some(s => s.stale)) throw new Error("A selected page changed. Remove stale selections and select its current version before confirming.");
  return {
    version: 3, source: "teacher_scan", sessionId: session.id,
    assessmentInstructions: session.assessmentInstructions,
    pages: session.pages.map(p => ({ pageVersionId: p.versionId, position: p.position, text: p.correctedText, extractionStatus: p.extractionStatus })),
    selections: session.selections.map(s => ({ id: s.id, type: s.type, pageVersionId: s.pageVersionId, textStart: s.textStart, textEnd: s.textEnd, cropId: s.cropId, cropMode: s.cropMode })),
    ...(visualGenerationAuthorized ? { visualGenerationAuthorized: true, crops: session.crops.map(crop => ({ cropId: crop.id, pageId: crop.pageId, pageVersionId: crop.pageVersionId, page: (session.pages.find(page => page.id === crop.pageId)?.position ?? -1) + 1, bounds: { ...crop.bounds }, name: crop.name, instructions: crop.instructions })) } : {}),
  };
}

function record(value: unknown): value is Record<string, unknown> { return !!value && typeof value === "object" && !Array.isArray(value); }
function range(start: number, end: number, length: number): Range {
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start || end > length) throw new Error("A selected text span is outside its reviewed page. Reselect the passage and confirm again.");
  return { start, end };
}
function union(ranges: Range[]): Range[] {
  const merged: Range[] = [];
  for (const item of ranges.sort((a, b) => a.start - b.start || a.end - b.end)) {
    const last = merged.at(-1);
    if (last && item.start <= last.end) last.end = Math.max(last.end, item.end);
    else merged.push({ ...item });
  }
  return merged;
}
function subtract(included: Range[], excluded: Range[]): Range[] {
  const result: Range[] = [];
  for (const item of included) {
    let cursor = item.start;
    for (const block of excluded) {
      if (block.end <= cursor || block.start >= item.end) continue;
      if (block.start > cursor) result.push({ start: cursor, end: block.start });
      cursor = Math.max(cursor, block.end);
      if (cursor >= item.end) break;
    }
    if (cursor < item.end) result.push({ start: cursor, end: item.end });
  }
  return result;
}

export function parseScanEvidenceSnapshot(value: unknown): ScanEvidenceSnapshot {
  if (!record(value) || value.version !== 3 || value.source !== "teacher_scan" || typeof value.sessionId !== "string" || typeof value.assessmentInstructions !== "string" || !Array.isArray(value.pages) || !Array.isArray(value.selections)) {
    throw new Error("This scan revision needs reconfirmation before text-based generation.");
  }
  for (const p of value.pages) if (!record(p) || typeof p.pageVersionId !== "string" || !Number.isInteger(p.position) || (p.position as number) < 0 || typeof p.text !== "string" || typeof p.extractionStatus !== "string") throw new Error("Confirmed scan page is invalid. Review and confirm the session again.");
  for (const s of value.selections) if (!record(s) || typeof s.id !== "string" || !["whole_page", "text_span", "crop", "exclude_page", "exclude_text_span"].includes(String(s.type))) throw new Error("Confirmed scan selection is invalid. Review and confirm the session again.");
  if (value.visualGenerationAuthorized !== undefined && value.visualGenerationAuthorized !== true) throw new Error("Confirmed visual authorization is invalid. Review and confirm the session again.");
  if (value.visualGenerationAuthorized && (!Array.isArray(value.crops) || value.crops.some(crop => !record(crop) || typeof crop.cropId !== "string" || typeof crop.pageVersionId !== "string" || typeof crop.pageId !== "string" || !Number.isInteger(crop.page) || typeof crop.name !== "string" || typeof crop.instructions !== "string" || !record(crop.bounds)))) throw new Error("Confirmed scan crops are invalid. Review and confirm the session again.");
  return value as ScanEvidenceSnapshot;
}

export function compileScanVisualEvidence(snapshot: ScanEvidenceSnapshot, sessionId: string): ScanVisualEvidence[] {
  if (snapshot.sessionId !== sessionId) throw new Error("Confirmed scan visuals belong to a different session.");
  if (!snapshot.visualGenerationAuthorized) return [];
  const pages = new Map(snapshot.pages.map(page => [page.pageVersionId, page]));
  const crops = new Map((snapshot.crops ?? []).map(crop => [crop.cropId, crop]));
  if (crops.size !== snapshot.crops?.length) throw new Error("Confirmed scan has duplicate crop identities.");
  const excludedPages = new Set(snapshot.selections.filter(item => item.type === "exclude_page").map(item => item.pageVersionId));
  const excludedCrops = new Set(snapshot.selections.filter(item => item.type === "crop" && item.cropMode === "exclude").map(item => item.cropId));
  const result: ScanVisualEvidence[] = [];
  for (const selection of snapshot.selections.filter(item => item.type === "crop" && item.cropMode === "exact")) {
    const crop = crops.get(selection.cropId ?? "");
    const page = crop && pages.get(crop.pageVersionId);
    if (!crop || !page || crop.page !== page.position + 1) throw new Error("A selected crop is stale or unavailable. Recreate it from the current page and confirm again.");
    if (excludedPages.has(crop.pageVersionId) || excludedCrops.has(crop.cropId)) continue;
    if (!Number.isFinite(crop.bounds.x + crop.bounds.y + crop.bounds.width + crop.bounds.height) || crop.bounds.x < 0 || crop.bounds.y < 0 || crop.bounds.width <= 0 || crop.bounds.height <= 0 || crop.bounds.x + crop.bounds.width > 1 || crop.bounds.y + crop.bounds.height > 1) throw new Error("A reviewed crop is outside its pinned source page.");
    if (!result.some(item => item.cropId === crop.cropId)) result.push(crop);
  }
  return result;
}

export function compileScanTextEvidence(snapshot: ScanEvidenceSnapshot, sessionId: string, allowEmpty = false): Evidence[] {
  if (snapshot.sessionId !== sessionId) throw new Error("Confirmed scan evidence belongs to a different session.");
  const pages = new Map<string, Page>();
  for (const page of snapshot.pages) {
    if (pages.has(page.pageVersionId)) throw new Error("Confirmed scan contains a duplicate page version.");
    pages.set(page.pageVersionId, page);
  }
  for (const selection of snapshot.selections) {
    if (selection.type === "crop") continue;
    if (!selection.pageVersionId || !pages.has(selection.pageVersionId)) throw new Error("A scan selection references an unavailable page. Reopen and confirm the current source pages.");
  }
  const evidence: Evidence[] = [];
  for (const page of [...pages.values()].sort((a, b) => a.position - b.position)) {
    const choices = snapshot.selections.filter(s => s.pageVersionId === page.pageVersionId && s.type !== "crop");
    const include = choices.filter(s => s.type === "whole_page" || s.type === "text_span");
    if (!include.length || choices.some(s => s.type === "exclude_page")) continue;
    if (page.extractionStatus !== "corrected" || !page.text.trim()) throw new Error(`Page ${page.position + 1} needs nonempty teacher-reviewed text. Save its correction and confirm again.`);
    const selected = union(include.map(s => s.type === "whole_page" ? { start: 0, end: page.text.length } : range(s.textStart!, s.textEnd!, page.text.length)));
    const excluded = union(choices.filter(s => s.type === "exclude_text_span").map(s => range(s.textStart!, s.textEnd!, page.text.length)));
    for (const span of subtract(selected, excluded)) {
      const text = page.text.slice(span.start, span.end).trim();
      if (text) evidence.push({ chunkId: `scan:${page.pageVersionId}:${span.start}-${span.end}`, documentId: sessionId, topicId: "teacher_scan", pageStart: page.position + 1, pageEnd: page.position + 1, text });
    }
  }
  if (!evidence.length && !allowEmpty) throw new Error("No approved text remains after exclusions. Select and approve page text, then confirm again. Crops alone require an authorized image-capable generation path.");
  if (evidence.reduce((total, item) => total + item.text.length, 0) > MAX_SCAN_EVIDENCE_CHARACTERS) throw new Error("Selected scan text is too large for one exam. Select fewer passages and confirm again.");
  return evidence;
}
