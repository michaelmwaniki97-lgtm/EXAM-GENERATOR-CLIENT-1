import { NoteLibrary } from "@/components/teacher-notes/note-library";
import { inputClass, labelClass } from "@/components/ui/field-styles";
import type { WizardData, Strand } from "./types";
import { useEffect, useState } from "react";
import { getConfirmedScanPackage, listScanSessions } from "@/app/actions/scan-to-exam";
import { ScanToExamWorkspace } from "@/components/scan-to-exam/scan-to-exam-workspace";
export function StepTeachingNotes({ data, onChange, strands }: {
    data: WizardData;
    onChange: (patch: Partial<WizardData>) => void;
    strands: Strand[];
}) {
    const [scans,setScans]=useState<Awaited<ReturnType<typeof listScanSessions>>>([]),[uploadOpen,setUploadOpen]=useState(false);
    const [scanError,setScanError]=useState("");
    useEffect(()=>{void listScanSessions().then(setScans).catch(()=>setScans([]));},[]);
    const selectedScan = scans.find(s => s.id === data.scanSessionId);
    const staleScan = Boolean(data.sourceMode === "teacher_scan" && data.scanSessionId && scans.length && (!selectedScan || selectedScan.status !== "reviewed" || selectedScan.reviewedRevision !== data.scanEvidenceRevision || selectedScan.gradeId !== data.gradeId || selectedScan.subjectId !== data.subjectId));
    const taught = data.scopeConfirmed
        ? (data.taughtTopicIds ?? [])
        : data.topicIds;
    const topics = strands.flatMap(s => s.sub_strands).filter(t => data.topicIds.includes(t.id));
    return <div className="space-y-7">
    <div>
    <h3 className="mb-3 font-semibold">Assessment source</h3>
    <label className="mr-5 text-sm"><input type="radio" checked={(data.sourceMode??"textbook")==="textbook"} onChange={()=>onChange({sourceMode:"textbook",scanSessionId:"",scanEvidenceRevision:undefined})}/> Authorized textbook</label>
    <label className="text-sm"><input type="radio" checked={data.sourceMode==="teacher_scan"} onChange={()=>onChange({sourceMode:"teacher_scan",textbookId:"",textbookName:"",noteIds:[],noteTitles:[]})}/> Confirmed scanned material</label>
    {data.sourceMode==="teacher_scan"&&<select className={`${inputClass} mt-2`} value={`${data.scanSessionId??""}:${data.scanEvidenceRevision??""}`} onChange={e=>{const chosen=scans.find(s=>`${s.id}:${s.reviewedRevision}`===e.target.value);if(!chosen?.reviewedRevision)return;setScanError("");void getConfirmedScanPackage(chosen.id,chosen.reviewedRevision,data.gradeId,data.subjectId).then(pkg=>onChange({scanSessionId:pkg.id,scanEvidenceRevision:pkg.revision,scanPackageTitle:pkg.title,scanAssessmentInstructions:pkg.assessmentInstructions,scanEvidenceSummary:pkg.evidenceSummary,scanEvidenceOptions:pkg.evidenceOptions,scanVisualOptions:pkg.visualOptions,sectionSourceAssignments:undefined})).catch(error=>setScanError(error instanceof Error?error.message:"Could not load confirmed scan evidence."));}}><option value=":">Choose confirmed package</option>{scans.filter(s=>s.status==="reviewed"&&s.reviewedRevision&&s.gradeId===data.gradeId&&s.subjectId===data.subjectId).map(s=><option key={s.id} value={`${s.id}:${s.reviewedRevision}`}>{s.title} · revision {s.reviewedRevision}</option>)}</select>}
    {scanError&&<p role="alert" className="mt-2 text-sm text-red-800">{scanError}</p>}
    {staleScan && <p role="alert" className="mt-2 border border-amber-600 p-2 text-sm text-amber-900">This collection no longer matches the selected grade, subject, or confirmed revision. Choose a matching collection and review its pages before continuing.</p>}
    <button type="button" className="ml-3 text-sm font-semibold text-accent" onClick={()=>{if(uploadOpen)void listScanSessions().then(setScans).catch(()=>{});setUploadOpen(!uploadOpen);}}>{uploadOpen?"Close scan review":"Review or add scan pages"}</button>
    {data.sourceMode === "teacher_scan" && <p className="mt-2 text-xs text-foreground/65">Only collections confirmed for {data.gradeName} · {data.subjectName} appear here. For an older unclassified collection, <a className="underline" href="/teacher/scan-to-exam">set its teaching context in Scan collections</a> and reconfirm it.</p>}
    {uploadOpen&&<div className="mt-4 border border-border p-3"><ScanToExamWorkspace teachingContext={{gradeId:data.gradeId,subjectId:data.subjectId}} onEvidenceConfirmed={pkg=>{onChange({sourceMode:"teacher_scan",scanSessionId:pkg.id,scanEvidenceRevision:pkg.revision,scanPackageTitle:pkg.title,scanAssessmentInstructions:pkg.assessmentInstructions,scanEvidenceSummary:pkg.evidenceSummary,scanEvidenceOptions:pkg.evidenceOptions,scanVisualOptions:pkg.visualOptions,sectionSourceAssignments:undefined});void listScanSessions().then(setScans).catch(()=>{});setUploadOpen(false);}}/></div>}
    {data.sourceMode==="teacher_scan"&&<p className="mt-3 rounded border border-accent/20 bg-accent/5 p-3 text-sm text-foreground/75">To assign specific reviewed pages and instructions to paper sections, finish Assessment and Settings, then use <strong>Assign sources by paper section</strong> at the top of Review (Step 7). The sections follow the selected paper plan.</p>}
    </div>
    <div>
    <h2 className="editorial-heading text-2xl">Teaching notes are optional</h2>
    <p className="mt-2 max-w-2xl text-sm leading-6 text-foreground/70">{data.sourceMode === "teacher_scan" ? "Continue without notes to use your confirmed reviewed text. You can narrow the taught scope below; section page assignments are available on Review." : "Continue without notes to use your selected curriculum topics and required textbook. Selecting notes adds private classroom evidence. Your selected topics are the default taught scope; you can narrow them below."}</p>
    </div>
 <fieldset>
    <legend className={labelClass}>Taught curriculum areas</legend>
    <div className="divide-y divide-border border-y border-border">{topics.map(t => <label key={t.id} className="flex min-h-12 items-center gap-3 text-sm">
        <input type="checkbox" checked={taught.includes(t.id)} onChange={e =>
          onChange({
            taughtTopicIds: e.target.checked
              ? [...taught, t.id]
              : taught.filter(id => id !== t.id),
            scopeConfirmed: true,
            noteIds: [],
            noteTitles: [],
          })
        }/>
        <span>{t.name}</span>
        <span className="ml-auto text-xs text-foreground/50">{taught.includes(t.id) ? 'Taught' : 'Excluded'}</span>
        </label>)}</div>
    </fieldset>
 <label className={labelClass}>Within those areas, what was covered?<textarea className={inputClass} maxLength={1200} rows={3} value={data.scopeDescription ?? ''} onChange={e => onChange({ scopeDescription: e.target.value })} placeholder="For a broad topic, describe the sections, methods or examples you taught."/>
    </label>
 <label className={labelClass}>Anything else to exclude?<textarea className={inputClass} maxLength={1200} rows={2} value={data.scopeExclusions ?? ''} onChange={e => onChange({ scopeExclusions: e.target.value })} placeholder="Name untaught sections within a selected area."/>
    </label>
 <div>
    <h3 className="mb-3 font-semibold">Teaching notes (optional)</h3>
    <NoteLibrary key={`${data.gradeId}-${data.subjectId}-${data.textbookId}`} preset={{ gradeId: data.gradeId, subjectId: data.subjectId, textbookId: data.textbookId, topicIds: taught }} selected={data.noteIds ?? []} onSelect={(noteIds, noteTitles) => onChange({ noteIds, noteTitles })}/>
    </div>

 </div>;
}
