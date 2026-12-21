import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

import { closePostgresPool, queryRows, withAuthenticatedTransaction, withTrustedTransaction } from "../db/postgres-client.ts";
import { ScanRepository } from "./repository.ts";

const OWNER_USER = "00000000-0000-4000-8000-000000000006";
const OTHER_USER = "00000000-0000-4000-8000-000000000001";
const SCAN_TABLES = [
  "teacher_scan_sessions",
  "teacher_scan_pages",
  "teacher_scan_page_versions",
  "teacher_scan_crops",
  "teacher_scan_evidence_revisions",
  "teacher_scan_evidence_selections",
] as const;

test("authenticated scan reads are owner-scoped and repository reads cannot cross teachers", async (context) => {
  context.after(closePostgresPool);
  const [ownerTeacher, otherTeacher] = await withTrustedTransaction(async (client) => Promise.all([
    queryRows<{ id: string }>(client, "select id from public.teachers where user_id=$1::uuid", [OWNER_USER]),
    queryRows<{ id: string }>(client, "select id from public.teachers where user_id=$1::uuid", [OTHER_USER]),
  ]));
  assert.ok(ownerTeacher[0] && otherTeacher[0] && ownerTeacher[0].id !== otherTeacher[0].id);

  const sessionId = randomUUID();
  const pageId = randomUUID();
  const originalVersionId = randomUUID();
  const storageKey = `teacher-scans/${ownerTeacher[0].id}/${sessionId}/${pageId}/original.png`;
  await withTrustedTransaction((client) => client.query(
    "insert into public.teacher_scan_sessions(id,teacher_id,title,permission_confirmed,future_context) values($1,$2,$3,true,$4::jsonb)",
    [sessionId, ownerTeacher[0].id, "RLS verification fixture", JSON.stringify({ gradeId: "00000000-0000-4000-8000-000000000008", subjectId: "00000000-0000-4000-8000-000000000001" })],
  ));
  await withTrustedTransaction(async (client) => {
    await client.query(
      "insert into public.teacher_scan_pages(id,session_id,teacher_id,position) values($1,$2,$3,0)",
      [pageId, sessionId, ownerTeacher[0].id],
    );
    await client.query(
      "insert into public.teacher_scan_page_versions(id,page_id,session_id,teacher_id,version,storage_key,original_filename,mime_type,byte_size,content_sha256,corrected_text,extraction_status) values($1,$2,$3,$4,1,$5,'fixture.png','image/png',1,$6,'original transcription','corrected')",
      [originalVersionId, pageId, sessionId, ownerTeacher[0].id, storageKey, "a".repeat(64)],
    );
  });
  context.after(() => withTrustedTransaction((client) => client.query("delete from public.teacher_scan_sessions where id=$1", [sessionId])));

  for (const table of SCAN_TABLES) {
    const own = await withAuthenticatedTransaction(OWNER_USER, (client) => client.query(`select count(*)::int as count from public.${table}`));
    assert.ok(own.rows[0].count >= 0, `${table} is readable by authenticated owner`);
  }

  const ownDirect = await withAuthenticatedTransaction(OWNER_USER, (client) => queryRows<{ id: string }>(client, "select id from public.teacher_scan_sessions where id=$1::uuid", [sessionId]));
  const crossDirect = await withAuthenticatedTransaction(OTHER_USER, (client) => queryRows<{ id: string }>(client, "select id from public.teacher_scan_sessions where id=$1::uuid", [sessionId]));
  assert.equal(ownDirect.length, 1);
  assert.equal(crossDirect.length, 0);

  const ownRepository = await new ScanRepository(OWNER_USER, ownerTeacher[0].id).list();
  const crossRepository = await new ScanRepository(OTHER_USER, ownerTeacher[0].id).list();
  assert.ok(ownRepository.some((session) => session.id === sessionId));
  assert.equal(ownRepository.find((session) => session.id === sessionId)?.subjectId, "00000000-0000-4000-8000-000000000001");
  assert.ok(!crossRepository.some((session) => session.id === sessionId));

  const ownerRepository = new ScanRepository(OWNER_USER, ownerTeacher[0].id);
  await ownerRepository.addSelection({
    sessionId,
    type: "whole_page",
    pageId,
    pageVersionId: originalVersionId,
    instructions: "",
  });
  await assert.rejects(
    () => new ScanRepository(OTHER_USER, otherTeacher[0].id).addSelection({
      sessionId,
      type: "whole_page",
      pageId,
      pageVersionId: originalVersionId,
      instructions: "",
    }),
    /Scan session not found/,
  );
  await assert.rejects(
    () => ownerRepository.addSelection({
      sessionId: randomUUID(),
      type: "whole_page",
      pageId,
      pageVersionId: originalVersionId,
      instructions: "",
    }),
    /Scan session not found/,
  );

  await ownerRepository.clonePage(sessionId, pageId, {
    corrected_text: "revised transcription",
    extraction_status: "corrected",
  });
  const versions = await withTrustedTransaction((client) => queryRows<{ version: number; storage_key: string; corrected_text: string | null }>(client,
    "select version,storage_key,corrected_text from public.teacher_scan_page_versions where page_id=$1 order by version",
    [pageId],
  ));
  assert.deepEqual(versions, [
    { version: 1, storage_key: storageKey, corrected_text: "original transcription" },
    { version: 2, storage_key: storageKey, corrected_text: "revised transcription" },
  ]);
});
