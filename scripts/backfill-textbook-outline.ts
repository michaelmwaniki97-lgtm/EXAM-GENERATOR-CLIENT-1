/* Local-only outline metadata backfill. Does not touch chunks or embeddings. */
import { readFile } from "node:fs/promises";
import path from "node:path";
import pg from "pg";
import { recoverBookDocumentHierarchy, type BookOutlineChunk } from "../lib/textbooks/book-outline.ts";

const documentId = process.argv[2];
if (!/^[0-9a-f-]{36}$/iu.test(documentId ?? "")) throw new Error("Usage: node --env-file=.env.local --experimental-strip-types scripts/backfill-textbook-outline.ts <document-id>");
if (process.env.TEXTBOOK_STORAGE_BACKEND?.toLowerCase() !== "filesystem" || !process.env.TEXTBOOK_STORAGE_ROOT) throw new Error("This local-only backfill requires the configured filesystem textbook storage.");

const adminUrl = process.env.LOCAL_DATABASE_ADMIN_URL || process.env.DATABASE_URL;
const parsedUrl = new URL(adminUrl ?? "");
if (!new Set(["localhost", "127.0.0.1", "[::1]", "::1"]).has(parsedUrl.hostname)) throw new Error("The outline backfill only permits a local database.");
const client = new pg.Client({ connectionString: adminUrl, application_name: "textbook-outline-backfill" });
await client.connect();
try {
  const document = (await client.query<{ storage_path: string; page_count: number; chunk_count: number }>(
    "select storage_path,page_count,chunk_count from public.textbook_documents where id=$1::uuid and processing_status='ready'", [documentId])).rows[0];
  if (!document) throw new Error("Ready textbook document not found.");
  const chunks = (await client.query<BookOutlineChunk>(
    "select text,page_start,page_end from public.textbook_chunks where document_id=$1::uuid order by chunk_index", [documentId])).rows;
  if (chunks.length !== document.chunk_count) throw new Error("Chunk inventory does not match document metadata; refusing backfill.");
  const bytes = new Uint8Array(await readFile(path.resolve(process.env.TEXTBOOK_STORAGE_ROOT, document.storage_path)));
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({ data: bytes, useWorkerFetch: false, useSystemFonts: true });
  const pdf = await task.promise;
  const bookmarks: Array<{ title: string; page: number; depth: number }> = [];
  const destinationPage = async (dest: unknown) => {
    const resolved = typeof dest === "string" ? await pdf.getDestination(dest) : dest;
    const ref = Array.isArray(resolved) ? resolved[0] : null;
    return ref ? await pdf.getPageIndex(ref) + 1 : null;
  };
  const walk = async (items: Array<{ title?: string; dest?: unknown; items?: unknown[] }>, depth: number): Promise<void> => {
    for (const item of items) {
      const page = await destinationPage(item.dest);
      if (item.title?.trim() && page) bookmarks.push({ title: item.title.trim(), page, depth });
      if (Array.isArray(item.items)) await walk(item.items as Array<{ title?: string; dest?: unknown; items?: unknown[] }>, depth + 1);
    }
  };
  const outline = await pdf.getOutline();
  if (outline) await walk(outline, 1);
  await task.destroy();
  const nodes = recoverBookDocumentHierarchy({ chunks, pageCount: document.page_count, structure: { bookmarks, headingSignals: [] } });
  await client.query("begin");
  try {
    const result = await client.query("update public.textbook_documents set outline_metadata=$2::jsonb, updated_at=now() where id=$1::uuid", [documentId, JSON.stringify({ version: 1, nodes })]);
    if (result.rowCount !== 1) throw new Error("Outline metadata update failed.");
    const verified = (await client.query<{ chunks: number }>("select count(*)::int as chunks from public.textbook_chunks where document_id=$1::uuid", [documentId])).rows[0];
    if (verified.chunks !== chunks.length) throw new Error("Chunk inventory changed during backfill; rolling back.");
    await client.query("commit");
  } catch (error) { await client.query("rollback"); throw error; }
  console.log(JSON.stringify({ documentId, chunkCount: chunks.length, bookmarkCount: bookmarks.length, rootNodes: nodes.length, acceptedRoots: nodes.filter(node => node.accepted).length }));
} finally { await client.end(); }
