import assert from "node:assert/strict";
import test from "node:test";
import pg from "pg";
import { createHash } from "node:crypto";
import path from "node:path";
import { closePostgresPool } from "../db/postgres-client.ts";
import { addSchoolSbaEvidence, createSchoolSbaLearner, createSchoolSbaRecord,
  addSchoolSbaMediaEvidence, createSchoolSbaTask, deleteSchoolSbaEvidence,
  listSchoolSbaCurriculum, listSchoolSbaLearners, readSchoolSbaAsset,
  listSchoolSbaRecords, listSchoolSbaTasks, publishSchoolSbaTask, readSchoolSbaLearner,
  readSchoolSbaLearnerReport,
  readSchoolSbaRecord, readSchoolSbaTask, scoreSchoolSbaRecord,
  updateSchoolSbaTask } from "./sba-postgres.ts";
import { buildSchoolSbaDraft } from "./sba-workflow.ts";
import { deleteSbaAsset, putSbaAsset, readSbaAsset, sbaAssetKey, sbaMime } from "./sba-storage.ts";
import type { CompetencyTask } from "./competency-task.ts";

const UUIDS = {
  user: "70000000-0000-4000-8000-000000000001",
  otherUser: "70000000-0000-4000-8000-000000000002",
  teacher: "71000000-0000-4000-8000-000000000001",
  otherTeacher: "71000000-0000-4000-8000-000000000002",
  grade: "72000000-0000-4000-8000-000000000008",
  subject: "73000000-0000-4000-8000-000000000001",
  strand: "74000000-0000-4000-8000-000000000001",
  subStrand: "75000000-0000-4000-8000-000000000001",
  outcome: "76000000-0000-4000-8000-000000000001",
};
const owner = { userId: UUIDS.user, teacherId: UUIDS.teacher };
const other = { userId: UUIDS.otherUser, teacherId: UUIDS.otherTeacher };
const task: CompetencyTask = {
  version: 1, source: "teacher_defined", educationSystem: "CBC", grade: 8,
  stage: "junior_school", learningAreaId: UUIDS.subject,
  learningAreaName: "Integrated Science", method: "observation",
  outcomes: [{ id: UUIDS.outcome, text: "Observe and describe plant growth.",
    curriculum: { strandId: UUIDS.strand, subStrandId: UUIDS.subStrand,
      sourceGrade: 8, sourceGradeId: UUIDS.grade, sourceRef: "local fixture",
      verificationStatus: "unverified" } }],
  competencies: [], laboratory: null,
  assessment: {
    version: 1, category: "OBSERVATION", title: "Observe plant growth",
    candidateTask: "Observe the plant and record the visible changes.",
    evidenceInstructions: ["Teacher records the observed changes."],
    teacherGuidance: "Use the dated observations for scoring.",
    criteria: [{ id: "record", label: "Observation record", observableEvidence: "Dated changes",
      maxMarks: 4, levels: [{ score: 0, descriptor: "No dated observations" },
        { score: 2, descriptor: "Some dated observations" },
        { score: 4, descriptor: "Complete dated observations" }] }],
    totalMarks: 4,
  },
  evidenceRequirements: [{ id: "observation", label: "Teacher observation note",
    medium: "observation_note", collector: "teacher", criterionIds: ["record"] }],
};

test("SBA persists source-pinned task, learner evidence, score and safe report with owner and revision gates", async context => {
  const url = process.env.DATABASE_URL;
  if (!url) return context.skip("SBA integration needs a disposable local PostgreSQL database.");
  const parsed = new URL(url);
  if (!["localhost", "127.0.0.1"].includes(parsed.hostname) ||
      process.env.SBA_DISPOSABLE_DATABASE !== "1")
    return context.skip("SBA integration requires its explicit disposable loopback fixture database.");
  const admin = new pg.Client({ connectionString: url });
  await admin.connect();
  context.after(async () => {
    try {
      await admin.query("delete from public.sba_assets where teacher_id=any($1::uuid[])", [[UUIDS.teacher, UUIDS.otherTeacher]]);
      await admin.query("delete from public.sba_records where teacher_id=any($1::uuid[])", [[UUIDS.teacher, UUIDS.otherTeacher]]);
      await admin.query("delete from public.sba_tasks where teacher_id=any($1::uuid[])", [[UUIDS.teacher, UUIDS.otherTeacher]]);
      await admin.query("delete from public.sba_learners where teacher_id=any($1::uuid[])", [[UUIDS.teacher, UUIDS.otherTeacher]]);
      await admin.query("delete from public.teachers where id=any($1::uuid[])", [[UUIDS.teacher, UUIDS.otherTeacher]]);
      await admin.query("delete from auth.users where id=any($1::uuid[])", [[UUIDS.user, UUIDS.otherUser]]);
      await admin.query("delete from public.learning_outcomes where id=$1", [UUIDS.outcome]);
      await admin.query("delete from public.sub_strands where id=$1", [UUIDS.subStrand]);
      await admin.query("delete from public.strands where id=$1", [UUIDS.strand]);
      await admin.query("delete from public.grades where id=$1", [UUIDS.grade]);
      await admin.query("delete from public.subjects where id=$1", [UUIDS.subject]);
    } finally { await admin.end(); await closePostgresPool(); }
  });
  await admin.query("insert into auth.users(id) values($1),($2)", [UUIDS.user, UUIDS.otherUser]);
  await admin.query("insert into public.teachers(id,user_id) values($1,$2),($3,$4)",
    [UUIDS.teacher, UUIDS.user, UUIDS.otherTeacher, UUIDS.otherUser]);
  await admin.query("insert into public.grades(id,name) values($1,'Grade 8')", [UUIDS.grade]);
  await admin.query("insert into public.subjects(id,name) values($1,'Integrated Science')", [UUIDS.subject]);
  await admin.query("insert into public.strands(id,grade_id,subject_id,source_ref) values($1,$2,$3,'local fixture')",
    [UUIDS.strand, UUIDS.grade, UUIDS.subject]);
  await admin.query("insert into public.sub_strands(id,strand_id,source_ref) values($1,$2,'local fixture')",
    [UUIDS.subStrand, UUIDS.strand]);
  await admin.query("insert into public.learning_outcomes(id,sub_strand_id,description) values($1,$2,$3)",
    [UUIDS.outcome, UUIDS.subStrand, task.outcomes[0].text]);

  const curriculum = await listSchoolSbaCurriculum(owner, UUIDS.grade, UUIDS.subject);
  assert.equal(curriculum.outcomes.length, 1);
  assert.equal(curriculum.outcomes[0].text, task.outcomes[0].text);
  assert.equal(curriculum.outcomes[0].curriculum.sourceGrade, 8);
  const authored = await buildSchoolSbaDraft(owner, {
    gradeId: UUIDS.grade, subjectId: UUIDS.subject, method: "observation",
    outcomeIds: [UUIDS.outcome], title: task.assessment.title,
    candidateTask: task.assessment.candidateTask,
    evidenceInstruction: task.assessment.evidenceInstructions[0],
    teacherGuidance: task.assessment.teacherGuidance,
    criteria: [{ label: "Observation record", observableEvidence: "Dated changes", maxMarks: 4,
      levels: [{ score: 0, descriptor: "No dated observations" },
        { score: 2, descriptor: "Some dated observations" },
        { score: 4, descriptor: "Complete dated observations" }],
      medium: "observation_note", collector: "teacher" }],
  });
  assert.equal(authored.outcomes[0].curriculum.sourceGrade, 8);
  assert.equal(authored.assessment.criteria[0].levels.length, 3);
  await assert.rejects(() => buildSchoolSbaDraft(owner, {
    gradeId: UUIDS.grade, subjectId: UUIDS.subject, method: "observation",
    outcomeIds: ["00000000-0000-4000-8000-000000000000"], title: "Forged",
    candidateTask: task.assessment.candidateTask,
    evidenceInstruction: task.assessment.evidenceInstructions[0],
    teacherGuidance: task.assessment.teacherGuidance,
    criteria: [{ label: "Observation record", observableEvidence: "Dated changes", maxMarks: 4,
      levels: [{ score: 0, descriptor: "No record" }, { score: 4, descriptor: "Complete" }],
      medium: "observation_note", collector: "teacher" }],
  }), /unavailable/);

  await assert.rejects(() => createSchoolSbaTask(owner, UUIDS.grade, UUIDS.subject,
    { ...task, outcomes: [{ ...task.outcomes[0], text: "Invented outcome" }] }), /outside the authorized curriculum/);
  await assert.rejects(() => createSchoolSbaTask(owner, UUIDS.grade, UUIDS.subject,
    { ...task, outcomes: [{ ...task.outcomes[0], curriculum: {
      ...task.outcomes[0].curriculum, verificationStatus: "verified_official",
    } }] }), /outside the authorized curriculum/);
  const taskId = await createSchoolSbaTask(owner, UUIDS.grade, UUIDS.subject, task);
  assert.equal((await listSchoolSbaTasks(owner))[0].id, taskId);
  assert.equal((await listSchoolSbaTasks(other)).length, 0);
  assert.equal((await readSchoolSbaTask(owner, taskId)).status, "draft");
  await updateSchoolSbaTask(owner, taskId, 1, { ...task,
    assessment: { ...task.assessment, teacherGuidance: "Use dated observations and the scored descriptors." } });
  assert.equal((await readSchoolSbaTask(owner, taskId)).revision, 2);
  await assert.rejects(() => updateSchoolSbaTask(owner, taskId, 1, task), /changed/);
  await assert.rejects(() => readSchoolSbaTask(other, taskId), /not found/);
  const learnerId = await createSchoolSbaLearner(owner, UUIDS.grade, "L-1", "Learner One");
  assert.equal((await listSchoolSbaLearners(owner, UUIDS.grade))[0].id, learnerId);
  await assert.rejects(() => readSchoolSbaLearner(other, learnerId), /not found/);
  await assert.rejects(() => createSchoolSbaRecord(owner, taskId, learnerId), /Publish the task/);
  await publishSchoolSbaTask(owner, taskId, 2);
  await assert.rejects(() => publishSchoolSbaTask(owner, taskId, 1), /changed/);
  const recordId = await createSchoolSbaRecord(owner, taskId, learnerId);
  assert.equal((await listSchoolSbaRecords(owner, taskId))[0].id, recordId);
  assert.equal((await listSchoolSbaRecords(other, taskId)).length, 0);
  assert.equal((await readSchoolSbaRecord(owner, recordId)).record.status, "draft");
  await assert.rejects(() => readSchoolSbaRecord(other, recordId), /not found/);
  const observed = await addSchoolSbaEvidence(owner, recordId, 1, {
    id: "evidence-1", requirementId: "observation", medium: "observation_note",
    collector: "teacher", note: "Two dated changes were visible.",
    privateAssetId: null, recordedAt: "2026-10-18T09:00:00.000Z",
  });
  assert.equal(observed.revision, 2);
  await assert.rejects(() => addSchoolSbaEvidence(owner, recordId, 1, {
    ...observed.evidence[0], id: "evidence-2",
  }), /changed/);
  const scored = await scoreSchoolSbaRecord(owner, recordId, 2,
    [{ criterionId: "record", awardedMarks: 2, evidenceRefs: ["evidence-1"],
      feedback: "Add the final dated observation." }], "Observe the final day again.");
  assert.equal(scored.status, "scored");
  const report = await readSchoolSbaLearnerReport(owner, recordId);
  assert.equal(report.awardedMarks, 2);
  assert.equal(report.attainableMarks, 4);
  assert.doesNotMatch(JSON.stringify(report), /source_authorization|privateAssetId|Use the dated observations/);
  await assert.rejects(() => scoreSchoolSbaRecord(owner, recordId, 3, [], "Change score"), /Only draft/);

  const mediaTask: CompetencyTask = { ...task, method: "performance",
    assessment: { ...task.assessment, category: "PERFORMANCE", title: "Document a demonstration" },
    evidenceRequirements: [{ id: "photo", label: "Teacher photo of the demonstration",
      medium: "photo", collector: "teacher", criterionIds: ["record"] }] };
  const mediaTaskId = await createSchoolSbaTask(owner, UUIDS.grade, UUIDS.subject, mediaTask);
  await publishSchoolSbaTask(owner, mediaTaskId, 1);
  const mediaRecordId = await createSchoolSbaRecord(owner, mediaTaskId, learnerId);
  const assetId = "77000000-0000-4000-8000-000000000001";
  const bytes = new Uint8Array(Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/X3sAAAAASUVORK5CYII=", "base64"));
  assert.equal(sbaMime(bytes)?.medium, "photo");
  const key = sbaAssetKey(owner.teacherId, mediaRecordId, assetId, "png");
  const previousRoot = process.env.SBA_STORAGE_ROOT;
  process.env.SBA_STORAGE_ROOT = path.resolve(process.cwd(), ".next", "disposable-sba-integration-assets");
  context.after(async () => {
    await deleteSbaAsset(key).catch(() => undefined);
    if (previousRoot === undefined) delete process.env.SBA_STORAGE_ROOT;
    else process.env.SBA_STORAGE_ROOT = previousRoot;
  });
  await putSbaAsset(key, bytes);
  const sha = createHash("sha256").update(bytes).digest("hex");
  const mediaRecord = await addSchoolSbaMediaEvidence(owner, mediaRecordId, 1, {
    id: "photo-evidence", requirementId: "photo", medium: "photo", collector: "teacher",
    note: "Learner demonstrated the technique under observation.", privateAssetId: assetId,
    recordedAt: "2026-10-18T09:30:00.000Z",
  }, { key, mime: "image/png", size: bytes.length, sha });
  assert.equal(mediaRecord.revision, 2);
  assert.equal((await readSchoolSbaAsset(owner, mediaRecordId, assetId)).content_sha256, sha);
  assert.deepEqual(await readSbaAsset(key, bytes.length, sha), bytes);
  await assert.rejects(() => readSchoolSbaAsset(other, mediaRecordId, assetId), /not found/);
  await deleteSchoolSbaEvidence(owner, mediaRecordId, 2, "photo-evidence");
  await assert.rejects(() => readSchoolSbaAsset(owner, mediaRecordId, assetId), /not found/);
  await assert.rejects(() => readSbaAsset(key, bytes.length, sha));
});
