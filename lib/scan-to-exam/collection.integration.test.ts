import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

import { closePostgresPool, withTrustedTransaction } from "../db/postgres-client.ts";
import { snapshotScanEvidence } from "./evidence-compiler.ts";
import { MAX_SCAN_IMAGES } from "./config.ts";
import { ScanRepository } from "./repository.ts";
import { cropKey } from "./storage.ts";

const OWNER_USER = "00000000-0000-4000-8000-000000000006";
const OTHER_USER = "00000000-0000-4000-8000-000000000001";

test("a collection persists 1, 10, and 30 pictures and safely edits after reopening", async context => {
  context.after(closePostgresPool);
  const teachers = await withTrustedTransaction(client => client.query<{ id: string; user_id: string }>(
    "select id,user_id from public.teachers where user_id=any($1::uuid[])", [[OWNER_USER, OTHER_USER]],
  ));
  const ownerId = teachers.rows.find(row => row.user_id === OWNER_USER)?.id;
  const otherId = teachers.rows.find(row => row.user_id === OTHER_USER)?.id;
  assert.ok(ownerId && otherId);
  const owner = new ScanRepository(OWNER_USER, ownerId);
  const other = new ScanRepository(OTHER_USER, otherId);
  const sessionId = await owner.create("Thirty picture collection fixture", true);
  const draftId = randomUUID();
  context.after(async () => withTrustedTransaction(async client => {
    await client.query("delete from public.teacher_exam_section_drafts where id=$1", [draftId]);
    await client.query("delete from public.teacher_scan_sessions where id=$1", [sessionId]);
  }));

  const ids: string[] = [];
  const append = async (index: number) => {
    const pageId = randomUUID();
    ids.push(pageId);
    await owner.appendPage({ sessionId, pageId, versionId: randomUUID(), key: `teacher-scans/${ownerId}/${sessionId}/pages/${pageId}/v1.png`, filename: `picture-${index}.png`, mime: "image/png", size: 1, sha: "a".repeat(64) });
  };
  await append(1);
  assert.equal((await owner.session(sessionId)).pages.length, 1);
  const cropSource = await owner.currentPage(sessionId, ids[0]);
  const expectedCropId = randomUUID();
  const cropInput = {
    id: expectedCropId,
    sessionId,
    pageId: ids[0],
    pageVersionId: cropSource.id,
    name: "Diagram detail",
    instructions: "Use this diagram as evidence",
    bounds: { x: 0.1, y: 0.2, width: 0.5, height: 0.4 },
    key: cropKey(ownerId, sessionId, expectedCropId),
    size: 128,
    sha: "b".repeat(64),
  };
  await assert.rejects(() => owner.createCrop({ ...cropInput, key: cropKey(ownerId, sessionId, randomUUID()) }), /Crop storage key does not match/);
  await assert.rejects(() => owner.createCrop({ ...cropInput, key: cropKey(otherId, sessionId, expectedCropId) }), /Crop storage key does not match/);
  assert.equal((await owner.session(sessionId)).crops.length, 0);
  const cropId = await owner.createCrop({
    ...cropInput,
  });
  assert.equal(cropId, expectedCropId);
  assert.equal((await owner.crop(sessionId, cropId)).storage_key, cropInput.key);
  assert.ok((await new ScanRepository(OWNER_USER, ownerId).session(sessionId)).crops.some(crop => crop.id === cropId));
  assert.equal((await owner.crop(sessionId, cropId)).mime_type, "image/png");
  await assert.rejects(() => other.crop(sessionId, cropId), /Scan crop not found/);
  for (let index = 2; index <= 5; index++) await append(index);
  const reopened = new ScanRepository(OWNER_USER, ownerId);
  assert.equal((await reopened.session(sessionId)).pages.length, 5);
  for (let index = 6; index <= 10; index++) await append(index);
  assert.equal((await reopened.session(sessionId)).pages.length, 10);
  const teaching = await withTrustedTransaction(client => client.query<{ grade_id: string; subject_id: string }>(
    "select grade_id,subject_id from public.strands where is_active=true order by id limit 1",
  ));
  assert.ok(teaching.rows[0]);
  // Model the persisted classification of a legacy unclassified collection;
  // the action's catalog lookup needs a Next request scope unavailable here.
  await withTrustedTransaction(client => client.query(
    "update public.teacher_scan_sessions set future_context=$2::jsonb,status='draft',reviewed_revision=null where id=$1",
    [sessionId, JSON.stringify({ gradeId: teaching.rows[0].grade_id, subjectId: teaching.rows[0].subject_id })],
  ));
  const classified = await reopened.session(sessionId);
  assert.equal(classified.gradeId, teaching.rows[0].grade_id);
  assert.equal(classified.subjectId, teaching.rows[0].subject_id);
  assert.equal(classified.reviewedRevision, null);
  for (let index = 11; index <= MAX_SCAN_IMAGES; index++) await append(index);
  assert.equal((await reopened.session(sessionId)).pages.length, 30);
  await assert.rejects(() => append(31), /up to 30 pictures/);
  await assert.rejects(() => reopened.assertUploadCapacity(sessionId, 1, 1), /up to 30 pictures/);
  await assert.rejects(() => reopened.assertUploadCapacity(sessionId, 0, 301 * 1024 * 1024), /private storage limit/);
  await assert.rejects(() => reopened.appendPage({ sessionId, pageId: randomUUID(), versionId: randomUUID(), key: "invalid", filename: "huge.png", mime: "image/png", size: 5 * 1024 * 1024 + 1, sha: "a".repeat(64) }), /Picture size is invalid/);
  assert.ok(!(await other.list()).some(session => session.id === sessionId));
  await assert.rejects(() => other.removePage(sessionId, ids[0]), /Scan session not found/);

  await reopened.move(sessionId, ids[9], -1);
  assert.equal((await reopened.session(sessionId)).pages[8].id, ids[9]);
  const first = await reopened.currentPage(sessionId, ids[0]);
  await reopened.clonePage(sessionId, ids[0], { corrected_text: "Teacher-reviewed source", extraction_status: "corrected" });
  const corrected = await reopened.currentPage(sessionId, ids[0]);
  assert.equal(corrected.version, 2);
  await reopened.addSelection({ sessionId, type: "whole_page", pageId: ids[0], pageVersionId: corrected.id, instructions: "" });
  await reopened.review(sessionId, snapshotScanEvidence(await reopened.session(sessionId)), "b".repeat(64));
  assert.equal((await reopened.session(sessionId)).status, "reviewed");
  await reopened.archive(sessionId);
  assert.ok((await reopened.listArchived()).some(session => session.id === sessionId));
  await reopened.restore(sessionId);
  assert.equal((await reopened.session(sessionId)).status, "reviewed");

  await withTrustedTransaction(client => client.query(
    "insert into public.teacher_exam_section_drafts(id,teacher_id,content) values($1,$2,$3::jsonb)",
    [draftId, ownerId, JSON.stringify({ sourceMode: "teacher_scan", scanSessionId: sessionId, sectionSourceAssignments: [{ sectionId: "one" }] })],
  ));
  await assert.rejects(() => reopened.removePage(sessionId, ids[0]), /used by a saved exam or plan/);
  const replacementKey = `teacher-scans/${ownerId}/${sessionId}/pages/${ids[0]}/v3.png`;
  await reopened.clonePage(sessionId, ids[0], { storage_key: replacementKey, original_filename: "clear.png", size: 2, sha: "c".repeat(64), corrected_text: "", extraction_status: "uploaded", resetExtraction: true });
  const changed = await reopened.session(sessionId);
  assert.equal(changed.status, "draft");
  assert.equal(changed.reviewedRevision, null);
  assert.equal(changed.pages.find(page => page.id === ids[0])?.version, 3);
  const history = await withTrustedTransaction(client => client.query<{ id: string }>(
    "select id from public.teacher_scan_page_versions where page_id=$1 order by version", [ids[0]],
  ));
  assert.deepEqual(history.rows.map(row => row.id).slice(0, 2), [first.id, corrected.id]);
  const revisions = await withTrustedTransaction(client => client.query<{ revision: number }>(
    "select revision from public.teacher_scan_evidence_revisions where session_id=$1", [sessionId],
  ));
  assert.deepEqual(revisions.rows.map(row => row.revision), [1]);
  await withTrustedTransaction(client => client.query("delete from public.teacher_exam_section_drafts where id=$1", [draftId]));
  await reopened.removePage(sessionId, ids[0]);
  assert.equal((await reopened.session(sessionId)).pages.length, 29);
  const retained = await withTrustedTransaction(client => client.query("select id from public.teacher_scan_page_versions where page_id=$1", [ids[0]]));
  assert.equal(retained.rowCount, 3);
  await append(32);
  assert.equal((await reopened.session(sessionId)).pages.length, 30);
});
