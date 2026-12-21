import type { ScanSession } from "./contracts.ts";

export function assertSelectedScanTextReviewed(session: ScanSession): void {
  const included = new Set(session.selections
    .filter(selection => !selection.stale && (selection.type === "whole_page" || selection.type === "text_span"))
    .map(selection => selection.pageVersionId));
  for (const page of session.pages) {
    if (!included.has(page.versionId)) continue;
    if (page.extractionStatus === "machine_extracted" ||
        (page.extractedText && page.extractionStatus === "corrected" && !page.correctedText.trim())) {
      throw new Error("Review and save a nonempty correction for each selected AI transcription before confirming evidence.");
    }
  }
}
