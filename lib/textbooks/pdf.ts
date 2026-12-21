import "server-only";
export { extractPdfTextCore as extractPdfText, extractPdfStructureCore as extractPdfStructure, extractPdfVisualRegionsCore as extractPdfVisualRegions } from "./pdf-core";
export type { ExtractedPdf, ExtractedPdfStructure, NativePdfOutlineEntry, PdfHeadingSignal, ExtractedPdfVisualRegions, TextbookVisualRegion } from "./pdf-core";
