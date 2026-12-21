"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { completeTeacherTour } from "@/app/actions/teacher-workspace";

const steps = [
  {title:"Make this account yours",body:"Add your school and contact details. Your dashboard and documents use your saved profile.",href:"/teacher/profile",action:"Open profile"},
  {title:"Choose a trustworthy source",body:"Use an authorized textbook, your private notes or reviewed scanned pages. Check the source before generation.",href:"/teacher/exams/new",action:"Create an exam"},
  {title:"Review before sharing",body:"Generated questions and marking are drafts. Reopen your plan, check every answer and inspect both PDFs.",href:"/teacher/exams",action:"Open My Exams"},
];
export function WelcomeTour() {
  const [step,setStep]=useState(0);
  const [hidden,setHidden]=useState(false);
  const [pending,start]=useTransition();
  if(hidden) return null;
  function finish() { start(async()=>{await completeTeacherTour();setHidden(true);}); }
  return <section aria-label="Welcome tour" className="rounded-lg border border-accent/30 bg-card p-5 sm:p-6"><div className="flex items-center justify-between gap-3"><p className="text-xs font-semibold uppercase tracking-wide text-accent">Welcome tour · {step+1} of {steps.length}</p><button type="button" disabled={pending} onClick={finish} className="text-xs text-foreground/60 underline">Skip tour</button></div><h3 className="mt-3 text-xl font-semibold">{steps[step].title}</h3><p className="mt-2 max-w-2xl text-sm text-foreground/70">{steps[step].body}</p><div className="mt-5 flex flex-wrap items-center gap-3"><Link href={steps[step].href} className="text-sm font-semibold text-accent underline">{steps[step].action}</Link><button type="button" disabled={pending} onClick={()=>step===steps.length-1?finish():setStep(step+1)} className="min-h-10 rounded-lg bg-accent px-4 text-sm font-semibold text-white">{step===steps.length-1?"Finish tour":"Next"}</button></div></section>;
}
