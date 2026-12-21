"use client";
import { useEffect, useState } from "react";
import { listEligiblePrescribedWorks } from "@/app/actions/prescribed-texts";
import { inputClass, labelClass } from "@/components/ui/field-styles";
import type { WizardData } from "./types";
import { prescribedTextSelectorState } from "./prescribed-text-state";
import type { PrescribedTextRecord } from "@/lib/prescribed-texts/registry";

export function PrescribedTextSelector({ data, componentCode, onChange }: { data: WizardData; componentCode: string | null; onChange: (patch: Partial<WizardData>) => void }) {
  const [works, setWorks] = useState<PrescribedTextRecord[]>([]); const [loading, setLoading] = useState(false); const [failed, setFailed] = useState(false);
  const context = { educationSystem: data.educationSystem || "CBC", subjectId: data.subjectId, gradeId: data.gradeId, year: data.year ?? new Date().getFullYear(), componentCode } as const;
  const state = prescribedTextSelectorState(context, works, loading, failed);
  useEffect(() => { if (!state.visible || !data.subjectId || !data.gradeId) return; let active=true; setLoading(true); setFailed(false); void listEligiblePrescribedWorks(context).then((items)=>{if(active)setWorks(items);}).catch(()=>{if(active)setFailed(true);}).finally(()=>{if(active)setLoading(false);}); return()=>{active=false;}; }, [data.subjectId,data.gradeId,data.year,componentCode,state.visible]);
  if (!state.visible) return null;
  if (state.reason === "loading") return <p className="text-sm text-foreground/65">Loading verified prescribed works…</p>;
  if (state.reason === "failed") return <p role="alert" className="text-sm text-red-700">Verified prescribed works could not be loaded. Your selection was not changed.</p>;
  if (state.reason === "empty") return <p className="text-sm text-foreground/65">No verified prescribed works are available for this assessment year and paper.</p>;
  return <div className="rounded-lg border border-border p-4"><label className={labelClass} htmlFor="prescribed-text">Prescribed work</label><p className="mb-2 text-xs text-foreground/65">Assessment year: {context.year}. Only KICD-prescribed works with a verified KNEC paper mapping are listed.</p><select id="prescribed-text" className={inputClass} value={data.prescribedTextId ?? ""} onChange={(e)=>onChange({prescribedTextId:e.target.value || undefined})}><option value="">Select a prescribed work</option>{state.works.map((work)=><option key={work.id} value={work.id}>{work.officialTitle}{work.officialAuthor ? ` — ${work.officialAuthor}` : ""} ({work.literaryCategory}; {work.effectiveFromYear}{work.effectiveToYear ? `–${work.effectiveToYear}` : "+"})</option>)}</select></div>;
}
