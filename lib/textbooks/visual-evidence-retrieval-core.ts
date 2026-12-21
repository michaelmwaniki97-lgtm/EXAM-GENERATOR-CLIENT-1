import type { BookPageRange } from "./book-scope.ts";
import type { TextbookVisualEvidence } from "./visual-evidence.ts";

export type StoredTextbookVisualEvidence = TextbookVisualEvidence & { documentId: string; textbookId: string };
export type RetrievedTextbookVisualEvidence = StoredTextbookVisualEvidence & { relevanceScore: number; relevanceReason: "hierarchy_scope" | "page_scope" | "caption_or_nearby_text" };

const DEFAULT_VISUAL_LIMIT = 4;
const terms = (value: string) => [...new Set(value.toLocaleLowerCase("en").match(/[\p{L}\p{N}]{3,}/gu) ?? [])];
const overlaps = (page: number, ranges: readonly BookPageRange[]) => ranges.some(range => page >= range.pageStart && page <= range.pageEnd);
const hierarchyMatches = (item: StoredTextbookVisualEvidence, selected: readonly string[]) => {
  const ids = new Set(selected.map(id => id.trim()).filter(Boolean));
  return !ids.size || [item.hierarchy?.id, ...item.hierarchyPath.map(node => node.id)].some(id => id && ids.has(id));
};

/** Metadata-only visual ranking. Exact hierarchy/page scope always gates fuzzy text. */
export function rankTextbookVisualEvidence(input: { textbookId: string; documentId: string; query: string; pageRanges?: readonly BookPageRange[]; hierarchyIds?: readonly string[]; limit?: number }, candidates: readonly StoredTextbookVisualEvidence[]): RetrievedTextbookVisualEvidence[] {
  if (!input.textbookId || !input.documentId) return [];
  const queryTerms = terms(input.query); const ranges = input.pageRanges ?? []; const selectedHierarchy = input.hierarchyIds ?? [];
  const limit = Math.min(Math.max(input.limit ?? DEFAULT_VISUAL_LIMIT, 1), DEFAULT_VISUAL_LIMIT);
  return candidates.flatMap(item => {
    if (item.textbookId !== input.textbookId || item.documentId !== input.documentId) return [];
    if (ranges.length && !overlaps(item.page, ranges)) return [];
    if (selectedHierarchy.some(id => id.trim()) && !hierarchyMatches(item, selectedHierarchy)) return [];
    const metadata = [item.caption?.text ?? "", ...item.nearbyText.map(block => block.text)].join(" ").toLocaleLowerCase("en");
    const matches = queryTerms.filter(term => metadata.includes(term)).length;
    const hierarchyScoped = selectedHierarchy.some(id => id.trim()); const pageScoped = ranges.length > 0;
    if (!hierarchyScoped && !pageScoped && (!queryTerms.length || !matches)) return [];
    const relevanceReason: RetrievedTextbookVisualEvidence["relevanceReason"] = hierarchyScoped ? "hierarchy_scope" : pageScoped ? "page_scope" : "caption_or_nearby_text";
    return [{ ...item, relevanceScore: (hierarchyScoped ? 100 : pageScoped ? 80 : 0) + matches, relevanceReason }];
  }).sort((left, right) => right.relevanceScore - left.relevanceScore || left.page - right.page || left.visualRegionId.localeCompare(right.visualRegionId)).slice(0, limit);
}
