import { schoolSbaOwner, schoolSbaPdfBranding } from "@/lib/assessment/sba-auth";
import { readSchoolSbaLearner, readSchoolSbaRecord } from "@/lib/assessment/sba-postgres";
import { renderSbaLearnerReportPdf } from "@/lib/assessment/competency-pdf";

export const runtime = "nodejs";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const owner = await schoolSbaOwner();
    const row = await readSchoolSbaRecord(owner, (await params).id);
    if (row.status !== "scored")
      return new Response("Score every criterion before downloading a learner report.", { status: 422 });
    const learner = await readSchoolSbaLearner(owner, row.record.learnerId);
    const branding = await schoolSbaPdfBranding(owner.teacherId);
    const pdf = await renderSbaLearnerReportPdf(row.task, row.source_authorization,
      row.record, learner.display_name, branding);
    if (!pdf.length || pdf.length > 25_000_000)
      return new Response("The learner report could not be generated safely.", { status: 422 });
    return new Response(new Uint8Array(pdf), { headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": "attachment; filename=\"sba-learner-report.pdf\"",
      "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff",
    } });
  } catch { return new Response("SBA learner record not found.", { status: 404 }); }
}
