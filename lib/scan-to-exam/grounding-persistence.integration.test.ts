import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";

test("reviewed scan persists through the full generation RPC while forged scope, hash, selection, and revision fail", async context => {
  const connection = process.env.LOCAL_DATABASE_ADMIN_URL;
  if (!connection) return context.skip("Requires the explicit loopback development database URL.");
  const target = new URL(connection);
  assert.equal(target.hostname, "127.0.0.1");
  assert.match(target.pathname, /_test$/);
  const client = new pg.Client({ connectionString: connection });
  await client.connect();
  try {
    await client.query("begin");
    const source = (await client.query<{ session_id: string; teacher_id: string; revision: number; evidence_sha256: string; future_context: { gradeId: string; subjectId: string }; evidence: { pages: { pageVersionId: string; position: number; text: string }[]; selections: { id: string; type: string; pageVersionId: string }[] } }>("select s.id session_id,s.teacher_id,s.future_context,r.revision,r.evidence_sha256,r.evidence from public.teacher_scan_sessions s join public.teacher_scan_evidence_revisions r on r.session_id=s.id and r.revision=s.reviewed_revision where s.title in ('Local rich mathematics scan fixture','Reliability Legacy Scan 20261026') and s.status='reviewed' order by r.created_at desc limit 1")).rows[0];
    if (!source) return context.skip("The browser-created reviewed local fixture is unavailable.");
    const selection = source.evidence.selections.find(item => item.type === "whole_page" || item.type === "text_span");
    assert.ok(selection);
    const page = source.evidence.pages.find(item => item.pageVersionId === selection.pageVersionId);
    assert.ok(page);
    const manifest = { version: 1, textbookId: "teacher_scan", scope: { topicIds: ["00000000-0000-4000-8000-000000000001"], description: "", exclusions: "", confirmed: true }, sources: [{ kind: "teacher_scan", documentId: source.session_id, revision: source.revision, sha256: source.evidence_sha256, embeddingIdentity: "teacher_scan", chunks: [{ id: `scan:${page.pageVersionId}:0-${page.text.length}`, topicId: "teacher_scan", pageStart: page.position + 1, pageEnd: page.position + 1 }] }] };
    const persist = async (candidate: typeof manifest) => {
      const key = randomUUID();
      const claim = (await client.query<{ outcome: string; reservation_id: string }>("select outcome,reservation_id from public.claim_ai_generation($1::uuid,$2::uuid)", [source.teacher_id, key])).rows[0];
      assert.equal(claim.outcome, "acquired");
      return client.query("select public.persist_generated_exam_and_complete_ai_operation($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::uuid,'Quiz',20,30,'medium','Term 1',2026,$6::jsonb,$7::jsonb)", [source.teacher_id, claim.reservation_id, key, source.future_context.subjectId, source.future_context.gradeId, JSON.stringify({ instructions: "Answer all questions.", sections: [], meta: { client1Grounding: candidate } }), JSON.stringify({ entries: [] })]);
    };
    const cases: Array<[string, typeof manifest, string | null]> = [
      ["valid", manifest, null],
      ["legacy selection reference", { ...manifest, sources: [{ ...manifest.sources[0], chunks: [{ ...manifest.sources[0].chunks[0], id: `scan:${selection.id}` }] }] }, null],
      ["scope", { ...manifest, scope: { ...manifest.scope, topicIds: [randomUUID()] } }, "invalid_scan_scope"],
      ["hash", { ...manifest, sources: [{ ...manifest.sources[0], sha256: "0".repeat(64) }] }, "teacher_scan_grounding_unavailable"],
      ["selection", { ...manifest, sources: [{ ...manifest.sources[0], chunks: [{ ...manifest.sources[0].chunks[0], id: `scan:${randomUUID()}` }] }] }, "scan_chunk_unavailable"],
      ["range", { ...manifest, sources: [{ ...manifest.sources[0], chunks: [{ ...manifest.sources[0].chunks[0], id: `scan:${page.pageVersionId}:0-${page.text.length + 1}` }] }] }, "scan_chunk_unavailable"],
      ["revision", { ...manifest, sources: [{ ...manifest.sources[0], revision: source.revision + 1 }] }, "teacher_scan_grounding_unavailable"],
    ];
    for (const [name, candidate, expectedError] of cases) {
      await client.query("savepoint scan_case");
      try {
        if (expectedError) await assert.rejects(persist(candidate), error => error instanceof Error && error.message === expectedError, name);
        else assert.equal((await persist(candidate)).rowCount, 1);
      } finally {
        await client.query("rollback to savepoint scan_case");
      }
    }
  } finally {
    await client.query("rollback");
    await client.end();
  }
});

test("scan persistence rejects a range crossing excluded reviewed text", async context => {
  const connection = process.env.LOCAL_DATABASE_ADMIN_URL;
  if (!connection) return context.skip("Requires the explicit loopback test database URL.");
  const target = new URL(connection);
  assert.equal(target.hostname, "127.0.0.1");
  assert.match(target.pathname, /_test$/);
  const client = new pg.Client({ connectionString: connection });
  await client.connect();
  try {
    const version = randomUUID();
    const snapshot = {
      pages: [{ pageVersionId: version, position: 0, extractionStatus: "corrected", text: "Allowed PRIVATE Allowed" }],
      selections: [
        { id: randomUUID(), type: "whole_page", pageVersionId: version },
        { id: randomUUID(), type: "exclude_text_span", pageVersionId: version, textStart: 8, textEnd: 15 },
      ],
    };
    const available = async (start: number, end: number) => {
      const result = await client.query<{ allowed: boolean }>("select public.reviewed_scan_chunk_available($1::jsonb,$2::jsonb) allowed", [JSON.stringify(snapshot), JSON.stringify({ id: `scan:${version}:${start}-${end}`, topicId: "teacher_scan", pageStart: 1, pageEnd: 1 })]);
      return result.rows[0].allowed;
    };
    assert.equal(await available(0, 8), true);
    assert.equal(await available(15, 23), true);
    assert.equal(await available(0, 23), false);
    assert.equal(await available(8, 15), false);
    const unicodeSnapshot = {
      pages: [{ pageVersionId: version, position: 0, extractionStatus: "corrected", text: "A😀B" }],
      selections: [{ id: randomUUID(), type: "whole_page", pageVersionId: version }],
    };
    const unicode = await client.query<{ allowed: boolean }>("select public.reviewed_scan_chunk_available($1::jsonb,$2::jsonb) allowed", [JSON.stringify(unicodeSnapshot), JSON.stringify({ id: `scan:${version}:0-4`, topicId: "teacher_scan", pageStart: 1, pageEnd: 1 })]);
    assert.equal(unicode.rows[0].allowed, true);
  } finally {
    await client.end();
  }
});
