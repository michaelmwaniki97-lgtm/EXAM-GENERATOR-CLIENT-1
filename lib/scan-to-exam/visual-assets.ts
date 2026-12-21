import "server-only";
import { createHash } from "node:crypto";
import { withAuthenticatedTransaction } from "../db/postgres-client";
import { scanToExamContext } from "./repository";
import { cropKey, readPrivateScan } from "./storage";
import { compileScanVisualEvidence, parseScanEvidenceSnapshot } from "./evidence-compiler";
import type { TeacherScanVisualResourceEvidence } from "../assessment/resources";

const PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

/** Rechecks the immutable reviewed revision and owner before reading private crop bytes. */
export async function loadAuthorizedScanCrop(evidence: TeacherScanVisualResourceEvidence): Promise<{ data: Buffer; width: number; height: number }> {
  const { teacherId, userId } = await scanToExamContext();
  const row = await withAuthenticatedTransaction(userId, async client => {
    const result = await client.query<{ storage_key: string; byte_size: number; content_sha256: string; mime_type: string; page_id: string; page_version_id: string; bounds: unknown; evidence: unknown }>(
      `select c.storage_key,c.byte_size,c.content_sha256,c.mime_type,c.page_id,c.page_version_id,c.bounds,r.evidence
       from public.teacher_scan_crops c join public.teacher_scan_evidence_revisions r
       on r.session_id=c.session_id and r.teacher_id=c.teacher_id
       where c.id=$1 and c.session_id=$2 and c.teacher_id=$3 and r.revision=$4`,
      [evidence.cropId, evidence.sessionId, teacherId, evidence.evidenceRevision],
    );
    if (result.rows.length !== 1) throw new Error("The reviewed scan crop is unavailable to this teacher.");
    return result.rows[0];
  });
  const approved = compileScanVisualEvidence(parseScanEvidenceSnapshot(row.evidence), evidence.sessionId).find(item => item.cropId === evidence.cropId);
  const sameBounds = (candidate: unknown) => !!candidate && typeof candidate === "object" && ["x", "y", "width", "height"].every(key => (candidate as Record<string, unknown>)[key] === evidence.bounds[key as keyof typeof evidence.bounds]);
  if (!approved || approved.pageId !== evidence.pageId || approved.pageVersionId !== evidence.pageVersionId || !sameBounds(approved.bounds) || !sameBounds(row.bounds) || row.page_id !== evidence.pageId || row.page_version_id !== evidence.pageVersionId || row.mime_type !== "image/png" || row.storage_key !== cropKey(teacherId, evidence.sessionId, evidence.cropId)) throw new Error("The scan crop does not match its approved source revision.");
  const data = Buffer.from(await readPrivateScan(row.storage_key));
  if (data.byteLength !== row.byte_size || data.byteLength > 2 * 1024 * 1024 || data.byteLength < 24 || !data.subarray(0, 8).equals(PNG) || createHash("sha256").update(data).digest("hex") !== row.content_sha256) throw new Error("The private scan crop failed its integrity check.");
  const width = data.readUInt32BE(16), height = data.readUInt32BE(20);
  if (width < 1 || height < 1 || width > 1280 || height > 1280) throw new Error("The scan crop dimensions are unsupported.");
  return { data, width, height };
}
