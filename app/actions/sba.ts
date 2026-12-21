"use server";

import { createHash, randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { buildSchoolSbaDraft } from "@/lib/assessment/sba-workflow";
import { schoolSbaOwner } from "@/lib/assessment/sba-auth";
import { addSchoolSbaEvidence, createSchoolSbaLearner, createSchoolSbaRecord,
  createSchoolSbaTask, publishSchoolSbaTask, scoreSchoolSbaRecord, addSchoolSbaMediaEvidence,
  updateSchoolSbaTask, editSchoolSbaEvidence, deleteSchoolSbaEvidence,
  readSchoolSbaTask, readSchoolSbaRecord } from "@/lib/assessment/sba-postgres";
import type { SchoolAssessorScore } from "@/lib/assessment/school-assessor";
import { deleteSbaAsset, putSbaAsset, sbaAssetKey, sbaMime, SBA_MEDIA_MAX_BYTES } from "@/lib/assessment/sba-storage";
import { loadImage } from "@napi-rs/canvas";

export type SbaActionState = { error: string } | undefined;
const value = (data: FormData, key: string, max = 3_000) => {
  const raw = data.get(key);
  if (typeof raw !== "string" || raw.length > max) throw new Error(`Enter a valid ${key}.`);
  return raw.trim();
};
const revision = (data: FormData) => {
  const n = Number(value(data, "revision", 8));
  if (!Number.isSafeInteger(n) || n < 1) throw new Error("Refresh this page before editing.");
  return n;
};
const resultError = (error: unknown): SbaActionState => ({
  error: error instanceof Error && error.message.length < 350 &&
    !/database|sql|relation|column|syntax|connection/i.test(error.message)
    ? error.message : "The SBA change could not be saved. Check the entries and try again.",
});
const draftFrom = (data: FormData) => ({
  gradeId: value(data, "gradeId", 50), subjectId: value(data, "subjectId", 50),
  method: value(data, "method", 30), outcomeIds: data.getAll("outcomeId").map(item => String(item)),
  title: value(data, "title", 160), candidateTask: value(data, "candidateTask"),
  evidenceInstruction: value(data, "evidenceInstruction", 400),
  teacherGuidance: value(data, "teacherGuidance", 2_000),
  optionalPhoto: data.get("optionalPhoto") === "on",
  criteria: JSON.parse(value(data, "criteria", 12_000)),
});

export async function createSbaTaskAction(_state: SbaActionState, data: FormData): Promise<SbaActionState> {
  let taskId: string;
  try {
    const owner = await schoolSbaOwner();
    const draft = draftFrom(data);
    const task = await buildSchoolSbaDraft(owner, draft);
    taskId = await createSchoolSbaTask(owner, value(data, "gradeId", 50), value(data, "subjectId", 50), task);
  } catch (error) { return resultError(error); }
  revalidatePath("/teacher/sba");
  redirect(`/teacher/sba/${taskId}`);
}

export async function updateSbaTaskAction(_state: SbaActionState, data: FormData): Promise<SbaActionState> {
  let taskId: string;
  try {
    const owner = await schoolSbaOwner();
    taskId = value(data, "taskId", 50);
    const current = await readSchoolSbaTask(owner, taskId);
    const draft = draftFrom(data);
    if (current.grade_id !== draft.gradeId || current.subject_id !== draft.subjectId)
      throw new Error("A draft task cannot change Grade or learning area.");
    const task = await buildSchoolSbaDraft(owner, draft);
    await updateSchoolSbaTask(owner, taskId, revision(data), task);
  } catch (error) { return resultError(error); }
  revalidatePath(`/teacher/sba/${taskId}`);
  redirect(`/teacher/sba/${taskId}`);
}

export async function publishSbaTaskAction(_state: SbaActionState, data: FormData): Promise<SbaActionState> {
  let taskId: string;
  try {
    const owner = await schoolSbaOwner();
    taskId = value(data, "taskId", 50);
    await publishSchoolSbaTask(owner, taskId, revision(data));
  } catch (error) { return resultError(error); }
  revalidatePath(`/teacher/sba/${taskId}`);
  redirect(`/teacher/sba/${taskId}`);
}

export async function createSbaLearnerAction(_state: SbaActionState, data: FormData): Promise<SbaActionState> {
  let taskId: string;
  try {
    const owner = await schoolSbaOwner();
    taskId = value(data, "taskId", 50);
    const task = await readSchoolSbaTask(owner, taskId);
    if (task.status !== "published") throw new Error("Publish the task before adding learners.");
    await createSchoolSbaLearner(owner, task.grade_id,
      value(data, "learnerCode", 80), value(data, "displayName", 160));
  } catch (error) { return resultError(error); }
  revalidatePath(`/teacher/sba/${taskId}`);
  redirect(`/teacher/sba/${taskId}`);
}

export async function createSbaRecordAction(_state: SbaActionState, data: FormData): Promise<SbaActionState> {
  let taskId: string;
  try {
    const owner = await schoolSbaOwner();
    taskId = value(data, "taskId", 50);
    await createSchoolSbaRecord(owner, taskId, value(data, "learnerId", 50));
  } catch (error) { return resultError(error); }
  revalidatePath(`/teacher/sba/${taskId}`);
  redirect(`/teacher/sba/${taskId}`);
}

export async function addSbaEvidenceAction(_state: SbaActionState, data: FormData): Promise<SbaActionState> {
  let recordId: string;
  try {
    const owner = await schoolSbaOwner();
    recordId = value(data, "recordId", 50);
    await addSchoolSbaEvidence(owner, recordId, revision(data), {
      id: randomUUID(), requirementId: value(data, "requirementId", 120),
      medium: value(data, "medium", 30) as "observation_note",
      collector: value(data, "collector", 10) as "teacher",
      note: value(data, "note", 2_000), privateAssetId: null,
      recordedAt: new Date().toISOString(),
    });
  } catch (error) { return resultError(error); }
  revalidatePath(`/teacher/sba/records/${recordId}`);
  redirect(`/teacher/sba/records/${recordId}`);
}

export async function uploadSbaMediaEvidenceAction(_state: SbaActionState, data: FormData): Promise<SbaActionState> {
  let recordId: string;
  let storedKey: string | null = null;
  try {
    const owner = await schoolSbaOwner();
    recordId = value(data, "recordId", 50);
    const current = await readSchoolSbaRecord(owner, recordId);
    const requirementId = value(data, "requirementId", 120);
    const requirement = current.task.evidenceRequirements.find(item => item.id === requirementId);
    const file = data.get("media");
    if (!requirement || !["photo", "video", "audio"].includes(requirement.medium) ||
        !(file instanceof File) || file.size < 1 || file.size > SBA_MEDIA_MAX_BYTES)
      throw new Error("Choose a required photo, video or audio file under 30 MB.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const identified = sbaMime(bytes);
    if (!identified || identified.medium !== requirement.medium || identified.mime !== file.type)
      throw new Error("The file content, type and required evidence medium must agree.");
    if (identified.medium === "photo") {
      const image = await loadImage(Buffer.from(bytes));
      if (!image.width || !image.height || image.width > 12_000 || image.height > 12_000 ||
          image.width * image.height > 40_000_000)
        throw new Error("The photo dimensions are too large for private SBA evidence.");
    }
    const assetId = randomUUID();
    storedKey = sbaAssetKey(owner.teacherId, recordId, assetId, identified.extension);
    await putSbaAsset(storedKey, bytes);
    await addSchoolSbaMediaEvidence(owner, recordId, revision(data), {
      id: randomUUID(), requirementId, medium: requirement.medium,
      collector: requirement.collector, note: value(data, "note", 2_000),
      privateAssetId: assetId, recordedAt: new Date().toISOString(),
    }, { key: storedKey, mime: identified.mime, size: bytes.length,
      sha: createHash("sha256").update(bytes).digest("hex") });
  } catch (error) {
    if (storedKey) await deleteSbaAsset(storedKey).catch(() => undefined);
    return resultError(error);
  }
  revalidatePath(`/teacher/sba/records/${recordId}`);
  redirect(`/teacher/sba/records/${recordId}`);
}

export async function editSbaEvidenceAction(_state: SbaActionState, data: FormData): Promise<SbaActionState> {
  let recordId: string;
  try {
    const owner = await schoolSbaOwner();
    recordId = value(data, "recordId", 50);
    const current = await readSchoolSbaRecord(owner, recordId);
    const evidence = current.record.evidence.find(item => item.id === value(data, "evidenceId", 120));
    if (!evidence) throw new Error("Evidence was not found. Refresh this page.");
    await editSchoolSbaEvidence(owner, recordId, revision(data), {
      ...evidence, note: value(data, "note", 2_000),
    });
  } catch (error) { return resultError(error); }
  revalidatePath(`/teacher/sba/records/${recordId}`);
  redirect(`/teacher/sba/records/${recordId}`);
}

export async function deleteSbaEvidenceAction(_state: SbaActionState, data: FormData): Promise<SbaActionState> {
  let recordId: string;
  try {
    const owner = await schoolSbaOwner();
    recordId = value(data, "recordId", 50);
    await deleteSchoolSbaEvidence(owner, recordId, revision(data), value(data, "evidenceId", 120));
  } catch (error) { return resultError(error); }
  revalidatePath(`/teacher/sba/records/${recordId}`);
  redirect(`/teacher/sba/records/${recordId}`);
}

export async function scoreSbaRecordAction(_state: SbaActionState, data: FormData): Promise<SbaActionState> {
  let recordId: string;
  try {
    const owner = await schoolSbaOwner();
    recordId = value(data, "recordId", 50);
    const scores = JSON.parse(value(data, "scores", 12_000)) as SchoolAssessorScore[];
    await scoreSchoolSbaRecord(owner, recordId, revision(data), scores,
      value(data, "teacherFeedback", 2_000));
  } catch (error) { return resultError(error); }
  revalidatePath(`/teacher/sba/records/${recordId}`);
  redirect(`/teacher/sba/records/${recordId}`);
}
