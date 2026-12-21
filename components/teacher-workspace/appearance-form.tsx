"use client";

import { useActionState, useState } from "react";
import { saveTeacherPreferences } from "@/app/actions/teacher-workspace";
import type { TeacherPreferences } from "@/lib/teacher-workspace/repository";

const field = "mt-2 w-full rounded-lg border border-border bg-card px-3 py-2.5 text-sm text-foreground";
export function AppearanceForm({ preferences }: { preferences: TeacherPreferences }) {
  const [state, action, pending] = useActionState(saveTeacherPreferences, undefined);
  const [theme,setTheme]=useState(preferences.theme);
  const [density,setDensity]=useState(preferences.density);
  const [textSize,setTextSize]=useState(preferences.textSize);
  return <form action={action} className="space-y-5 rounded-lg border border-border bg-card p-6">
    <div><h3 className="text-lg font-semibold">Appearance</h3><p className="mt-1 text-sm text-foreground/65">These choices follow your teacher account across devices.</p></div>
    <div className="grid gap-5 sm:grid-cols-3">
      <label className="text-sm font-medium">Theme<select name="theme" value={theme} onChange={e=>setTheme(e.target.value as TeacherPreferences["theme"])} className={field}><option value="light">Light</option><option value="dark">Dark</option><option value="system">Use system setting</option></select></label>
      <label className="text-sm font-medium">Layout<select name="density" value={density} onChange={e=>setDensity(e.target.value as TeacherPreferences["density"])} className={field}><option value="comfortable">Comfortable</option><option value="compact">Compact</option></select></label>
      <label className="text-sm font-medium">Text size<select name="textSize" value={textSize} onChange={e=>setTextSize(e.target.value as TeacherPreferences["textSize"])} className={field}><option value="normal">Normal</option><option value="large">Large</option><option value="extra-large">Extra large</option></select></label>
    </div>
    {state?.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
    {state?.success && <p role="status" className="text-sm text-accent">{state.success}</p>}
    <button type="submit" disabled={pending} className="min-h-11 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{pending ? "Saving…" : "Save appearance"}</button>
  </form>;
}
