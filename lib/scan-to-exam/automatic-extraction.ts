import { createHash } from "node:crypto";
import { MAX_SCAN_IMAGE_BYTES } from "./config.ts";
import type { ScanImageType } from "./contracts.ts";
import { imageSignatureType, validateScanImageDimensions } from "./validation.ts";

export type AutomaticScanPage = {
  id: string; mime_type: ScanImageType; storage_key: string;
  byte_size: number; content_sha256: string;
};
export type ScanVisionResult = { text: string; uncertainNotes: string[]; usage: { inputTokens?: number; outputTokens?: number } };
export type ScanVisionProvider = (input: { bytes: Uint8Array; mimeType: ScanImageType }) => Promise<ScanVisionResult>;

/** The caller supplies owner-scoped reads and a compare-and-swap write. */
export async function runAutomaticScanExtraction(input: {
  enabled: boolean; authorized: boolean; permissionConfirmed: boolean;
  page: AutomaticScanPage; readPrivate: (key: string) => Promise<Uint8Array>;
  reserveAttempt: (versionId: string) => Promise<string>;
  save: (versionId: string, attemptId: string, result: ScanVisionResult) => Promise<void>;
  failAttempt: (attemptId: string) => Promise<void>;
  provider: ScanVisionProvider;
}): Promise<void> {
  if (!input.enabled) throw new Error("AI scan extraction is not enabled.");
  if (!input.authorized) throw new Error("Authorize this page before AI extraction.");
  if (!input.permissionConfirmed) throw new Error("Confirm permission to use this material first.");
  const bytes = await input.readPrivate(input.page.storage_key);
  if (bytes.length !== input.page.byte_size || bytes.length < 1 || bytes.length > MAX_SCAN_IMAGE_BYTES ||
      imageSignatureType(bytes) !== input.page.mime_type || validateScanImageDimensions(bytes, input.page.mime_type) !== null ||
      createHash("sha256").update(bytes).digest("hex") !== input.page.content_sha256) {
    throw new Error("Private scan image failed integrity validation.");
  }
  const attemptId = await input.reserveAttempt(input.page.id);
  try {
    const result = await input.provider({ bytes, mimeType: input.page.mime_type });
    if (!result || typeof result.text !== "string" || !Array.isArray(result.uncertainNotes) || !result.usage || typeof result.usage !== "object") throw new Error("AI extraction returned malformed output.");
    const text = result.text.replace(/\r\n?/g, "\n").replace(/\u0000/g, "").trim();
    if (!text || text.length > 50000 || result.uncertainNotes.length > 20 || result.uncertainNotes.some(note => typeof note !== "string" || !note.trim() || note.length > 300)) throw new Error("AI extraction returned invalid text. Transcribe the page manually.");
    for (const count of [result.usage.inputTokens, result.usage.outputTokens]) if (count !== undefined && (!Number.isSafeInteger(count) || count < 0)) throw new Error("AI extraction usage is invalid.");
    await input.save(input.page.id, attemptId, { text, uncertainNotes: result.uncertainNotes.map(note => note.trim()), usage: result.usage });
  } catch (error) {
    await input.failAttempt(attemptId).catch(() => {});
    throw error;
  }
}
