"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { retryMissingMarking } from "@/app/actions/marking-retry";

export function MarkingRetryButton({ examId, revision, initial }: { examId: string; revision: number; initial: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState("");
  return <div className="space-y-2"><button type="button" disabled={pending} onClick={() => startTransition(async () => { const result = await retryMissingMarking(examId, revision, crypto.randomUUID()); setMessage(result.ok ? "Marking scheme completed. Refreshing the paper…" : result.error); router.refresh(); })} className="min-h-11 rounded-lg border border-amber-700 px-4 py-2 text-sm font-semibold text-amber-900 disabled:opacity-50">{pending ? "Generating marking scheme…" : initial ? "Generate marking scheme" : "Retry marking"}</button>{message && <p role="status" className="text-sm text-amber-900">{message}</p>}</div>;
}
