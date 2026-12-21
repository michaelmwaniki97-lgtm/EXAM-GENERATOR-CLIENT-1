import type { ExamDocument } from "./model.ts";
import type { TextbookVisualResourceEvidence, TeacherScanVisualResourceEvidence } from "../assessment/resources.ts";

export type PrintableVisualImage = { dataUri: string; width: number; height: number };
export class ExamVisualUnavailableError extends Error {}

const PNG_SIGNATURE = Buffer.from([137,80,78,71,13,10,26,10]);
const MAX_IMAGES = 40;
const MAX_TOTAL_BYTES = 24 * 1024 * 1024;

/** Authoritative source crops are loaded after exam access is checked, never from a client-supplied URL. */
export async function hydrateExamVisualImages(
  document: ExamDocument,
  crop: (evidence: TextbookVisualResourceEvidence) => Promise<{data: Buffer;width:number;height:number}|null>,
  scanCrop?: (evidence: TeacherScanVisualResourceEvidence) => Promise<{data: Buffer;width:number;height:number}|null>
): Promise<ExamDocument> {
  const images: Record<string, PrintableVisualImage> = {};
  let bytes = 0;
  let count = 0;
  for (const section of document.sections) for (const question of section.questions) for (const resource of question.resources ?? []) {
    if (document.kind === "student" && resource.visibility === "teacher") continue;
    const payloads = [{key:resource.id,payload:resource.payload},...(resource.panels??[]).map(panel=>({key:`${resource.id}:${panel.id}`,payload:panel.payload}))];
    for (const item of payloads) {
      if (item.payload.kind !== "textbook_visual_evidence" && item.payload.kind !== "teacher_scan_visual_evidence") continue;
      count++;
      if (count > MAX_IMAGES) throw new ExamVisualUnavailableError("This exam has too many source visuals for one printable document.");
      const result = item.payload.kind === "textbook_visual_evidence" ? await crop(item.payload.evidence) : await scanCrop?.(item.payload.evidence);
      if (!result || result.data.byteLength < PNG_SIGNATURE.length || !result.data.subarray(0,8).equals(PNG_SIGNATURE) || !Number.isFinite(result.width) || !Number.isFinite(result.height) || result.width < 1 || result.height < 1 || result.data.byteLength > 2*1024*1024) throw new ExamVisualUnavailableError(`The authorized source image for ${resource.displayLabel ?? resource.id} is unavailable. Reopen the source document before exporting.`);
      bytes += result.data.byteLength;
      if (bytes > MAX_TOTAL_BYTES) throw new ExamVisualUnavailableError("Source images exceed the printable document size limit.");
      images[item.key] = {dataUri:`data:image/png;base64,${result.data.toString("base64")}`,width:result.width,height:result.height};
    }
  }
  return {...document,visualImages:images};
}

export function assertExamVisualImagesReady(document: ExamDocument): void {
  for (const section of document.sections) for (const question of section.questions) for (const resource of question.resources ?? []) {
    if (document.kind === "student" && resource.visibility === "teacher") continue;
    const payloads = [{key:resource.id,payload:resource.payload},...(resource.panels??[]).map(panel=>({key:`${resource.id}:${panel.id}`,payload:panel.payload}))];
    for (const item of payloads) {
      if ((item.payload.kind === "teacher_scan_visual_evidence" || item.payload.kind === "textbook_visual_evidence") && !document.visualImages?.[item.key]) throw new ExamVisualUnavailableError(`The authorized source image for ${resource.displayLabel ?? resource.id} has not been loaded.`);
    }
  }
}
