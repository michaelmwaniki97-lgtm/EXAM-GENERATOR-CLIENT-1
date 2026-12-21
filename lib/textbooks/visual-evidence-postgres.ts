import "server-only";

import { queryRows, withTrustedTransaction } from "../db/postgres-client.ts";
import type { TextbookVisualEvidence } from "./visual-evidence.ts";

type PersistedVisualEvidence = { id: string; created: boolean };

function validUuid(value: string): boolean { return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(value); }
function validBounds(bounds: TextbookVisualEvidence["bounds"]): boolean { return [bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isFinite) && bounds.width > 0 && bounds.height > 0; }

function validateEvidence(evidence: TextbookVisualEvidence): void {
  if (!evidence.visualRegionId.trim() || !Number.isInteger(evidence.page) || evidence.page < 1 || !validBounds(evidence.bounds)) throw new Error("Invalid textbook visual evidence.");
  if ((evidence.hierarchyPageRange?.pageStart ?? evidence.page) > evidence.page || (evidence.hierarchyPageRange?.pageEnd ?? evidence.page) < evidence.page) throw new Error("Visual hierarchy range does not cover its page.");
}

/** Server-only, document-scoped metadata persistence. Extraction and retrieval stay separate. */
export async function persistTextbookVisualEvidence(input: { documentId: string; textbookId: string; evidence: TextbookVisualEvidence }): Promise<PersistedVisualEvidence> {
  if (!validUuid(input.documentId) || !validUuid(input.textbookId)) throw new Error("Invalid textbook document reference.");
  validateEvidence(input.evidence);
  return withTrustedTransaction(async (client) => {
    const document = await queryRows<{ id: string }>(client, "select id from public.textbook_documents where id=$1::uuid and textbook_id=$2::uuid", [input.documentId, input.textbookId]);
    if (!document[0]) throw new Error("Textbook document is not authorized for this evidence.");
    const rows = await queryRows<PersistedVisualEvidence>(client, `
      with inserted as (
        insert into public.textbook_visual_evidence (
          document_id,textbook_id,visual_region_id,page_number,bounds,source_type,extraction_method,
          caption_evidence,nearby_text_evidence,hierarchy_node,hierarchy_path,hierarchy_page_range,confidence,evidence
        ) values ($1::uuid,$2::uuid,$3,$4,$5::jsonb,$6,$7,$8::jsonb,$9::jsonb,$10::jsonb,$11::jsonb,$12::jsonb,$13::jsonb,$14::jsonb)
        on conflict (document_id,visual_region_id) do nothing
        returning id, true as created
      )
      select id, created from inserted
      union all
      select id, false as created from public.textbook_visual_evidence
      where document_id=$1::uuid and visual_region_id=$3
      limit 1`, [input.documentId, input.textbookId, input.evidence.visualRegionId, input.evidence.page,
      JSON.stringify(input.evidence.bounds), input.evidence.sourceType, input.evidence.extractionMethod,
      input.evidence.caption ? JSON.stringify(input.evidence.caption) : null, JSON.stringify(input.evidence.nearbyText),
      input.evidence.hierarchy ? JSON.stringify(input.evidence.hierarchy) : null, JSON.stringify(input.evidence.hierarchyPath),
      input.evidence.hierarchyPageRange ? JSON.stringify(input.evidence.hierarchyPageRange) : null,
      JSON.stringify(input.evidence.confidence), JSON.stringify(input.evidence.evidence)]);
    if (!rows[0]) throw new Error("Textbook visual evidence persistence failed.");
    return rows[0];
  });
}
