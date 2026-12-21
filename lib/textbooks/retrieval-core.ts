import { MAX_RAG_CONTEXT_CHARACTERS, RETRIEVAL_TOP_K } from "./constants.ts";
import type { BookPageRange } from "./book-scope.ts";
import { rankTextbookVisualEvidence, type RetrievedTextbookVisualEvidence, type StoredTextbookVisualEvidence } from "./visual-evidence-retrieval-core.ts";
const MIN_RETRIEVAL_RELEVANCE = 0.2;
export type RetrievedTextbookChunk = { chunkId: string; documentId: string; textbookId: string; pageStart: number; pageEnd: number; text: string; relevanceScore: number };
export type RetrieveTextbookContextInput = { textbookId: string; documentId?: string; curriculumIds: string[]; query: string; limit?: number };
export type RetrievalDeps = { embedQuery: (query: string) => Promise<number[]>; match: (input: RetrieveTextbookContextInput, embedding: number[], limit: number) => Promise<RetrievedTextbookChunk[]> };
export type RetrieveTextbookEvidenceInput = RetrieveTextbookContextInput & { pageRanges?: readonly BookPageRange[]; hierarchyIds?: readonly string[]; visualLimit?: number };
export type TextbookRetrievalEvidence = { chunks: RetrievedTextbookChunk[]; visuals: RetrievedTextbookVisualEvidence[] };
export type VisualRetrievalDeps = RetrievalDeps & { matchVisuals: (input: RetrieveTextbookEvidenceInput & { documentId: string }) => Promise<StoredTextbookVisualEvidence[]> };
export async function retrieveTextbookContextCore(input: RetrieveTextbookContextInput, deps: RetrievalDeps): Promise<RetrievedTextbookChunk[]> {
  if (!input.textbookId || input.curriculumIds.length === 0 || !input.query.trim()) return [];
  const limit = Math.min(Math.max(input.limit ?? RETRIEVAL_TOP_K, 1), 12);
  const rows = await deps.match(input, await deps.embedQuery(input.query), limit);
  let used = 0;
  return rows.filter((row) => {
    if (row.textbookId !== input.textbookId || (input.documentId && row.documentId !== input.documentId)) return false;
    if (!Number.isFinite(row.relevanceScore) || row.relevanceScore < MIN_RETRIEVAL_RELEVANCE) return false;
    if (!row.text.trim() || used + row.text.length > MAX_RAG_CONTEXT_CHARACTERS) return false;
    used += row.text.length; return true;
  }).slice(0, limit);
}
export async function retrieveTextbookEvidenceCore(input: RetrieveTextbookEvidenceInput, deps: VisualRetrievalDeps): Promise<TextbookRetrievalEvidence> {
  const chunks = await retrieveTextbookContextCore(input, deps);
  if (!input.textbookId || !input.documentId) return { chunks, visuals: [] };
  const visualInput = { ...input, documentId: input.documentId };
  const candidates = await deps.matchVisuals(visualInput);
  return { chunks, visuals: rankTextbookVisualEvidence(visualInput, candidates) };
}
export function buildCurriculumRetrievalQuery(input: { subjectName: string; gradeName: string; topics: { strandName: string; subStrandName: string; outcomes: string[] }[] }): string {
  return [`Subject: ${input.subjectName}`, `Class: ${input.gradeName}`, ...input.topics.map((topic) => `${topic.strandName} > ${topic.subStrandName}${topic.outcomes.length ? `: ${topic.outcomes.join("; ")}` : ""}`)].join("\n");
}
