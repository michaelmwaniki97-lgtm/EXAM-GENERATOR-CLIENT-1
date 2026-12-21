import "server-only";
import { createCanvas } from "@napi-rs/canvas";
import { queryRows, withTrustedTransaction } from "../db/postgres-client.ts";
import { getTextbookStorageProvider } from "../textbook-storage/index.ts";
import type { RetrievedTextbookVisualEvidence } from "./visual-evidence-retrieval-core.ts";

const MAX_EDGE = 1_280;
const MAX_BYTES = 2 * 1024 * 1024;
const PAD_POINTS = 12;
type StoredCropSource = { storage_path: string; page_number: number; bounds: { x: number; y: number; width: number; height: number } };

/** Server-only: accepts only an already scoped retrieval result, then re-verifies its persisted identity. */
export async function cropAuthorizedTextbookVisual(visual: Pick<RetrievedTextbookVisualEvidence, "textbookId" | "documentId" | "visualRegionId" | "page" | "bounds">): Promise<{ data: Buffer; mediaType: "image/png"; width: number; height: number } | null> {
  const source = await withTrustedTransaction(async client => (await queryRows<StoredCropSource>(client, `
    select d.storage_path,v.page_number,v.bounds
      from public.textbook_visual_evidence v
      join public.textbook_documents d on d.id=v.document_id and d.textbook_id=v.textbook_id
     where v.document_id=$1::uuid and v.textbook_id=$2::uuid and v.visual_region_id=$3
       and d.processing_status='ready' and d.client1_authorized
  `, [visual.documentId, visual.textbookId, visual.visualRegionId]))[0] ?? null);
  if (!source || source.page_number !== visual.page || JSON.stringify(source.bounds) !== JSON.stringify(visual.bounds)) return null;
  try {
    const bytes = await getTextbookStorageProvider().get(source.storage_path);
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const task = pdfjs.getDocument({ data: new Uint8Array(bytes), useWorkerFetch: false, useSystemFonts: true });
    try {
      const document = await task.promise;
      if (!Number.isInteger(source.page_number) || source.page_number < 1 || source.page_number > document.numPages) return null;
      const page = await document.getPage(source.page_number);
      const base = page.getViewport({ scale: 1 });
      const bounded = { x: Math.max(0, source.bounds.x - PAD_POINTS), y: Math.max(0, source.bounds.y - PAD_POINTS), width: Math.min(base.width, source.bounds.width + PAD_POINTS * 2), height: Math.min(base.height, source.bounds.height + PAD_POINTS * 2) };
      if (!Number.isFinite(bounded.x + bounded.width) || !Number.isFinite(bounded.y + bounded.height) || bounded.width <= 0 || bounded.height <= 0 || bounded.x + bounded.width > base.width || bounded.y + bounded.height > base.height) return null;
      const scale = Math.min(2, MAX_EDGE / Math.max(bounded.width, bounded.height));
      const viewport = page.getViewport({ scale });
      const pageCanvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
      const context = pageCanvas.getContext("2d");
      await page.render({ canvas: pageCanvas as never, canvasContext: context as never, viewport }).promise;
      const width = Math.max(1, Math.ceil(bounded.width * scale));
      const height = Math.max(1, Math.ceil(bounded.height * scale));
      const crop = createCanvas(width, height);
      // PDF user-space Y starts at the bottom; canvas Y starts at the top.
      crop.getContext("2d").drawImage(pageCanvas as never, Math.floor(bounded.x * scale), Math.floor((base.height - bounded.y - bounded.height) * scale), width, height, 0, 0, width, height);
      const data = crop.toBuffer("image/png");
      return data.byteLength > 0 && data.byteLength <= MAX_BYTES ? { data, mediaType: "image/png", width, height } : null;
    } finally { await task.destroy(); }
  } catch { return null; }
}
