"use client";

import { useActionState, type ReactNode } from "react";
import type { SbaActionState } from "@/app/actions/sba";

export function SbaActionForm({ action, children, submitLabel }: {
  action: (state: SbaActionState, form: FormData) => Promise<SbaActionState>;
  children: ReactNode; submitLabel: string }) {
  const [state, formAction, pending] = useActionState(action, undefined);
  return <form action={formAction} className="space-y-3">
    {children}
    {state?.error && <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-800">{state.error}</p>}
    <button disabled={pending} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
      {pending ? "Saving…" : submitLabel}
    </button>
  </form>;
}
