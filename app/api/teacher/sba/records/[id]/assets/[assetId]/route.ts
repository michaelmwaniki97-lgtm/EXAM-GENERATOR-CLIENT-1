import { schoolSbaOwner } from "@/lib/assessment/sba-auth";
import { readSchoolSbaAsset } from "@/lib/assessment/sba-postgres";
import { readSbaAsset } from "@/lib/assessment/sba-storage";

export const runtime = "nodejs";
export async function GET(request: Request, { params }: {
  params: Promise<{ id: string; assetId: string }> }) {
  try {
    const owner = await schoolSbaOwner();
    const { id, assetId } = await params;
    const asset = await readSchoolSbaAsset(owner, id, assetId);
    const bytes = await readSbaAsset(asset.storage_key, asset.byte_size, asset.content_sha256);
    const preview = new URL(request.url).searchParams.get("preview") === "1" &&
      /^(image\/(png|jpeg|webp)|video\/(mp4|webm)|audio\/(mpeg|wav))$/.test(asset.mime_type);
    return new Response(Buffer.from(bytes), { headers: {
      "Content-Type": asset.mime_type,
      "Content-Disposition": `${preview ? "inline" : "attachment"}; filename="sba-evidence-${assetId}"`,
      "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff",
    } });
  } catch { return new Response("Private SBA asset not found.", { status: 404 }); }
}
