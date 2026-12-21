"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { findTeacherWorkspace } from "@/app/actions/teacher-workspace";
import type { TeacherSearchResult } from "@/lib/teacher-workspace/repository";

export function WorkspaceSearch() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<TeacherSearchResult[]>([]);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const request = useRef(0);
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") { event.preventDefault(); setOpen(value => !value); }
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);
  useEffect(() => { if (open) input.current?.focus(); }, [open]);
  async function update(value: string) {
    setQuery(value);
    const current = ++request.current;
    if (value.trim().length < 2) { setResults([]); setBusy(false); return; }
    setBusy(true);
    try { const found = await findTeacherWorkspace(value); if (request.current === current) setResults(found); }
    catch { if (request.current === current) setResults([]); }
    finally { if (request.current === current) setBusy(false); }
  }
  function go(href: string) { setOpen(false); router.push(href); }
  return <>
    <button type="button" onClick={() => setOpen(true)} aria-label="Search and commands" aria-keyshortcuts="Control+K Meta+K" className="teacher-search-trigger inline-flex min-h-10 items-center gap-2 rounded-lg border border-border px-3 text-sm text-foreground/70 hover:text-foreground"><Search size={17} aria-hidden="true"/><span className="hidden sm:inline">Search anything</span><kbd className="hidden rounded border border-border px-1.5 text-xs lg:inline">Ctrl K</kbd></button>
    {open && <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 px-3 pt-[12vh]" onMouseDown={event => { if (event.target === event.currentTarget) setOpen(false); }}>
      <section role="dialog" aria-modal="true" aria-label="Search and commands" className="w-full max-w-2xl overflow-hidden rounded-xl border border-border bg-card text-foreground shadow-xl">
        <div className="flex items-center gap-3 border-b border-border p-4"><Search size={18} aria-hidden="true"/><input ref={input} value={query} onChange={event => void update(event.target.value)} onKeyDown={event => { if (event.key === "Enter" && results[0]) go(results[0].href); }} placeholder="Search exams, drafts, questions and textbooks" aria-label="Search your workspace" className="min-w-0 flex-1 bg-transparent text-sm outline-none"/><button onClick={() => setOpen(false)} aria-label="Close search" className="rounded p-2"><X size={18}/></button></div>
        <div className="max-h-[55vh] overflow-y-auto p-3">
          <p className="px-2 pb-2 text-xs font-semibold uppercase tracking-wide text-foreground/50">Quick actions</p>
          <div className="grid gap-1 sm:grid-cols-2"><button onClick={() => go("/teacher/exams/new")} className="rounded-lg px-3 py-2 text-left text-sm hover:bg-background">Create an exam</button><button onClick={() => go("/teacher/exams")} className="rounded-lg px-3 py-2 text-left text-sm hover:bg-background">Open saved plans</button><button onClick={() => go("/teacher/question-bank")} className="rounded-lg px-3 py-2 text-left text-sm hover:bg-background">Find a question</button><button onClick={() => go("/teacher/help")} className="rounded-lg px-3 py-2 text-left text-sm hover:bg-background">Help and shortcuts</button></div>
          {query.trim().length >= 2 && <><p className="mt-4 px-2 pb-2 text-xs font-semibold uppercase tracking-wide text-foreground/50">Results {busy ? "· searching" : `· ${results.length}`}</p>{results.map(item => <Link key={`${item.kind}:${item.id}`} href={item.href} onClick={() => setOpen(false)} className="block rounded-lg px-3 py-2 hover:bg-background"><span className="block truncate text-sm font-medium">{item.title}</span><span className="text-xs text-foreground/60">{item.kind} · {item.detail}</span></Link>)}{!busy && !results.length && <p className="px-3 py-4 text-sm text-foreground/65">No permitted results found.</p>}</>}
        </div>
        <p className="border-t border-border px-4 py-2 text-xs text-foreground/55">Enter opens the first result · Esc closes · Ctrl K opens anywhere</p>
      </section>
    </div>}
  </>;
}
