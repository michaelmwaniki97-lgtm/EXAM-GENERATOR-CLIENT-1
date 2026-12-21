import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

import { closePostgresPool, withAuthenticatedTransaction, withTrustedTransaction } from "../db/postgres-client.ts";

test("section source draft persists instructions and is invisible to another teacher", async context => {
  context.after(closePostgresPool);
  const teachers = await withTrustedTransaction(async client => client.query<{ id: string; user_id: string }>("select id,user_id from public.teachers order by id limit 2"));
  assert.equal(teachers.rowCount, 2, "two local teacher fixtures are required");
  const [owner, other] = teachers.rows;
  const id = randomUUID();
  const content = { gradeId: "grade-8", sectionSourceAssignments: [{ sectionId: "school-written", scanChunkIds: ["reviewed-page-1", "reviewed-page-2"], questionSources: [{ slotId: "q1", scanChunkIds: ["reviewed-page-1"] }, { slotId: "q2", scanChunkIds: ["reviewed-page-1", "reviewed-page-2"] }], instructions: "Use page two for the written section." }] };
  await withTrustedTransaction(client => client.query("insert into public.teacher_exam_section_drafts(id,teacher_id,content) values($1,$2,$3::jsonb)", [id, owner.id, JSON.stringify(content)]));
  context.after(() => withTrustedTransaction(client => client.query("delete from public.teacher_exam_section_drafts where id=$1", [id])));
  const own = await withAuthenticatedTransaction(owner.user_id, client => client.query<{ content: typeof content }>("select content from public.teacher_exam_section_drafts where id=$1", [id]));
  const otherRead = await withAuthenticatedTransaction(other.user_id, client => client.query("select content from public.teacher_exam_section_drafts where id=$1", [id]));
  assert.deepEqual(own.rows[0].content, content);
  assert.equal(otherRead.rowCount, 0);
});
