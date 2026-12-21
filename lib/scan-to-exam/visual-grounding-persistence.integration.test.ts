import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import pg from "pg";

test("reviewed scan crops persist only with matching source, assignment, and question resource", async () => {
  const connection = process.env.LOCAL_DATABASE_ADMIN_URL;
  assert.ok(connection, "The isolated test database URL is required.");
  const target = new URL(connection);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.port, "15433");
  assert.equal(target.pathname, "/exam_generator_test");
  const client = new pg.Client({ connectionString: connection });
  await client.connect();
  try {
    await client.query("begin");
    const row = (await client.query<{ session_id: string; teacher_id: string; revision: number; evidence_sha256: string; evidence: any; crop_id: string; page_id: string; page_version_id: string; bounds: any; name: string; instructions: string; future_context: { gradeId: string; subjectId: string } }>(`
      select s.id session_id,s.teacher_id,r.revision,r.evidence_sha256,r.evidence,c.id crop_id,c.page_id,c.page_version_id,c.bounds,c.name,c.instructions,s.future_context
      from public.teacher_scan_sessions s
      join public.teacher_scan_evidence_revisions r on r.session_id=s.id and r.revision=s.reviewed_revision and r.teacher_id=s.teacher_id
      join public.teacher_scan_crops c on c.session_id=s.id and c.teacher_id=s.teacher_id and c.removed_at is null
      where s.status='reviewed' and r.evidence->>'visualGenerationAuthorized'='true'
        and c.storage_key='teacher-scans/'||s.teacher_id||'/'||s.id||'/crops/'||c.id||'.png'
        and exists (select 1 from jsonb_array_elements(r.evidence->'selections') x where x->>'cropId'=c.id::text and x->>'cropMode'='exact')
      order by r.created_at desc limit 1`)).rows[0];
    assert.ok(row, "The photographed, reviewed acceptance crop must exist on the disposable database.");
    const wrongOwner = (await client.query<{ allowed: boolean }>("select public.reviewed_scan_crop_available($1::jsonb,$2::uuid,$3::uuid,$4::uuid) allowed", [JSON.stringify(row.evidence), row.crop_id, randomUUID(), row.session_id])).rows[0];
    assert.equal(wrongOwner.allowed, false);
    const resource = { id: "source-eye", kind: "teacher_scan_visual_evidence", role: "stimulus", order: 0, scope: "question", placement: { kind: "after_stem" }, payload: { kind: "teacher_scan_visual_evidence", evidence: { sessionId: row.session_id, evidenceRevision: row.revision, cropId: row.crop_id, pageId: row.page_id, pageVersionId: row.page_version_id, bounds: row.bounds, name: row.name, instructions: row.instructions } } };
    const assignment = { sectionId: "eye-section", chunkIds: [], cropIds: [row.crop_id], questionCrops: [{ slotId: "eye-slot", cropId: row.crop_id }], instructions: "" };
    const source = { kind: "teacher_scan", documentId: row.session_id, revision: row.revision, sha256: row.evidence_sha256, embeddingIdentity: "teacher_scan", chunks: [] as Array<{ id: string; topicId: string; pageStart: number; pageEnd: number }> };
    const manifest = { version: 1, textbookId: "teacher_scan", scope: { topicIds: ["00000000-0000-4000-8000-000000000001"], description: "", exclusions: "", confirmed: true }, sources: [source], sectionAssignments: [assignment] };
    const content = { instructions: "Answer all questions.", sections: [{ id: "eye-section", title: "Eye", questions: [{ slotId: "eye-slot", text: "Identify the retina.", resources: [resource] }] }], meta: { client1Grounding: manifest } };
    const persist = async (candidate: typeof content, expected?: string) => {
      await client.query("savepoint visual_case");
      try {
        const key = randomUUID();
        const claim = (await client.query<{ outcome: string; reservation_id: string }>("select outcome,reservation_id from public.claim_ai_generation($1::uuid,$2::uuid)", [row.teacher_id, key])).rows[0];
        assert.equal(claim.outcome, "acquired");
        const action = client.query("select public.persist_generated_exam_and_complete_ai_operation($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::uuid,'Quiz',20,30,'medium','Term 1',2026,$6::jsonb,$7::jsonb)", [row.teacher_id, claim.reservation_id, key, row.future_context.subjectId, row.future_context.gradeId, JSON.stringify(candidate), JSON.stringify({ entries: [] })]);
        if (expected) await assert.rejects(action, error => error instanceof Error && error.message === expected);
        else assert.equal((await action).rowCount, 1);
      } finally { await client.query("rollback to savepoint visual_case"); }
    };
    const withManifest = (next: typeof manifest) => ({ ...content, meta: { client1Grounding: next } });
    await persist(content);
    await persist(withManifest({ ...manifest, sectionAssignments: [] }), "scan_visual_assignments_unavailable");
    await persist(withManifest({ ...manifest, sectionAssignments: [{ ...assignment, cropIds: [randomUUID()] }] }), "scan_crop_unavailable");
    await persist(withManifest({ ...manifest, sectionAssignments: [{ ...assignment, questionCrops: [{ slotId: "other-slot", cropId: row.crop_id }] }] }), "scan_visual_assignments_unavailable");
    await persist({ ...content, sections: [{ ...content.sections[0], questions: [{ ...content.sections[0].questions[0], resources: [] }] }] }, "scan_visual_resource_mismatch");
    await persist({ ...content, sections: [{ ...content.sections[0], questions: [{ ...content.sections[0].questions[0], resources: [{ ...resource, payload: { ...resource.payload, evidence: { ...resource.payload.evidence, cropId: randomUUID() } } }] }] }] }, "scan_visual_resource_mismatch");
    await persist({ ...content, sections: [{ ...content.sections[0], questions: [{ ...content.sections[0].questions[0], resources: [{ ...resource, payload: { ...resource.payload, evidence: { ...resource.payload.evidence, evidenceRevision: row.revision + 1 } } }] }] }] }, "scan_visual_resource_mismatch");
    await persist({ ...content, sections: [{ ...content.sections[0], questions: [{ ...content.sections[0].questions[0], resources: [{ ...resource, payload: { ...resource.payload, evidence: { ...resource.payload.evidence, pageVersionId: randomUUID() } } }] }] }] }, "scan_visual_resource_mismatch");
    await persist(withManifest({ ...manifest, sources: [{ ...source, sha256: "0".repeat(64) }] }), "teacher_scan_grounding_unavailable");
    await persist(withManifest({ ...manifest, sources: [{ ...source, revision: row.revision + 1 }] }), "teacher_scan_grounding_unavailable");
    await persist(withManifest({ ...manifest, sources: [{ ...source, chunks: [] }], sectionAssignments: [] }), "scan_visual_assignments_unavailable");
    await client.query("savepoint visual_tamper");
    try {
      await client.query("update public.teacher_scan_crops set storage_key=$2 where id=$1", [row.crop_id, `teacher-scans/${row.teacher_id}/${row.session_id}/crops/${randomUUID()}.png`]);
      await persist(content, "scan_crop_unavailable");
    } finally { await client.query("rollback to savepoint visual_tamper"); }
    const excluded = structuredClone(row.evidence);
    excluded.selections.push({ id: randomUUID(), type: "crop", cropId: row.crop_id, cropMode: "exclude" });
    await client.query("savepoint visual_excluded");
    try {
      await client.query("update public.teacher_scan_evidence_revisions set evidence=$2::jsonb where session_id=$1 and revision=$3", [row.session_id, JSON.stringify(excluded), row.revision]);
      await persist(content, "scan_crop_unavailable");
    } finally { await client.query("rollback to savepoint visual_excluded"); }
    const mixed = structuredClone(row.evidence);
    const page = mixed.pages.find((item: { pageVersionId: string }) => item.pageVersionId === row.page_version_id);
    assert.ok(page);
    page.text = "The human eye has a retina.";
    page.extractionStatus = "corrected";
    mixed.selections.push({ id: randomUUID(), type: "whole_page", pageVersionId: row.page_version_id });
    const mixedSha = createHash("sha256").update(JSON.stringify(mixed)).digest("hex");
    await client.query("update public.teacher_scan_evidence_revisions set evidence=$2::jsonb,evidence_sha256=$3 where session_id=$1 and revision=$4", [row.session_id, JSON.stringify(mixed), mixedSha, row.revision]);
    const chunk = { id: `scan:${row.page_version_id}:0-${page.text.length}`, topicId: "teacher_scan", pageStart: 1, pageEnd: 1 };
    const mixedManifest = { ...manifest, sources: [{ ...source, sha256: mixedSha, chunks: [chunk] }], sectionAssignments: [{ ...assignment, chunkIds: [chunk.id] }] };
    await persist(withManifest(mixedManifest));
    await persist({ ...content, sections: [{ ...content.sections[0], questions: [{ ...content.sections[0].questions[0], resources: [] }] }], meta: { client1Grounding: { ...mixedManifest, sectionAssignments: [{ sectionId: "eye-section", chunkIds: [chunk.id], instructions: "" }] } } });
    await persist(withManifest({ ...mixedManifest, sources: [{ ...mixedManifest.sources[0], chunks: [{ ...chunk, id: `scan:${randomUUID()}:0-9` }] }] }), "scan_chunk_unavailable");
    await persist(withManifest({ ...mixedManifest, sectionAssignments: [{ ...mixedManifest.sectionAssignments[0], cropIds: [randomUUID()] }] }), "scan_crop_unavailable");
    const topic = (await client.query<{ id: string }>("select ss.id from public.sub_strands ss join public.strands st on st.id=ss.strand_id where st.grade_id=$1 and st.subject_id=$2 and st.is_active limit 1", [row.future_context.gradeId, row.future_context.subjectId])).rows[0];
    assert.ok(topic, "The test curriculum context needs an active topic.");
    const textScope = { topicIds: [topic.id], description: "", exclusions: "", confirmed: true };
    await persist(withManifest({ version: 1, textbookId: randomUUID(), scope: textScope, sources: [{ kind: "textbook", documentId: randomUUID(), revision: 1, sha256: "0".repeat(64), embeddingIdentity: "test", chunks: [] }], sectionAssignments: [] } as any), "source_evidence_required");
    await persist(withManifest({ version: 1, textbookId: randomUUID(), scope: textScope, sources: [{ kind: "note", documentId: randomUUID(), revision: 1, sha256: "0".repeat(64), embeddingIdentity: "test", chunks: [] }, { kind: "textbook", documentId: randomUUID(), revision: 1, sha256: "0".repeat(64), embeddingIdentity: "test", chunks: [{ id: randomUUID(), topicId: topic.id, pageStart: 1, pageEnd: 1 }] }], sectionAssignments: [] } as any), "source_evidence_required");
  } finally {
    await client.query("rollback");
    await client.end();
  }
});
