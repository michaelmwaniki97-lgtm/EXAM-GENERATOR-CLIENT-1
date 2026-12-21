"use client";
import { useEffect, useState, useTransition, type PointerEvent } from "react";
import {
  addScanSelection,
  archiveScanSession,
  approveScanPageText,
  createScanCrop,
  createScanSession,
  extractScanPage,
  extractScanPageWithAi,
  getScanVisualCapability,
  getConfirmedScanPackage,
  listArchivedScanSessions,
  listScanSessions,
  moveScanPage,
  removeScanPage,
  removeScanSelection,
  replaceScanPage,
  reviewScanEvidence,
  restoreScanSession,
  setScanTeachingContext,
  rotateScanPage,
  saveScanAssessmentInstructions,
  saveScanTranscription,
  uploadScanPages,
  type ScanActionState,
} from "@/app/actions/scan-to-exam";
import { compileScanTextEvidence, compileScanVisualEvidence, snapshotScanEvidence } from "@/lib/scan-to-exam/evidence-compiler";
import { MAX_ACTIVE_SCAN_SESSIONS, MAX_SCAN_IMAGES, MAX_SCAN_UPLOAD_BATCH } from "@/lib/scan-to-exam/config";
import { listWizardGrades } from "@/app/actions/catalog";
import { listWizardSubjects } from "@/app/actions/curriculum";
type Sessions = Awaited<ReturnType<typeof listScanSessions>>;
type ArchivedSessions = Awaited<ReturnType<typeof listArchivedScanSessions>>;
export type ConfirmedScanPackage = Awaited<ReturnType<typeof getConfirmedScanPackage>>;
const run = (
  fn: (s: ScanActionState, f: FormData) => Promise<ScanActionState>,
  form: FormData,
  set: (s: string) => void,
  start: (fn: () => void) => void,
  refresh: () => Promise<void>,
) =>
  start(() => {
    void fn(undefined, form)
      .then(async (r) => {
        set(r?.message ?? "");
        await refresh();
      })
      .catch(() => set("Request failed. Retry."));
  });
export function ScanToExamWorkspace({ onEvidenceConfirmed, teachingContext }: { onEvidenceConfirmed?: (value: ConfirmedScanPackage) => void; teachingContext?: { gradeId: string; subjectId: string } } = {}) {
  const [sessions, setSessions] = useState<Sessions>([]),
    [archivedSessions, setArchivedSessions] = useState<ArchivedSessions>([]),
    [open, setOpen] = useState(""),
    [message, setMessage] = useState(""),
    [visualAvailable, setVisualAvailable] = useState(false),
    [authorizeVisual, setAuthorizeVisual] = useState(false),
    [pending, start] = useTransition();
  const [grades, setGrades] = useState<{id:string;name:string}[]>([]);
  const [subjects, setSubjects] = useState<{id:string;name:string}[]>([]);
  const [gradeId, setGradeId] = useState(teachingContext?.gradeId ?? "");
  const [subjectId, setSubjectId] = useState(teachingContext?.subjectId ?? "");
  const [archiveFeedback, setArchiveFeedback] = useState<{sessionId:string;result:NonNullable<ScanActionState>}|null>(null);
  const [ocrSelected,setOcrSelected] = useState<string[]>([]);
  const [ocrBusy,setOcrBusy] = useState(false);
  const [ocrStatus,setOcrStatus] = useState<Record<string,string>>({});
  useEffect(() => { if (teachingContext) { setGradeId(teachingContext.gradeId); setSubjectId(teachingContext.subjectId); } }, [teachingContext?.gradeId, teachingContext?.subjectId]);
  useEffect(() => { void listWizardGrades().then(result => { if(result.data)setGrades(result.data); }); }, []);
  useEffect(() => { if(!gradeId){setSubjects([]);return;} void listWizardSubjects(gradeId).then(result=>setSubjects(result.data??[])); }, [gradeId]);
  const refresh = async () => { const [active, archived] = await Promise.all([listScanSessions(), listArchivedScanSessions()]); setSessions(active); setArchivedSessions(archived); };
  useEffect(() => {
    void refresh().catch(() => setMessage("Could not load private scans."));
    void getScanVisualCapability().then(setVisualAvailable).catch(() => setVisualAvailable(false));
  }, []);
  const visibleSessions = teachingContext ? sessions.filter(s => s.gradeId === teachingContext.gradeId && s.subjectId === teachingContext.subjectId) : sessions;
  const session = visibleSessions.find((s) => s.id === open) ?? visibleSessions[0];
  const atSessionLimit = sessions.length >= MAX_ACTIVE_SCAN_SESSIONS;
  let readiness = "";
  if (session) {
    try {
      const snapshot = snapshotScanEvidence(session, authorizeVisual);
      const visuals = authorizeVisual ? compileScanVisualEvidence(snapshot, session.id) : [];
      compileScanTextEvidence(snapshot, session.id, visuals.length > 0);
      if (authorizeVisual && !visuals.length) throw new Error("Select at least one exact diagram crop, or turn off visual generation.");
    }
    catch (error) { readiness = error instanceof Error ? error.message : "Review the selected text before confirmation."; }
  }
  const confirmEvidence = async (form: FormData) => {
    const sessionId = String(form.get("sessionId") ?? "");
    const result = await reviewScanEvidence(undefined, form);
    setMessage(result?.message ?? "");
    if (!result?.ok) return;
    const fresh = await listScanSessions();
    setSessions(fresh);
    const confirmed = fresh.find((candidate) => candidate.id === sessionId);
    if (!confirmed?.reviewedRevision || confirmed.status !== "reviewed") throw new Error("Evidence confirmation did not produce a reviewed revision.");
    const packageDetails = await getConfirmedScanPackage(confirmed.id, confirmed.reviewedRevision, teachingContext?.gradeId, teachingContext?.subjectId);
    onEvidenceConfirmed?.(packageDetails);
  };
  const extractPages = async (pageIds:string[]) => {
    if (!session || ocrBusy || !pageIds.length) return;
    setOcrBusy(true);
    for (const pageId of pageIds) {
      const page = session.pages.find(candidate=>candidate.id===pageId);
      if (!page) continue;
      const box = document.getElementById(`scan-transcription-${pageId}`) as HTMLTextAreaElement | null;
      const hasText = Boolean(box?.value.trim() || page.correctedText.trim() || page.extractedText.trim());
      if (hasText && !window.confirm(`Replace the transcription for Page ${page.position+1}? The existing text will remain in its previous version, and this collection will require review again.`)) {
        setOcrStatus(current=>({...current,[pageId]:"Replacement cancelled"}));
        continue;
      }
      setOcrStatus(current=>({...current,[pageId]:"Extracting printed text…"}));
      const form = new FormData();
      form.set("sessionId",session.id);form.set("pageId",pageId);form.set("pageVersionId",page.versionId);
      if (hasText) form.set("replaceExisting","yes");
      try {
        const result = await extractScanPage(undefined,form);
        setOcrStatus(current=>({...current,[pageId]:result?.ok?"Text extracted — review required":`Extraction failed — ${result?.message??"retry available"}`}));
        if (result?.ok) await refresh();
      } catch {
        setOcrStatus(current=>({...current,[pageId]:"Extraction failed — retry available"}));
      }
    }
    setOcrBusy(false);
    setOcrSelected([]);
  };
  return (
    <div className="mt-8 space-y-6">
      {message && (
        <p
          role="status"
          className="border-l-2 border-accent bg-card p-3 text-sm"
        >
          {message}
        </p>
      )}
      <form
        action={(f) => run(createScanSession, f, setMessage, start, refresh)}
        className="grid gap-3 border border-border bg-card p-5 sm:grid-cols-[1fr_auto]"
      >
        <input type="hidden" name="gradeId" value={gradeId}/><input type="hidden" name="subjectId" value={subjectId}/>
        {!teachingContext && <div className="sm:col-span-2 flex flex-wrap gap-3"><label className="text-sm">Grade<select className="ml-2 border p-2" value={gradeId} onChange={e=>{setGradeId(e.target.value);setSubjectId("");}} required><option value="">Choose grade</option>{grades.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label className="text-sm">Subject<select className="ml-2 border p-2" value={subjectId} onChange={e=>setSubjectId(e.target.value)} required><option value="">Choose subject</option>{subjects.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label></div>}
        <label className="text-sm font-semibold">
          New scan session
          <input
            name="title"
            required
            maxLength={180}
            placeholder="e.g. My geometry worksheet"
            className="mt-2 block w-full border border-border bg-background px-3 py-2"
          />
        </label>
        <label className="flex items-center gap-2 text-sm sm:mt-7">
          <input required name="permission" type="checkbox" />I have permission
          to use this material.
        </label>
        <button
          disabled={pending || atSessionLimit}
          className="min-h-11 bg-accent px-5 text-sm font-semibold text-white disabled:opacity-40"
        >
          Create private session
        </button>
      </form>
      {atSessionLimit && <p role="status" className="text-sm text-foreground/70">You have {MAX_ACTIVE_SCAN_SESSIONS} active scan collections. Archive one below to make room for a new scan. Saved exam plans that use a scan protect it from archiving.</p>}
      <div className="flex flex-wrap gap-2">
        {visibleSessions.map((s) => (
          <button
            key={s.id}
            onClick={() => { setOpen(s.id); setArchiveFeedback(null); }}
            className={`border px-3 py-2 text-sm ${session?.id === s.id ? "border-accent bg-card" : "border-border"}`}
          >
            {s.title} · {s.status}
          </button>
        ))}
      </div>
      {archivedSessions.length > 0 && <section className="space-y-2 border border-border p-4"><h2 className="text-sm font-semibold">Archived collections</h2><p className="text-xs text-foreground/65">Restoring uses one active collection slot.</p>{archivedSessions.map(item => <form key={item.id} action={f => run(restoreScanSession,f,setMessage,start,refresh)} className="flex flex-wrap items-center justify-between gap-2 border-t border-border py-2"><input type="hidden" name="sessionId" value={item.id}/><span className="text-sm">{item.title}</span><button disabled={pending || atSessionLimit} className="min-h-10 border border-border px-3 text-sm disabled:opacity-40">Restore</button></form>)}</section>}
      {session && (
        <section className="space-y-5 border border-border bg-card p-5">
          {(!session.gradeId || !session.subjectId) && <form action={f=>run(setScanTeachingContext,f,setMessage,start,refresh)} className="border border-amber-600 p-3 space-y-2"><input type="hidden" name="sessionId" value={session.id}/><input type="hidden" name="gradeId" value={gradeId}/><input type="hidden" name="subjectId" value={subjectId}/><p className="text-sm">This older collection has no teaching context. Choose its actual grade and subject, then reconfirm its evidence.</p>{!teachingContext&&<p className="text-xs">Use the grade and subject selectors above.</p>}<button disabled={!gradeId||!subjectId||pending} className="border px-3 py-2 text-sm">Set teaching context</button></form>}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold">{session.title}</h2>
              <p className="text-xs text-foreground/65">
                Private teacher-owned source material. Each edit saves immediately; reopen this collection to continue later.
              </p>
            </div>
            <div className="space-y-2">
              <form action={(f) => start(() => { setArchiveFeedback(null); setMessage(""); void archiveScanSession(undefined, f).then(async result => { const feedback=result??{ok:false,message:"Could not archive scan session."}; setArchiveFeedback({sessionId:session.id,result:feedback}); if (feedback.ok) { setMessage(feedback.message); setOpen(""); await refresh(); } }).catch(() => setArchiveFeedback({sessionId:session.id,result:{ok:false,message:"Could not archive scan session."}})); })}>
                <input type="hidden" name="sessionId" value={session.id} />
                <button disabled={pending} className="min-h-10 border border-border px-4 text-sm font-semibold disabled:opacity-40">Archive session</button>
              </form>
              {archiveFeedback?.sessionId===session.id && !archiveFeedback.result.ok && <div role="alert" className="max-w-md border border-amber-600 p-3 text-sm text-amber-900">
                <p>{archiveFeedback.result.message}</p>
                {archiveFeedback.result.blockingPlanId && <p className="mt-2">Blocking plan: <a className="font-semibold underline" href={`/teacher/exams/new?draft=${encodeURIComponent(archiveFeedback.result.blockingPlanId)}`}>{archiveFeedback.result.blockingPlanId}</a>{archiveFeedback.result.blockingPlanCount && archiveFeedback.result.blockingPlanCount>1 ? ` (${archiveFeedback.result.blockingPlanCount} plans use this collection)` : ""}</p>}
              </div>}
            </div>
            <form
              action={(f) => start(() => { void confirmEvidence(f).catch(() => setMessage("Could not confirm evidence. Retry.")); })}
            >
              <input type="hidden" name="sessionId" value={session.id} />
              <label className="mb-2 flex max-w-md items-start gap-2 text-xs"><input type="checkbox" name="authorizeVisualGeneration" checked={authorizeVisual} disabled={!visualAvailable} onChange={event=>setAuthorizeVisual(event.target.checked)} />I authorize sending selected exact crops to the configured Anthropic image-capable model for this exam. I will review every visual question and marking answer.</label>
              <button
                disabled={pending || Boolean(readiness)}
                className="min-h-10 border border-accent px-4 text-sm font-semibold"
              >
                Confirm evidence package
              </button>
            </form>
          </div>
          {readiness && <p role="alert" className="border border-amber-600 p-3 text-sm text-amber-900">{readiness}</p>}
          {!visualAvailable && <p className="text-xs text-foreground/65">Image input is not configured for this model. Reviewed text remains available; crop-only confirmation is gated.</p>}
          <p className="text-xs text-foreground/65">Reviewed text is sent only when selected. Exact crops are sent only with the separate image authorization above; reference and excluded crops remain private.</p>
          <form
            action={(f) =>
              run(saveScanAssessmentInstructions, f, setMessage, start, refresh)
            }
          >
            <input type="hidden" name="sessionId" value={session.id} />
            <label className="block text-sm font-semibold">
              What exactly do you want students to be tested on?
              <textarea
                name="instructions"
                defaultValue={session.assessmentInstructions}
                maxLength={5000}
                placeholder="Skills, concepts, question types, difficulty, emphasis/avoidances, marks, and diagram instructions."
                className="mt-2 block min-h-24 w-full border border-border p-2 text-sm"
              />
            </label>
            <button
              disabled={pending}
              className="mt-2 border px-3 py-1 text-xs"
            >
              Save instructions
            </button>
          </form>
          <form
            action={(f) => run(uploadScanPages, f, setMessage, start, refresh)}
            className="flex flex-wrap items-end gap-3 border-y border-border py-4"
          >
            <input type="hidden" name="sessionId" value={session.id} />
            <label className="text-sm">
              Add pictures ({session.pages.length}/{MAX_SCAN_IMAGES}) in batches of up to {MAX_SCAN_UPLOAD_BATCH}
              <input
                required
                multiple
                name="images"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="ml-2 text-xs"
              />
            </label>
            <button
              disabled={pending || session.pages.length >= MAX_SCAN_IMAGES}
              className="min-h-10 bg-accent px-4 text-sm font-semibold text-white disabled:opacity-40"
            >
              Store privately
            </button>
          </form>
          <SelectionReview
            session={session}
            pending={pending}
            start={start}
            refresh={refresh}
            message={setMessage}
          />
          <div className="flex flex-wrap items-center gap-3 border-y border-border py-3 text-sm">
            <button type="button" className="border border-accent px-3 py-2 disabled:opacity-40" disabled={ocrBusy || !ocrSelected.length} onClick={()=>void extractPages(ocrSelected)}>Extract Text from selected pages</button>
            <span>Local printed-text OCR · one page at a time · review every result before approval</span>
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            {session.pages.map((p, i) => (
              <article
                key={p.id}
                className="space-y-3 border border-border p-4"
              >
                <div className="flex justify-between gap-2">
                  <strong>
                    Page {i + 1}: {p.filename}
                  </strong>
                  <span className="text-xs">
                    {p.rotation}° · {p.extractionStatus}
                  </span>
                </div>
                <a href={`/api/teacher/scan-to-exam/${session.id}/pages/${p.id}`} target="_blank" rel="noopener noreferrer" className="inline-block text-xs underline">Preview full picture</a>
                <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={ocrSelected.includes(p.id)} onChange={e=>setOcrSelected(current=>e.target.checked?[...current,p.id]:current.filter(id=>id!==p.id))} />Select for text extraction</label>
                <p role="status" className="text-xs text-foreground/70">{p.extractionStatus==="corrected"?"Reviewed transcription saved":ocrStatus[p.id] || (p.extractionStatus==="machine_extracted"?"Text extracted — review required":"Ready to extract")}</p>
                <p className="text-xs text-foreground/70">{session.selections.some(s => s.pageVersionId === p.versionId && s.type === "exclude_page") ? "Excluded from generation" : session.selections.some(s => s.pageVersionId === p.versionId && (s.type === "whole_page" || s.type === "text_span")) ? (p.extractionStatus === "corrected" && p.correctedText.trim() ? "Reviewed text selected for generation" : "Selected but not ready: save a nonempty correction") : p.extractionStatus === "corrected" && p.correctedText.trim() ? "Reviewed text available; include this page or a passage" : "Not ready: transcribe, save, and select this page"}</p>
                <PageSelections
                  session={session}
                  page={p}
                  pending={pending}
                  start={start}
                  refresh={refresh}
                  message={setMessage}
                />
                <CropEditor
                  sessionId={session.id}
                  page={p}
                  onMessage={setMessage}
                  pending={pending}
                  start={start}
                  refresh={refresh}
                />
                <div className="flex flex-wrap gap-2 text-xs">
                  <button type="button" className="border border-accent px-2 py-1 disabled:opacity-40" disabled={ocrBusy || pending} onClick={()=>void extractPages([p.id])}>Extract Text</button>
                  <form action={f => run(rotateScanPage,f,setMessage,start,refresh)}><input type="hidden" name="sessionId" value={session.id}/><input type="hidden" name="pageId" value={p.id}/><input type="hidden" name="delta" value="-90"/><button disabled={pending} className="border px-2 py-1 disabled:opacity-40">Rotate left</button></form>
                  <form action={f => run(rotateScanPage,f,setMessage,start,refresh)}><input type="hidden" name="sessionId" value={session.id}/><input type="hidden" name="pageId" value={p.id}/><input type="hidden" name="delta" value="90"/><button disabled={pending} className="border px-2 py-1 disabled:opacity-40">Rotate right</button></form>
                  <form action={f => run(moveScanPage,f,setMessage,start,refresh)}><input type="hidden" name="sessionId" value={session.id}/><input type="hidden" name="pageId" value={p.id}/><input type="hidden" name="direction" value="-1"/><button disabled={pending || i===0} className="border px-2 py-1 disabled:opacity-40">Move up</button></form>
                  <form action={f => run(moveScanPage,f,setMessage,start,refresh)}><input type="hidden" name="sessionId" value={session.id}/><input type="hidden" name="pageId" value={p.id}/><input type="hidden" name="direction" value="1"/><button disabled={pending || i===session.pages.length-1} className="border px-2 py-1 disabled:opacity-40">Move down</button></form>
                  <form action={f => run(replaceScanPage,f,setMessage,start,refresh)} className="flex flex-wrap items-center gap-1"><input type="hidden" name="sessionId" value={session.id}/><input type="hidden" name="pageId" value={p.id}/><input required type="file" name="image" accept="image/jpeg,image/png,image/webp" className="max-w-44 text-xs"/><button disabled={pending} className="border px-2 py-1">Replace blurry picture</button></form>
                  <form
                    action={(f) =>
                      run(extractScanPageWithAi, f, setMessage, start, refresh)
                    }
                    className="space-y-2"
                  >
                    <input type="hidden" name="sessionId" value={session.id} />
                    <input type="hidden" name="pageId" value={p.id} />
                    <input type="hidden" name="pageVersionId" value={p.versionId} />
                    <label className="flex max-w-sm items-start gap-2 text-xs">
                      <input required type="checkbox" name="authorizeAiExtraction" />
                      Send this page image to the configured AI provider for transcription. I will review and correct the result before using it.
                    </label>
                    <button className="border px-2 py-1" disabled={pending}>
                      Extract text with AI
                    </button>
                  </form>
                  <form
                    action={(f) =>
                      run(removeScanPage, f, setMessage, start, refresh)
                    }
                  >
                    <input type="hidden" name="sessionId" value={session.id} />
                    <input type="hidden" name="pageId" value={p.id} />
                    <button
                      className="px-2 py-1 text-red-800"
                      disabled={pending}
                    >
                      Remove
                    </button>
                  </form>
                </div>
                {p.uncertainNotes.length > 0 && <div className="border border-amber-600 p-2 text-xs">
                  <strong>Check these unclear areas:</strong>
                  <ul className="mt-1 list-disc pl-4">{p.uncertainNotes.map((note, index) => <li key={index}>{note}</li>)}</ul>
                </div>}
                <form
                  action={(f) =>
                    run(saveScanTranscription, f, setMessage, start, refresh)
                  }
                >
                  <input type="hidden" name="sessionId" value={session.id} />
                  <input type="hidden" name="pageId" value={p.id} />
                  <input type="hidden" name="pageVersionId" value={p.versionId} />
                  <label className="block text-xs font-semibold">
                    Corrected transcription
                    <textarea
                      key={p.versionId}
                      id={`scan-transcription-${p.id}`}
                      name="text"
                      defaultValue={p.correctedText || p.extractedText}
                      className="mt-1 block min-h-24 w-full border border-border p-2 text-sm"
                    />
                  </label>
                  <p className="mt-1 text-xs text-amber-800">Check mathematical symbols, fractions, exponents and tables against the original image. OCR may misread them.</p>
                  <button
                    className="mt-2 border px-3 py-1 text-xs"
                    disabled={pending}
                  >
                    Save correction
                  </button>
                </form>
                {p.extractionStatus === "corrected" && p.correctedText.trim() && (
                  <form action={(f) => run(approveScanPageText, f, setMessage, start, refresh)}>
                    <input type="hidden" name="sessionId" value={session.id} />
                    <input type="hidden" name="pageId" value={p.id} />
                    <input type="hidden" name="pageVersionId" value={p.versionId} />
                    <button className="border border-accent px-3 py-1 text-xs" disabled={pending}>
                      Approve this page text for exam evidence
                    </button>
                  </form>
                )}
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
function CropEditor({
  sessionId,
  page,
  onMessage,
  pending,
  start,
  refresh,
}: {
  sessionId: string;
  page: Sessions[number]["pages"][number];
  onMessage: (x: string) => void;
  pending: boolean;
  start: (f: () => void) => void;
  refresh: () => Promise<void>;
}) {
  const [bounds, setBounds] = useState({
      x: 0.1,
      y: 0.1,
      width: 0.5,
      height: 0.5,
    }),
    [startPoint, setStartPoint] = useState<{ x: number; y: number } | null>(
      null,
    );
  const point = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)),
      y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)),
    };
  };
  return (
    <div className="space-y-2">
      <div
        className="relative inline-block max-w-full touch-none overflow-hidden bg-muted"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setStartPoint(point(e)); }}
        onPointerMove={(e) => {
          if (!startPoint) return;
          const p = point(e);
          setBounds({
            x: Math.min(startPoint.x, p.x),
            y: Math.min(startPoint.y, p.y),
            width: Math.abs(p.x - startPoint.x),
            height: Math.abs(p.y - startPoint.y),
          });
        }}
        onPointerUp={() => setStartPoint(null)}
        onPointerCancel={() => setStartPoint(null)}
      >
        <img
          draggable={false}
          src={`/api/teacher/scan-to-exam/${sessionId}/pages/${page.id}`}
          alt="Private scan page"
          className="block max-h-80 max-w-full select-none object-contain"
          style={{ transform: `rotate(${page.rotation}deg)` }}
        />
        <span
          aria-hidden
          className="pointer-events-none absolute border-2 border-accent bg-accent/15"
          style={{
            left: `${bounds.x * 100}%`,
            top: `${bounds.y * 100}%`,
            width: `${bounds.width * 100}%`,
            height: `${bounds.height * 100}%`,
          }}
        />
      </div>
      <p className="text-xs text-foreground/65">
        Drag on the image to draw or adjust a crop. Fine-tune the normalized
        selection below; the server crops the private original.
      </p>
      {page.rotation !== 0 && <p className="text-xs text-amber-800">Rotate this page back to 0° before saving a crop. Rotation changes the page version, so review its evidence again.</p>}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {(["x", "y", "width", "height"] as const).map((k) => (
          <label key={k} className="text-xs">
            {k}
            <input
              type="number"
              min="0"
              max="1"
              step="0.01"
              value={bounds[k]}
              onChange={(e) =>
                setBounds({ ...bounds, [k]: Number(e.target.value) })
              }
              className="block w-full border border-border p-1"
            />
          </label>
        ))}
      </div>
      <form
        action={(f) => {
          f.set("bounds", JSON.stringify(bounds));
          run(createScanCrop, f, onMessage, start, refresh);
        }}
        className="flex flex-wrap gap-2"
      >
        <input type="hidden" name="sessionId" value={sessionId} />
        <input type="hidden" name="pageId" value={page.id} />
        <input type="hidden" name="pageVersionId" value={page.versionId} />
        <input
          required
          name="name"
          maxLength={180}
          placeholder="Crop name"
          className="border border-border p-2 text-xs"
        />
        <input
          name="instructions"
          maxLength={2000}
          placeholder="How should this be used in an exam?"
          className="min-w-56 border border-border p-2 text-xs"
        />
        <button
          disabled={pending || page.rotation !== 0}
          className="border border-accent px-3 text-xs"
        >
          Save crop
        </button>
      </form>
    </div>
  );
}
function PageSelections({
  session,
  page,
  pending,
  start,
  refresh,
  message,
}: {
  session: Sessions[number];
  page: Sessions[number]["pages"][number];
  pending: boolean;
  start: (f: () => void) => void;
  refresh: () => Promise<void>;
  message: (x: string) => void;
}) {
  const text = page.correctedText || page.extractedText;
  const select = (type: string, f: FormData) => {
    f.set("type", type);
    f.set("sessionId", session.id);
    f.set("pageId", page.id);
    f.set("pageVersionId", page.versionId);
    run(addScanSelection, f, message, start, refresh);
  };
  return (
    <div className="space-y-2 border-y border-border py-2">
      <p className="text-xs font-semibold">Use this page as evidence</p>
      <div className="flex gap-2">
        <form action={(f) => select("whole_page", f)}>
          <button className="border px-2 py-1 text-xs" disabled={pending}>
            Include whole page
          </button>
        </form>
        <form action={(f) => select("exclude_page", f)}>
          <button className="border px-2 py-1 text-xs" disabled={pending}>
            Exclude page
          </button>
        </form>
      </div>
      {text && (
        <form
          action={(f) => select("text_span", f)}
          className="grid grid-cols-2 gap-2 text-xs"
        >
          <label>
            From
            <input
              name="textStart"
              type="number"
              min="0"
              defaultValue="0"
              className="block w-full border p-1"
            />
          </label>
          <label>
            To
            <input
              name="textEnd"
              type="number"
              min="1"
              defaultValue={text.length}
              className="block w-full border p-1"
            />
          </label>
          <input
            name="instructions"
            placeholder="Passage instruction"
            className="col-span-2 border p-1"
          />
          <button className="border px-2 py-1" disabled={pending}>
            Include text span
          </button>
        </form>
      )}
      {text && (
        <form action={(f) => select("exclude_text_span", f)} className="grid grid-cols-2 gap-2 text-xs">
          <label>Exclude from character<input name="textStart" type="number" min="0" defaultValue="0" className="block w-full border p-1" /></label>
          <label>Through character<input name="textEnd" type="number" min="1" defaultValue={text.length} className="block w-full border p-1" /></label>
          <button className="border px-2 py-1" disabled={pending}>Exclude text span</button>
        </form>
      )}
    </div>
  );
}
function SelectionReview({
  session,
  pending,
  start,
  refresh,
  message,
}: {
  session: Sessions[number];
  pending: boolean;
  start: (f: () => void) => void;
  refresh: () => Promise<void>;
  message: (x: string) => void;
}) {
  return (
    <section className="border border-border p-4">
      <h3 className="font-semibold">Evidence review</h3>
      <p className="mt-1 text-xs text-foreground/65">
        {session.permissionConfirmed
          ? "Permission confirmed."
          : "Permission confirmation missing."}{" "}
        Selections are pinned to the source version; stale ones must be
        reselected.
      </p>
      <div className="mt-3 space-y-2">
        {session.selections.map((s) => (
          <div
            key={s.id}
            className={`flex items-center justify-between gap-2 border p-2 text-xs ${s.stale ? "border-red-700" : "border-border"}`}
          >
            <span>
              {s.stale ? "STALE · " : ""}
              {s.type}
              {s.cropMode ? ` (${s.cropMode})` : ""}
              {s.textStart !== undefined
                ? ` · characters ${s.textStart}-${s.textEnd}`
                : ""}
            </span>
            <form
              action={(f) =>
                run(removeScanSelection, f, message, start, refresh)
              }
            >
              <input type="hidden" name="sessionId" value={session.id} />
              <input type="hidden" name="selectionId" value={s.id} />
              <button disabled={pending} className="text-red-800">
                Remove
              </button>
            </form>
          </div>
        ))}
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {session.crops.map((c) => (
          <form
            key={c.id}
            action={(f) => run(addScanSelection, f, message, start, refresh)}
            className="border p-2 text-xs"
          >
            <input type="hidden" name="sessionId" value={session.id} />
            <input type="hidden" name="type" value="crop" />
            <input type="hidden" name="cropId" value={c.id} />
            <strong>{c.name}</strong>
            <img
              src={`/api/teacher/scan-to-exam/${session.id}/crops/${c.id}`}
              alt={c.name}
              className="my-1 h-20 w-full object-contain"
            />
            <select
              name="cropMode"
              defaultValue="exact"
              className="w-full border p-1"
            >
              <option value="exact">Keep exact crop for future visual use</option>
              <option value="reference">Keep as visual reference</option>
              <option value="exclude">Do not use this crop</option>
            </select>
            <input
              name="instructions"
              defaultValue={c.instructions}
              placeholder="Crop-specific instruction"
              className="mt-1 w-full border p-1"
            />
            <button disabled={pending} className="mt-1 border px-2 py-1">
              Save diagram choice
            </button>
          </form>
        ))}
      </div>
      {!session.selections.length && (
        <p className="mt-3 text-sm text-amber-800">
          Select reviewed text, or select an exact crop and authorize image-capable generation before confirmation.
        </p>
      )}
    </section>
  );
}
