import Link from "next/link";
import { schoolSbaOwner } from "@/lib/assessment/sba-auth";
import { readSchoolSbaLearner, readSchoolSbaRecord } from "@/lib/assessment/sba-postgres";
import { addSbaEvidenceAction, uploadSbaMediaEvidenceAction,
  editSbaEvidenceAction, deleteSbaEvidenceAction } from "@/app/actions/sba";
import { SbaActionForm } from "@/components/sba/sba-action-form";
import { SbaScoreForm } from "@/components/sba/sba-score-form";
import { learnerSbaReport } from "@/lib/assessment/sba-record";

export default async function SbaRecordPage({ params }: { params: Promise<{ id: string }> }) {
  const owner = await schoolSbaOwner();
  const recordId = (await params).id;
  const row = await readSchoolSbaRecord(owner, recordId);
  const learner = await readSchoolSbaLearner(owner, row.record.learnerId);
  const report = row.status === "scored"
    ? learnerSbaReport(row.task, row.source_authorization, row.record) : null;
  return <main className="teacher-page max-w-4xl space-y-7">
    <Link href={`/teacher/sba/${row.record.taskId}`} className="text-sm text-accent underline">← Assessment task</Link>
    <div><p className="text-sm text-accent">Learner record · {row.status}</p>
      <h2 className="editorial-heading mt-2 text-4xl">{learner.display_name}</h2>
      <p className="mt-2 text-sm text-foreground/65">{learner.learner_code} · {row.task.assessment.title} · Grade {row.task.grade}</p></div>
    <section><h3 className="text-xl font-semibold">Recorded evidence</h3>
      {row.record.evidence.length === 0 ? <p className="mt-3 text-sm text-foreground/65">No evidence recorded yet.</p> :
        <ul className="mt-3 space-y-2">{row.record.evidence.map(item => <li key={item.id} className="rounded-lg border border-border p-3 text-sm">
          <strong>{row.task.evidenceRequirements.find(req => req.id === item.requirementId)?.label}</strong>
          <p className="mt-1 whitespace-pre-wrap">{item.note}</p><small className="text-foreground/55">{item.recordedAt}</small>
          {item.privateAssetId && item.medium === "photo" && <img
            src={`/api/teacher/sba/records/${recordId}/assets/${item.privateAssetId}?preview=1`}
            alt="Private teacher photo evidence" loading="lazy"
            className="mt-3 max-h-80 max-w-full rounded border border-border object-contain" />}
          {item.privateAssetId && item.medium === "video" && <video controls preload="none"
            src={`/api/teacher/sba/records/${recordId}/assets/${item.privateAssetId}?preview=1`}
            className="mt-3 max-h-80 max-w-full rounded border border-border" />}
          {item.privateAssetId && item.medium === "audio" && <audio controls preload="none"
            src={`/api/teacher/sba/records/${recordId}/assets/${item.privateAssetId}?preview=1`}
            className="mt-3 w-full" />}
          {item.privateAssetId && <a href={`/api/teacher/sba/records/${recordId}/assets/${item.privateAssetId}`}
            className="ml-3 text-xs text-accent underline">Download private media</a>}
          {row.status === "draft" && <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <SbaActionForm action={editSbaEvidenceAction} submitLabel="Save edited note">
              <input type="hidden" name="recordId" value={recordId} /><input type="hidden" name="revision" value={row.revision} />
              <input type="hidden" name="evidenceId" value={item.id} />
              <label className="block">Edit note<textarea required name="note" maxLength={2000} rows={2} defaultValue={item.note}
                className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2" /></label>
            </SbaActionForm>
            <SbaActionForm action={deleteSbaEvidenceAction} submitLabel="Remove evidence">
              <input type="hidden" name="recordId" value={recordId} /><input type="hidden" name="revision" value={row.revision} />
              <input type="hidden" name="evidenceId" value={item.id} />
              <p className="text-xs text-foreground/65">Removing this note cannot be undone.</p>
            </SbaActionForm>
          </div>}
        </li>)}</ul>}
    </section>
    {row.status === "draft" && <>
      <section className="space-y-4"><h3 className="text-xl font-semibold">Record evidence</h3>
        {row.task.evidenceRequirements.map(requirement => <div key={requirement.id} className="rounded-lg border border-border bg-card p-5">
          <h4 className="mb-2 font-semibold">{requirement.label}{requirement.optional ? " (optional)" : ""}</h4>
          <p className="mb-3 text-xs text-foreground/65">{requirement.medium.replaceAll("_", " ")} · {requirement.collector} collected</p>
          {["photo", "video", "audio"].includes(requirement.medium) ?
            <SbaActionForm action={uploadSbaMediaEvidenceAction} submitLabel="Save private media evidence">
              <input type="hidden" name="recordId" value={recordId} /><input type="hidden" name="revision" value={row.revision} />
              <input type="hidden" name="requirementId" value={requirement.id} />
              <label className="block text-sm">Media file (maximum 30 MB)<input required type="file" name="media"
                accept={requirement.medium === "photo" ? "image/jpeg,image/png,image/webp" :
                  requirement.medium === "video" ? "video/mp4,video/webm" : "audio/mpeg,audio/wav"}
                className="mt-1 block w-full text-sm" /></label>
              <label className="block text-sm">Observation note<textarea required name="note" maxLength={2000} rows={3}
                className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2" /></label>
            </SbaActionForm> :
            <SbaActionForm action={addSbaEvidenceAction} submitLabel="Save evidence">
              <input type="hidden" name="recordId" value={recordId} /><input type="hidden" name="revision" value={row.revision} />
              <input type="hidden" name="requirementId" value={requirement.id} /><input type="hidden" name="medium" value={requirement.medium} />
              <input type="hidden" name="collector" value={requirement.collector} />
              <label className="block text-sm">Dated observation or evidence note<textarea required name="note" maxLength={2000} rows={3}
                className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2" /></label>
            </SbaActionForm>}
        </div>)}
      </section>
      <section><h3 className="mb-4 text-xl font-semibold">Score rubric and give feedback</h3>
        <SbaScoreForm recordId={recordId} record={row.record} task={row.task.assessment}
          requirements={row.task.evidenceRequirements} /></section>
    </>}
    {report && <section className="rounded-lg border border-border bg-card p-5">
      <h3 className="text-xl font-semibold">Learner report</h3>
      <p className="mt-2 text-sm">{report.awardedMarks} / {report.attainableMarks} marks</p>
      <p className="mt-3 whitespace-pre-wrap text-sm">{report.teacherFeedback}</p>
      <a href={`/api/teacher/sba/records/${recordId}/pdf`} className="mt-4 inline-block text-sm font-semibold text-accent underline">Download learner report PDF</a>
    </section>}
  </main>;
}
