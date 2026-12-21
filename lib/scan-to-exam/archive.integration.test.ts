import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

import { closePostgresPool, withTrustedTransaction } from "../db/postgres-client.ts";
import { MAX_ACTIVE_SCAN_SESSIONS } from "./config.ts";
import { ScanArchiveBlockedByPlanError, ScanRepository } from "./repository.ts";

const OWNER_USER = "00000000-0000-4000-8000-000000000006";
const OTHER_USER = "00000000-0000-4000-8000-000000000001";

test("archiving an owned, unreferenced scan frees a slot while preserving its data", async context => {
  context.after(closePostgresPool);
  const teachers = await withTrustedTransaction(client => client.query<{ id: string; user_id: string }>(
    "select id,user_id from public.teachers where user_id=any($1::uuid[])", [[OWNER_USER, OTHER_USER]],
  ));
  const ownerId = teachers.rows.find(row => row.user_id === OWNER_USER)?.id;
  const otherId = teachers.rows.find(row => row.user_id === OTHER_USER)?.id;
  assert.ok(ownerId && otherId);
  const owner = new ScanRepository(OWNER_USER, ownerId);
  const other = new ScanRepository(OTHER_USER, otherId);
  const initial = await owner.list();
  assert.ok(initial.length < MAX_ACTIVE_SCAN_SESSIONS, "disposable fixture must leave room for this test");
  const created: string[] = [];
  const draftId = randomUUID();
  context.after(async () => {
    await withTrustedTransaction(async client => {
      await client.query("delete from public.teacher_exam_section_drafts where id=$1", [draftId]);
      await client.query("delete from public.teacher_scan_sessions where id=any($1::uuid[])", [created]);
    });
  });

  for (let index = initial.length; index < MAX_ACTIVE_SCAN_SESSIONS; index++) {
    created.push(await owner.create(`Archive lifecycle fixture ${index}`, true));
  }
  const target = created[0];
  assert.ok(target);
  await owner.review(target, { pages: [], selections: [], fixture: "archive-preservation" }, "a".repeat(64));
  await assert.rejects(() => owner.create("Over cap", true), new RegExp(`up to ${MAX_ACTIVE_SCAN_SESSIONS} active scan sessions`));
  await assert.rejects(() => other.archive(target), /Scan session not found/);

  await withTrustedTransaction(client => client.query(
    "insert into public.teacher_exam_section_drafts(id,teacher_id,content) values($1,$2,$3::jsonb)",
    [draftId, ownerId, JSON.stringify({ sourceMode: "teacher_scan", scanSessionId: target, sectionSourceAssignments: [{ sectionId: "core" }] })],
  ));
  await assert.rejects(() => owner.archive(target), error => error instanceof ScanArchiveBlockedByPlanError && error.draftId === draftId && error.draftCount === 1);
  assert.ok((await owner.list()).some(session => session.id === target));

  await assert.rejects(() => other.discardSavedExamPlan(draftId), /not found for this teacher/);
  const protectedRowsBefore = await withTrustedTransaction(async client => {
    const exams = await client.query<{ count: number }>("select count(*)::int count from public.exams");
    const payments = await client.query<{ count: number }>("select count(*)::int count from public.payments");
    return { exams: exams.rows[0].count, payments: payments.rows[0].count };
  });
  await owner.discardSavedExamPlan(draftId);
  const protectedRowsAfter = await withTrustedTransaction(async client => {
    const plan = await client.query("select id from public.teacher_exam_section_drafts where id=$1", [draftId]);
    const exams = await client.query<{ count: number }>("select count(*)::int count from public.exams");
    const payments = await client.query<{ count: number }>("select count(*)::int count from public.payments");
    return { planCount: plan.rowCount, exams: exams.rows[0].count, payments: payments.rows[0].count };
  });
  assert.equal(protectedRowsAfter.planCount, 0);
  assert.deepEqual({ exams: protectedRowsAfter.exams, payments: protectedRowsAfter.payments }, protectedRowsBefore);
  await assert.rejects(() => owner.discardSavedExamPlan(draftId), /not found for this teacher/);
  await owner.archive(target);
  assert.ok(!(await owner.list()).some(session => session.id === target));
  const retained = await withTrustedTransaction(client => client.query<{ status: string; archived_at: Date | null }>(
    "select status,archived_at from public.teacher_scan_sessions where id=$1 and teacher_id=$2", [target, ownerId],
  ));
  assert.equal(retained.rows[0]?.status, "archived");
  assert.ok(retained.rows[0]?.archived_at);
  const evidence = await withTrustedTransaction(client => client.query("select id from public.teacher_scan_evidence_revisions where session_id=$1", [target]));
  assert.equal(evidence.rowCount, 1, "discarding a plan and archiving preserve confirmed source revisions");
  assert.ok((await owner.listArchived()).some(session => session.id === target));
  await assert.rejects(() => other.restore(target), /Archived scan session not found/);
  await owner.restore(target);
  assert.ok((await owner.list()).some(session => session.id === target));
  await owner.archive(target);
  await assert.rejects(() => owner.archive(target), /Scan session not found/);
  created.push(await owner.create("New scan after archive", true));
  assert.equal((await owner.list()).length, MAX_ACTIVE_SCAN_SESSIONS);
  await assert.rejects(() => owner.restore(target), new RegExp(`up to ${MAX_ACTIVE_SCAN_SESSIONS} active scan sessions`));
});
