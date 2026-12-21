import type { RetrievedTextbookVisualEvidence } from "../textbooks/visual-evidence-retrieval-core.ts";
import { cropAuthorizedTextbookVisual } from "../textbooks/visual-crop.ts";
import { providerCapabilities } from "./provider-capabilities.ts";
import type { ScanVisualEvidence } from "../scan-to-exam/evidence-compiler.ts";
import type { TeacherScanVisualResourceEvidence } from "../assessment/resources.ts";
import { loadAuthorizedScanCrop } from "../scan-to-exam/visual-assets.ts";
export type GenerationVisualEvidence = Pick<RetrievedTextbookVisualEvidence, "visualRegionId" | "documentId" | "textbookId" | "page"> & { mediaType: "image/png"; base64: string; scanEvidence?: TeacherScanVisualResourceEvidence };
export const MAX_MULTIMODAL_IMAGES = 4;
export const MAX_MULTIMODAL_BYTES = 4 * 1024 * 1024;

/** Builds ephemeral transport data only from this request's current scoped retrieval result. */
export async function prepareMultimodalVisualEvidence(visuals: readonly RetrievedTextbookVisualEvidence[] | undefined): Promise<GenerationVisualEvidence[]> {
  if (!providerCapabilities().imageInput) return [];
  const evidence: GenerationVisualEvidence[] = []; let totalBytes = 0;
  for (const visual of visuals ?? []) {
    if (evidence.length >= MAX_MULTIMODAL_IMAGES || evidence.some(item => item.documentId === visual.documentId && item.visualRegionId === visual.visualRegionId)) continue;
    const crop = await cropAuthorizedTextbookVisual(visual);
    if (!crop || totalBytes + crop.data.byteLength > MAX_MULTIMODAL_BYTES) continue;
    totalBytes += crop.data.byteLength;
    evidence.push({ visualRegionId: visual.visualRegionId, documentId: visual.documentId, textbookId: visual.textbookId, page: visual.page, mediaType: crop.mediaType, base64: crop.data.toString("base64") });
  }
  return evidence;
}

export async function prepareScanMultimodalVisualEvidence(input: { sessionId: string; revision: number; visuals: readonly ScanVisualEvidence[]; selectedCropIds: readonly string[] }): Promise<GenerationVisualEvidence[]> {
  if (!input.selectedCropIds.length) return [];
  if (!providerCapabilities().imageInput) throw new Error("Image-capable Anthropic input is not configured for this model. Use reviewed text or configure an authorized image model before generating.");
  const selected = new Set(input.selectedCropIds);
  if (selected.size !== input.selectedCropIds.length || selected.size > MAX_MULTIMODAL_IMAGES) throw new Error(`Select at most ${MAX_MULTIMODAL_IMAGES} distinct reviewed crops for one generation request.`);
  const result: GenerationVisualEvidence[] = [];
  let totalBytes = 0;
  for (const crop of input.visuals) {
    if (!selected.has(crop.cropId)) continue;
    const scanEvidence: TeacherScanVisualResourceEvidence = { sessionId: input.sessionId, evidenceRevision: input.revision, cropId: crop.cropId, pageId: crop.pageId, pageVersionId: crop.pageVersionId, bounds: { ...crop.bounds }, name: crop.name, instructions: crop.instructions };
    const loaded = await loadAuthorizedScanCrop(scanEvidence);
    totalBytes += loaded.data.byteLength;
    if (totalBytes > MAX_MULTIMODAL_BYTES) throw new Error("Selected scan crops exceed the image input size limit. Choose smaller crops.");
    result.push({ visualRegionId: crop.cropId, documentId: input.sessionId, textbookId: "teacher_scan", page: crop.page, mediaType: "image/png", base64: loaded.data.toString("base64"), scanEvidence });
  }
  if (result.length !== selected.size) throw new Error("One or more selected crops are no longer in the confirmed evidence revision.");
  return result;
}
