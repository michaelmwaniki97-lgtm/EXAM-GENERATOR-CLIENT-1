import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import test from "node:test";

import { closePostgresPool, withTrustedTransaction } from "../db/postgres-client.ts";
import { NotesRepository } from "./repository.ts";

const OWNER_USER = "00000000-0000-4000-8000-000000000006";
const OTHER_USER = "00000000-0000-4000-8000-000000000001";
test("Teaching Notes migration permits private owner reads and rejects other teachers", async context => {
  assert.match(new URL(process.env.DATABASE_URL!).pathname, /_test$/);
  context.after(closePostgresPool);
  const id = randomUUID();
  const teachers = await withTrustedTransaction(client => client.query<{ id: string; user_id: string }>(
    "select id,user_id from public.teachers where user_id=any($1::uuid[])", [[OWNER_USER, OTHER_USER]],
  ));
  const ownerId = teachers.rows.find(row => row.user_id === OWNER_USER)?.id;
  const otherId = teachers.rows.find(row => row.user_id === OTHER_USER)?.id;
  assert.ok(ownerId && otherId);
  const curriculum = await withTrustedTransaction(client => client.query<{ grade_id: string; subject_id: string }>(
    "select grade_id,subject_id from public.strands where is_active order by grade_id,subject_id limit 1",
  ));
  assert.ok(curriculum.rows[0], "The disposable fixture needs active curriculum.");
  const owner = new NotesRepository(OWNER_USER, ownerId);
  const other = new NotesRepository(OTHER_USER, otherId);
  context.after(() => withTrustedTransaction(client => client.query("delete from public.teacher_note_documents where id=$1", [id])));

  await owner.create({
    id, gradeId: curriculum.rows[0].grade_id, subjectId: curriculum.rows[0].subject_id, textbookId: null,
    title: "Disposable private note", key: `teacher-notes/${ownerId}/${id}/source.pdf`,
    hash: createHash("sha256").update("disposable fixture").digest("hex"), size: 18, topicIds: [],
  });
  assert.equal((await owner.owned(id)).title, "Disposable private note");
  assert.ok(!(await other.list()).some(note => note.id === id));
  await assert.rejects(() => other.owned(id), /not found/i);
});
