import { schoolSbaOwner, schoolSbaPdfBranding } from "@/lib/assessment/sba-auth";
import { readSchoolSbaTask } from "@/lib/assessment/sba-postgres";
import { renderCompetencyTaskPdf } from "@/lib/assessment/competency-pdf";

export const runtime = "nodejs";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const view = new URL(request.url).searchParams.get("view");
    if (view !== "candidate" && view !== "assessor")
      return new Response("Choose a learner task or assessor guide.", { status: 400 });
    const owner = await schoolSbaOwner();
    const row = await readSchoolSbaTask(owner, (await params).id);
    const branding = await schoolSbaPdfBranding(owner.teacherId);
    const pdf = await renderCompetencyTaskPdf(row.task, row.source_authorization, view, branding);
    if (!pdf.length || pdf.length > 25_000_000)
      return new Response("The SBA PDF could not be generated safely.", { status: 422 });
    return new Response(new Uint8Array(pdf), { headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="sba-${view}.pdf"`,
      "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff",
    } });
  } catch { return new Response("SBA task not found.", { status: 404 }); }
}
