import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { closePostgresPool, queryRows, withTrustedTransaction } from "../db/postgres-client.ts";
import { persistTextbookVisualEvidence } from "./visual-evidence-postgres.ts";
import { linkTextbookVisualEvidence } from "./visual-evidence.ts";
import type { TextbookVisualRegion } from "./pdf-core.ts";

const region = (id: string): TextbookVisualRegion => ({ id, page: 495, bounds: { x: 188, y: 399, width: 236, height: 138 }, sourceType: "vector_drawing", extractionMethod: "pdfjs_operator_list", pageDimensions: { width: 595, height: 842 }, captionCandidates: [{ id: "caption", text: "Displacement-Time Graph", bounds: { x: 200, y: 540, width: 150, height: 12 }, direction: "above", distance: 3, confidence: 0.55, evidence: ["nearby layout"] }], nearbyText: [], hierarchy: { id: "displacement-time-graphs", name: "Displacement-Time Graphs", depth: 3, pageStart: 492, pageEnd: 501 }, panelEvidence: { nearbyRegionIds: [] } });

test("PostgreSQL visual evidence is document-scoped and idempotent", async (context) => {
  const textbookId = randomUUID(), documentId = randomUUID(), otherTextbookId = randomUUID(), otherDocumentId = randomUUID();
  context.after(async () => { try { await withTrustedTransaction(async client => { await client.query("delete from public.textbook_documents where id = any($1::uuid[])", [[documentId, otherDocumentId]]); await client.query("delete from public.textbooks where id = any($1::uuid[])", [[textbookId, otherTextbookId]]); }); } finally { await closePostgresPool(); } });
  const curriculum = await withTrustedTransaction(async client => (await queryRows<{ subject_id: string; grade_id: string; uploaded_by: string }>(client, "select (select id from public.subjects order by created_at limit 1)::text as subject_id, (select id from public.grades order by created_at limit 1)::text as grade_id, (select id from auth.users order by created_at limit 1)::text as uploaded_by", []))[0]);
  assert.ok(curriculum);
  await withTrustedTransaction(async client => {
    for (const [textbook, document] of [[textbookId, documentId], [otherTextbookId, otherDocumentId]]) {
      await client.query("insert into public.textbooks (id,name,subject_id,grade_id) values ($1::uuid,$2,$3::uuid,$4::uuid)", [textbook, `Visual evidence ${textbook}`, curriculum.subject_id, curriculum.grade_id]);
      await client.query(`insert into public.textbook_documents (id,textbook_id,storage_path,original_filename,mime_type,file_size,content_sha256,source_type,authorization_acknowledged,uploaded_by)
        values ($1::uuid,$2::uuid,$3,$4,'application/pdf',10,$5,'school_supplied',true,$6::uuid)`, [document, textbook, `textbooks/${textbook}/${document}/fixture.pdf`, "fixture.pdf", randomUUID().replaceAll("-", "") + "a".repeat(32), curriculum.uploaded_by]);
    }
  });
  const graph = linkTextbookVisualEvidence(region("visual-graph"));
  const first = await persistTextbookVisualEvidence({ documentId, textbookId, evidence: graph });
  const duplicate = await persistTextbookVisualEvidence({ documentId, textbookId, evidence: graph });
  const second = await persistTextbookVisualEvidence({ documentId, textbookId, evidence: linkTextbookVisualEvidence(region("visual-pentagon")) });
  const other = await persistTextbookVisualEvidence({ documentId: otherDocumentId, textbookId: otherTextbookId, evidence: graph });
  assert.equal(first.created, true); assert.deepEqual(duplicate, { id: first.id, created: false }); assert.equal(second.created, true); assert.equal(other.created, true); assert.notEqual(other.id, first.id);
  const count = await withTrustedTransaction(async client => (await queryRows<{ count: number }>(client, "select count(*)::int as count from public.textbook_visual_evidence where document_id = any($1::uuid[])", [[documentId, otherDocumentId]]))[0]?.count);
  assert.equal(count, 3);
  await assert.rejects(() => persistTextbookVisualEvidence({ documentId, textbookId: otherTextbookId, evidence: graph }), /not authorized/);
});
