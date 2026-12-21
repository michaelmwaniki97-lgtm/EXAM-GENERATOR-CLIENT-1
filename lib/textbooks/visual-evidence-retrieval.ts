import "server-only";

import { queryRows, withTrustedTransaction } from "../db/postgres-client.ts";
import type { BookPageRange } from "./book-scope.ts";
import { rankTextbookVisualEvidence, type RetrievedTextbookVisualEvidence, type StoredTextbookVisualEvidence } from "./visual-evidence-retrieval-core.ts";
import type { TextbookVisualEvidence } from "./visual-evidence.ts";
import { allowDevelopmentTextbooks } from "./publication-policy.ts";

type VisualEvidenceRow = {
  document_id: string; textbook_id: string; visual_region_id: string; page_number: number;
  bounds: TextbookVisualEvidence["bounds"]; source_type: TextbookVisualEvidence["sourceType"]; extraction_method: TextbookVisualEvidence["extractionMethod"];
  caption_evidence: TextbookVisualEvidence["caption"] | null; nearby_text_evidence: TextbookVisualEvidence["nearbyText"];
  hierarchy_node: TextbookVisualEvidence["hierarchy"] | null; hierarchy_path: TextbookVisualEvidence["hierarchyPath"];
  hierarchy_page_range: TextbookVisualEvidence["hierarchyPageRange"] | null; confidence: TextbookVisualEvidence["confidence"]; evidence: TextbookVisualEvidence["evidence"];
};

/** Reads only persisted metadata from one ready, authorized textbook document. */
export async function retrieveTextbookVisualEvidence(input: { textbookId: string; documentId: string; query: string; pageRanges?: readonly BookPageRange[]; hierarchyIds?: readonly string[]; limit?: number }): Promise<RetrievedTextbookVisualEvidence[]> {
  const rows = await withTrustedTransaction(client => queryRows<VisualEvidenceRow>(client, `
    select v.document_id,v.textbook_id,v.visual_region_id,v.page_number,v.bounds,v.source_type,v.extraction_method,
           v.caption_evidence,v.nearby_text_evidence,v.hierarchy_node,v.hierarchy_path,v.hierarchy_page_range,v.confidence,v.evidence
      from public.textbook_visual_evidence v
      join public.textbook_documents d on d.id=v.document_id and d.textbook_id=v.textbook_id
     where v.document_id=$1::uuid and v.textbook_id=$2::uuid and d.processing_status='ready'
       and (d.client1_authorized or $3)
  `, [input.documentId, input.textbookId, allowDevelopmentTextbooks()]));
  const candidates: StoredTextbookVisualEvidence[] = rows.map(row => ({ documentId: row.document_id, textbookId: row.textbook_id, visualRegionId: row.visual_region_id, page: row.page_number, bounds: row.bounds, sourceType: row.source_type, extractionMethod: row.extraction_method, ...(row.caption_evidence ? { caption: row.caption_evidence } : {}), nearbyText: row.nearby_text_evidence, ...(row.hierarchy_node ? { hierarchy: row.hierarchy_node } : {}), hierarchyPath: row.hierarchy_path, ...(row.hierarchy_page_range ? { hierarchyPageRange: row.hierarchy_page_range } : {}), confidence: row.confidence, evidence: row.evidence }));
  return rankTextbookVisualEvidence(input, candidates);
}
