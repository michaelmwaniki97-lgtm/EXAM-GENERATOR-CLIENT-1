import "server-only";
import { getTrustedRpcDatabase } from "@/lib/db";
import { embedTexts } from "./embeddings";
import { retrieveTextbookContextCore, type RetrieveTextbookContextInput, type RetrievedTextbookChunk } from "./retrieval-core";
import { retrieveTextbookVisualEvidence } from "./visual-evidence-retrieval";
import { withTrustedTransaction } from "../db/postgres-client";
import { allowDevelopmentTextbooks } from "./publication-policy";
export { buildCurriculumRetrievalQuery } from "./retrieval-core";
export type { RetrieveTextbookContextInput, RetrievedTextbookChunk, RetrieveTextbookEvidenceInput, TextbookRetrievalEvidence } from "./retrieval-core";

async function match(input: RetrieveTextbookContextInput, embedding: number[], limit: number): Promise<RetrievedTextbookChunk[]> {
  try {
    // The legacy matching RPC checks processing status but not publication.
    // Pin it to one authorized document before any chunk search.
    const documentId = await withTrustedTransaction(async client => {
      const result = await client.query<{ id: string }>(
        `select id from public.textbook_documents
         where textbook_id=$1::uuid and processing_status='ready'
           and (client1_authorized or $3)
           and ($2::uuid is null or id=$2::uuid)
         order by processed_at desc limit 1`,
        [input.textbookId, input.documentId ?? null, allowDevelopmentTextbooks()],
      );
      return result.rows[0]?.id;
    });
    if (!documentId) return [];
    const data = await getTrustedRpcDatabase().matchTextbookChunks({ textbookId: input.textbookId, queryEmbedding: embedding, limit, documentId });
    return data.map((row) => ({ chunkId: String(row.chunk_id), documentId: String(row.document_id), textbookId: String(row.textbook_id), pageStart: Number(row.page_start), pageEnd: Number(row.page_end), text: String(row.text), relevanceScore: Number(row.relevance_score) }));
  } catch {
    throw new Error("Textbook retrieval is temporarily unavailable.");
  }
}
export async function retrieveTextbookContext(input: RetrieveTextbookContextInput): Promise<RetrievedTextbookChunk[]> {
  return retrieveTextbookContextCore(input, { embedQuery: async (query) => (await embedTexts([query], "query"))[0], match });
}
export async function retrieveTextbookEvidenceContext(input: import("./retrieval-core").RetrieveTextbookEvidenceInput): Promise<import("./retrieval-core").TextbookRetrievalEvidence> {
  const { retrieveTextbookEvidenceCore } = await import("./retrieval-core");
  return retrieveTextbookEvidenceCore(input, { embedQuery: async query => (await embedTexts([query], "query"))[0], match, matchVisuals: retrieveTextbookVisualEvidence });
}
