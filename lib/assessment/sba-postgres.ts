import "server-only";

import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { withAuthenticatedTransaction, withTrustedTransaction } from "../db/postgres-client.ts";
import { describeCompetencyTask, type CompetencyOutcome, type CompetencyTask,
  type CompetencyTaskAuthorization, type CurriculumProvenance } from "./competency-task.ts";
import { createSbaRecord, learnerSbaReport, recordSbaEvidence, removeSbaEvidence,
  replaceSbaEvidence, scoreSbaRecord, type RecordedEvidence, type SbaRecord } from "./sba-record.ts";
import { isSafeEducationalText } from "./rich-content.ts";
import type { SchoolAssessorScore } from "./school-assessor.ts";
import { deleteSbaAsset } from "./sba-storage.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const id = (value: string) => { if (!UUID.test(value)) throw new Error("Choose a valid saved SBA item."); return value; };
const gradeNumber = (name: string) => { const n = /^Grade (\d{1,2})$/.exec(name); return n ? Number(n[1]) : NaN; };
const weakestVerification = (statuses: readonly string[]): CurriculumProvenance["verificationStatus"] =>
  statuses.every(status => status === "verified_official") ? "verified_official" :
    statuses.every(status => status === "verified_official" || status === "textbook_verified_kicd_pending")
      ? "textbook_verified_kicd_pending" : "unverified";
type Owner = { userId: string; teacherId: string };
type TaskRow = { id: string; grade_id: string; subject_id: string; task: CompetencyTask;
  source_authorization: CompetencyTaskAuthorization; revision: number; status: "draft" | "published" | "archived" };
type RecordRow = { id: string; revision: number; status: "draft" | "scored"; record: SbaRecord;
  grade_id: string; task: CompetencyTask; source_authorization: CompetencyTaskAuthorization };

async function assertOwner(client: PoolClient, owner: Owner) {
  const result = await client.query("select 1 from public.teachers where id=$1::uuid and user_id=$2::uuid", [id(owner.teacherId), id(owner.userId)]);
  if (result.rowCount !== 1) throw new Error("Teacher access is required.");
}

async function taskRow(client: PoolClient, owner: Owner, taskId: string, lock = false): Promise<TaskRow> {
  const result = await client.query<TaskRow>(`select id,grade_id,subject_id,task,source_authorization,revision,status
    from public.sba_tasks where id=$1::uuid and teacher_id=$2::uuid ${lock ? "for update" : ""}`,
    [id(taskId), id(owner.teacherId)]);
  if (result.rowCount !== 1) throw new Error("SBA task was not found for this teacher.");
  return result.rows[0];
}

/** The outcome list is reconstructed from active curriculum rows, never from submitted text. */
async function sourceAuthorization(client: PoolClient, gradeId: string, subjectId: string,
  task: CompetencyTask): Promise<CompetencyTaskAuthorization> {
  const context = await client.query<{ grade_name: string; subject_name: string }>(
    `select g.name grade_name,s.name subject_name from public.grades g cross join public.subjects s
      where g.id=$1::uuid and s.id=$2::uuid`, [id(gradeId), id(subjectId)]);
  if (context.rowCount !== 1 || !Number.isInteger(gradeNumber(context.rows[0].grade_name)) ||
      gradeNumber(context.rows[0].grade_name) < 1 || gradeNumber(context.rows[0].grade_name) > 12)
    throw new Error("Select an available CBC Grade 1–12 and learning area.");
  if (!Array.isArray(task?.outcomes)) throw new Error("Select 1–20 distinct curriculum outcomes.");
  const requested = task.outcomes.map(item => {
    if (!item || typeof item.id !== "string") throw new Error("Select valid curriculum outcomes.");
    return id(item.id);
  });
  if (requested.length < 1 || requested.length > 20 || new Set(requested).size !== requested.length)
    throw new Error("Select 1–20 distinct curriculum outcomes.");
  const rows = await client.query<{ id: string; description: string; strand_id: string; sub_strand_id: string;
    source_ref: string | null; outcome_status: CurriculumProvenance["verificationStatus"];
    sub_status: CurriculumProvenance["verificationStatus"]; strand_status: CurriculumProvenance["verificationStatus"] }>(
    `select o.id,o.description,st.id strand_id,ss.id sub_strand_id,
            coalesce(ss.source_ref,st.source_ref) source_ref,
            o.verification_status outcome_status,ss.verification_status sub_status,
            st.verification_status strand_status
       from public.learning_outcomes o join public.sub_strands ss on ss.id=o.sub_strand_id
       join public.strands st on st.id=ss.strand_id
      where o.id=any($1::uuid[]) and st.grade_id=$2::uuid and st.subject_id=$3::uuid and st.is_active=true`,
    [requested, gradeId, subjectId]);
  if (rows.rowCount !== requested.length) throw new Error("Selected outcomes are unavailable for this Grade and learning area.");
  const grade = gradeNumber(context.rows[0].grade_name);
  const outcomes: CompetencyOutcome[] = rows.rows.map(row => ({
    id: row.id, text: row.description,
    curriculum: { strandId: row.strand_id, subStrandId: row.sub_strand_id,
      sourceGrade: grade, sourceGradeId: gradeId, sourceRef: row.source_ref,
      verificationStatus: weakestVerification([row.outcome_status, row.sub_status, row.strand_status]) },
  }));
  return { grade, learningAreaId: subjectId, learningAreaName: context.rows[0].subject_name,
    outcomes, methods: [task.method] };
}

export async function createSchoolSbaTask(owner: Owner, gradeId: string, subjectId: string,
  task: CompetencyTask): Promise<string> {
  return withTrustedTransaction(async client => {
    await assertOwner(client, owner);
    const authorized = await sourceAuthorization(client, gradeId, subjectId, task);
    const errors = describeCompetencyTask(task, authorized);
    if (errors.length) throw new Error(errors.join(" "));
    const taskId = randomUUID();
    await client.query(`insert into public.sba_tasks(id,teacher_id,grade_id,subject_id,task,source_authorization)
      values($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::jsonb,$6::jsonb)`,
    [taskId, owner.teacherId, gradeId, subjectId, JSON.stringify(task), JSON.stringify(authorized)]);
    return taskId;
  });
}

export async function listSchoolSbaCurriculum(owner: Owner, gradeId?: string, subjectId?: string) {
  return withAuthenticatedTransaction(owner.userId, async client => {
    const grades = (await client.query<{ id: string; name: string }>(
      `select id,name from public.grades where name ~ '^Grade ([1-9]|1[0-2])$'
        order by regexp_replace(name,'[^0-9]','','g')::int`)).rows;
    const combinations = (await client.query<{ grade_id: string; grade_name: string; subject_id: string;
      subject_name: string; outcome_count: number; verified_count: number }>(
      `select g.id grade_id,g.name grade_name,s.id subject_id,s.name subject_name,
              count(o.id)::int outcome_count,
              count(o.id) filter (where o.verification_status='verified_official'
                and ss.verification_status='verified_official'
                and st.verification_status='verified_official')::int verified_count
         from public.learning_outcomes o join public.sub_strands ss on ss.id=o.sub_strand_id
         join public.strands st on st.id=ss.strand_id and st.is_active=true
         join public.grades g on g.id=st.grade_id join public.subjects s on s.id=st.subject_id
        where g.name ~ '^Grade ([1-9]|1[0-2])$'
        group by g.id,g.name,s.id,s.name
        order by regexp_replace(g.name,'[^0-9]','','g')::int,s.name`)).rows;
    if (!gradeId || !subjectId) return { grades, combinations, outcomes: [] as CompetencyOutcome[] };
    const requested = combinations.find(item => item.grade_id === id(gradeId) && item.subject_id === id(subjectId));
    if (!requested) throw new Error("This Grade and learning area have no active curriculum outcomes.");
    const grade = gradeNumber(requested.grade_name);
    const rows = await client.query<{ id: string; description: string; strand_id: string; sub_strand_id: string;
      source_ref: string | null; outcome_status: CurriculumProvenance["verificationStatus"];
      sub_status: CurriculumProvenance["verificationStatus"]; strand_status: CurriculumProvenance["verificationStatus"] }>(
      `select o.id,o.description,st.id strand_id,ss.id sub_strand_id,
              coalesce(ss.source_ref,st.source_ref) source_ref,
              o.verification_status outcome_status,ss.verification_status sub_status,st.verification_status strand_status
         from public.learning_outcomes o join public.sub_strands ss on ss.id=o.sub_strand_id
         join public.strands st on st.id=ss.strand_id
        where st.grade_id=$1::uuid and st.subject_id=$2::uuid and st.is_active=true
        order by st.sort_order,ss.sort_order,o.sort_order,o.id limit 500`, [gradeId, subjectId]);
    const outcomes: CompetencyOutcome[] = rows.rows.map(row => ({
      id: row.id, text: row.description,
      curriculum: { strandId: row.strand_id, subStrandId: row.sub_strand_id,
        sourceGrade: grade, sourceGradeId: gradeId, sourceRef: row.source_ref,
        verificationStatus: weakestVerification([row.outcome_status,row.sub_status,row.strand_status]) },
    }));
    return { grades, combinations, outcomes };
  });
}

export async function listSchoolSbaTasks(owner: Owner) {
  return withAuthenticatedTransaction(owner.userId, async client => (await client.query<{
    id: string; grade_id: string; subject_id: string; status: TaskRow["status"];
    revision: number; task: CompetencyTask; created_at: Date }>(
    `select id,grade_id,subject_id,status,revision,task,created_at from public.sba_tasks
      where teacher_id=$1::uuid order by created_at desc limit 200`, [id(owner.teacherId)])).rows);
}

export async function listSchoolSbaLearners(owner: Owner, gradeId: string) {
  return withAuthenticatedTransaction(owner.userId, async client => (await client.query<{
    id: string; grade_id: string; learner_code: string; display_name: string }>(
    `select id,grade_id,learner_code,display_name from public.sba_learners
      where teacher_id=$1::uuid and grade_id=$2::uuid order by display_name limit 500`,
    [id(owner.teacherId),id(gradeId)])).rows);
}

export async function listSchoolSbaRecords(owner: Owner, taskId: string) {
  return withAuthenticatedTransaction(owner.userId, async client => (await client.query<{
    id: string; revision: number; status: RecordRow["status"]; record: SbaRecord;
    learner_code: string; display_name: string }>(
    `select r.id,r.revision,r.status,r.record,l.learner_code,l.display_name
       from public.sba_records r join public.sba_learners l on l.id=r.learner_id and l.teacher_id=r.teacher_id
      where r.teacher_id=$1::uuid and r.task_id=$2::uuid order by l.display_name`,
    [id(owner.teacherId),id(taskId)])).rows);
}

export async function updateSchoolSbaTask(owner: Owner, taskId: string,
  expectedRevision: number, task: CompetencyTask) {
  return withTrustedTransaction(async client => {
    await assertOwner(client, owner);
    const current = await taskRow(client, owner, taskId, true);
    if (current.revision !== expectedRevision) throw new Error("The task changed. Refresh before editing.");
    if (current.status !== "draft") throw new Error("Only draft tasks can be edited.");
    const authorized = await sourceAuthorization(client, current.grade_id, current.subject_id, task);
    const errors = describeCompetencyTask(task, authorized);
    if (errors.length) throw new Error(errors.join(" "));
    const saved = await client.query(`update public.sba_tasks set task=$1::jsonb,source_authorization=$2::jsonb,
      revision=revision+1 where id=$3::uuid and teacher_id=$4::uuid and revision=$5 and status='draft'`,
    [JSON.stringify(task), JSON.stringify(authorized), taskId, owner.teacherId, expectedRevision]);
    if (saved.rowCount !== 1) throw new Error("The task changed. Refresh before editing.");
  });
}

export async function publishSchoolSbaTask(owner: Owner, taskId: string, expectedRevision: number) {
  return withTrustedTransaction(async client => {
    await assertOwner(client, owner);
    const current = await taskRow(client, owner, taskId, true);
    if (current.revision !== expectedRevision) throw new Error("The task changed. Refresh before publishing.");
    if (current.status !== "draft") throw new Error("Only a draft task can be published.");
    const errors = describeCompetencyTask(current.task, current.source_authorization);
    if (errors.length) throw new Error(errors.join(" "));
    await client.query(`update public.sba_tasks set status='published',revision=revision+1
      where id=$1::uuid and teacher_id=$2::uuid and revision=$3`, [taskId, owner.teacherId, expectedRevision]);
  });
}

export async function createSchoolSbaLearner(owner: Owner, gradeId: string, code: string, name: string) {
  if (!/^[A-Za-z0-9][A-Za-z0-9 _.-]{0,79}$/.test(code.trim()) ||
      !isSafeEducationalText(name, 160))
    throw new Error("Enter a bounded learner code and display name.");
  return withTrustedTransaction(async client => {
    await assertOwner(client, owner);
    const learnerId = randomUUID();
    await client.query(`insert into public.sba_learners(id,teacher_id,grade_id,learner_code,display_name)
      values($1::uuid,$2::uuid,$3::uuid,$4,$5)`,
    [learnerId, owner.teacherId, id(gradeId), code.trim(), name.trim()]);
    return learnerId;
  });
}

export async function createSchoolSbaRecord(owner: Owner, taskId: string, learnerId: string) {
  return withTrustedTransaction(async client => {
    await assertOwner(client, owner);
    const task = await taskRow(client, owner, taskId);
    if (task.status !== "published") throw new Error("Publish the task before recording learner evidence.");
    const record = createSbaRecord(taskId, learnerId);
    const recordId = randomUUID();
    await client.query(`insert into public.sba_records(id,teacher_id,grade_id,task_id,learner_id,record)
      values($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::uuid,$6::jsonb)`,
    [recordId, owner.teacherId, task.grade_id, taskId, id(learnerId), JSON.stringify(record)]);
    return recordId;
  });
}

async function recordRow(client: PoolClient, owner: Owner, recordId: string, lock = false): Promise<RecordRow> {
  const found = await client.query<RecordRow>(`select r.id,r.grade_id,r.revision,r.status,r.record,t.task,t.source_authorization
    from public.sba_records r join public.sba_tasks t on t.id=r.task_id and t.teacher_id=r.teacher_id
    where r.id=$1::uuid and r.teacher_id=$2::uuid ${lock ? "for update of r" : ""}`,
  [id(recordId), id(owner.teacherId)]);
  if (found.rowCount !== 1) throw new Error("SBA learner record was not found for this teacher.");
  return found.rows[0];
}

export async function readSchoolSbaTask(owner: Owner, taskId: string) {
  return withAuthenticatedTransaction(owner.userId, async client => {
    const task = await taskRow(client, owner, taskId);
    return task;
  });
}

export async function readSchoolSbaRecord(owner: Owner, recordId: string) {
  return withAuthenticatedTransaction(owner.userId, client => recordRow(client, owner, recordId));
}

export async function readSchoolSbaLearner(owner: Owner, learnerId: string) {
  return withAuthenticatedTransaction(owner.userId, async client => {
    const result = await client.query<{ id: string; display_name: string; learner_code: string; grade_id: string }>(
      `select id,display_name,learner_code,grade_id from public.sba_learners
        where id=$1::uuid and teacher_id=$2::uuid`, [id(learnerId),id(owner.teacherId)]);
    if (result.rowCount !== 1) throw new Error("Learner was not found for this teacher.");
    return result.rows[0];
  });
}

export async function addSchoolSbaMediaEvidence(owner: Owner, recordId: string,
  expectedRevision: number, evidence: RecordedEvidence,
  asset: { key: string; mime: string; size: number; sha: string }) {
  return withTrustedTransaction(async client => {
    await assertOwner(client, owner);
    const current = await recordRow(client, owner, recordId, true);
    if (current.revision !== expectedRevision) throw new Error("The SBA record changed. Refresh before editing.");
    if (!evidence.privateAssetId || !UUID.test(evidence.privateAssetId) ||
        !["photo", "video", "audio"].includes(evidence.medium) ||
        !/^[0-9a-f]{64}$/.test(asset.sha) || asset.size < 1 || asset.size > 30_000_000)
      throw new Error("Choose a valid private media item for this evidence requirement.");
    const next = recordSbaEvidence(current.task, current.source_authorization,
      current.record, expectedRevision, evidence);
    await client.query(`insert into public.sba_assets
      (id,teacher_id,grade_id,record_id,requirement_id,medium,mime_type,storage_key,byte_size,content_sha256)
      values($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5,$6,$7,$8,$9,$10)`,
    [evidence.privateAssetId,owner.teacherId,current.grade_id,recordId,evidence.requirementId,
      evidence.medium,asset.mime,asset.key,asset.size,asset.sha]);
    const saved = await client.query(`update public.sba_records set record=$1::jsonb,
      revision=$2,status=$3 where id=$4::uuid and teacher_id=$5::uuid and revision=$6 and status='draft'`,
    [JSON.stringify(next),next.revision,next.status,recordId,owner.teacherId,expectedRevision]);
    if (saved.rowCount !== 1) throw new Error("The SBA record changed. Refresh before editing.");
    return next;
  });
}

export async function readSchoolSbaAsset(owner: Owner, recordId: string, assetId: string) {
  return withAuthenticatedTransaction(owner.userId, async client => {
    const result = await client.query<{ storage_key: string; mime_type: string;
      byte_size: number; content_sha256: string }>(
      `select a.storage_key,a.mime_type,a.byte_size,a.content_sha256
         from public.sba_assets a join public.sba_records r on r.id=a.record_id and r.teacher_id=a.teacher_id
        where a.id=$1::uuid and a.record_id=$2::uuid and a.teacher_id=$3::uuid
          and r.record->'evidence' @> jsonb_build_array(jsonb_build_object('privateAssetId',a.id::text))`,
      [id(assetId),id(recordId),id(owner.teacherId)]);
    if (result.rowCount !== 1) throw new Error("Private SBA asset was not found for this teacher.");
    return result.rows[0];
  });
}

async function mutateRecord(owner: Owner, recordId: string, expectedRevision: number,
  apply: (current: RecordRow) => SbaRecord) {
  return withTrustedTransaction(async client => {
    await assertOwner(client, owner);
    const current = await recordRow(client, owner, recordId, true);
    if (current.revision !== expectedRevision) throw new Error("The SBA record changed. Refresh before editing.");
    const next = apply(current);
    const saved = await client.query(`update public.sba_records set record=$1::jsonb,
      revision=$2,status=$3 where id=$4::uuid and teacher_id=$5::uuid and revision=$6 and status='draft'`,
    [JSON.stringify(next), next.revision, next.status, recordId, owner.teacherId, expectedRevision]);
    if (saved.rowCount !== 1) throw new Error("The SBA record changed. Refresh before editing.");
    return next;
  });
}

export const addSchoolSbaEvidence = (owner: Owner, recordId: string, revision: number, evidence: RecordedEvidence) =>
  mutateRecord(owner, recordId, revision, current => {
    if (evidence.privateAssetId) throw new Error("Digital media evidence storage is not enabled for SBA yet.");
    return recordSbaEvidence(current.task, current.source_authorization, current.record, revision, evidence);
  });
export const editSchoolSbaEvidence = (owner: Owner, recordId: string, revision: number, evidence: RecordedEvidence) =>
  mutateRecord(owner, recordId, revision, current => {
    const previous = current.record.evidence.find(item => item.id === evidence.id);
    if (evidence.privateAssetId && previous?.privateAssetId !== evidence.privateAssetId)
      throw new Error("The private media identity cannot be changed through a note edit.");
    return replaceSbaEvidence(current.task, current.source_authorization, current.record, revision, evidence);
  });
export async function deleteSchoolSbaEvidence(owner: Owner, recordId: string,
  revision: number, evidenceId: string) {
  const result = await withTrustedTransaction(async client => {
    await assertOwner(client, owner);
    const current = await recordRow(client, owner, recordId, true);
    if (current.revision !== revision) throw new Error("The SBA record changed. Refresh before editing.");
    const evidence = current.record.evidence.find(item => item.id === evidenceId);
    const next = removeSbaEvidence(current.record, revision, evidenceId);
    const asset = evidence?.privateAssetId
      ? await client.query<{ storage_key: string }>(
        `select storage_key from public.sba_assets where id=$1::uuid and teacher_id=$2::uuid and record_id=$3::uuid`,
        [id(evidence.privateAssetId),owner.teacherId,recordId]) : null;
    const saved = await client.query(`update public.sba_records set record=$1::jsonb,
      revision=$2,status=$3 where id=$4::uuid and teacher_id=$5::uuid and revision=$6 and status='draft'`,
    [JSON.stringify(next),next.revision,next.status,recordId,owner.teacherId,revision]);
    if (saved.rowCount !== 1) throw new Error("The SBA record changed. Refresh before editing.");
    if (asset?.rowCount) await client.query(`delete from public.sba_assets where id=$1::uuid and teacher_id=$2::uuid`,
      [evidence!.privateAssetId,owner.teacherId]);
    return { next, key: asset?.rows[0]?.storage_key ?? null };
  });
  if (result.key) await deleteSbaAsset(result.key);
  return result.next;
}
export const scoreSchoolSbaRecord = (owner: Owner, recordId: string, revision: number,
  scores: readonly SchoolAssessorScore[], feedback: string) =>
  mutateRecord(owner, recordId, revision, current => scoreSbaRecord(
    current.task, current.source_authorization, current.record, revision, scores, feedback));

export async function readSchoolSbaLearnerReport(owner: Owner, recordId: string) {
  const current = await readSchoolSbaRecord(owner, recordId);
  return learnerSbaReport(current.task, current.source_authorization, current.record);
}
