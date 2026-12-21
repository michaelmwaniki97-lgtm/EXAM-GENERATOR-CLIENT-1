import type { ScanImageType } from "./contracts";
export type ScanExtractionInput = { filename:string; mimeType:ScanImageType; bytes:Uint8Array };
export type ScanExtractionResult = { status:"manual_required"; text:string; metadata:{ adapter:"offline-fixture"; paidProviderActivated:false } };
/** Deliberately offline: paid OCR/document-vision is not activated without approval. */
export function offlineExtractionAdapter(_input: ScanExtractionInput): ScanExtractionResult { return { status:"manual_required", text:"", metadata:{adapter:"offline-fixture",paidProviderActivated:false} }; }
