"use client";

import Link from "next/link";
import { FileText } from "lucide-react";
import { useState } from "react";

export type RecentWorkItem = { id: string; kind: "plan" | "exam"; title: string; detail: string; href: string; date: string; status: string };

function dateLabel(value: string, short = false) {
  return new Intl.DateTimeFormat("en-KE", { timeZone: "Africa/Nairobi", day: "numeric", month: "short", ...(short ? {} : { year: "numeric" as const }) }).format(new Date(value));
}

export function RecentWork({ items }: { items: RecentWorkItem[] }) {
  const [filter, setFilter] = useState<"all" | "plan" | "exam">("all");
  const visible = filter === "all" ? items : items.filter(item => item.kind === filter);
  return <div className="teacher-work-table"><div className="teacher-work-table-head"><strong>Recent work</strong><div role="group" aria-label="Filter recent work">{(["all", "plan", "exam"] as const).map(value => <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}>{value === "all" ? "All" : value === "plan" ? "Plans" : "Exams"}</button>)}</div></div><div className="teacher-work-column-head" aria-hidden="true"><span>Name</span><span>Type</span><span>Saved or created</span><span>Status</span></div>{visible.length ? <div className="teacher-work-rows">{visible.map(item => <Link href={item.href} className="teacher-work-row" key={item.id}><span className="teacher-work-name"><span className="teacher-document-icon"><FileText size={15} strokeWidth={1.7} aria-hidden="true"/></span><span className="teacher-work-title"><strong>{item.title}</strong><small>{item.detail} · {dateLabel(item.date, true)}</small></span></span><span className="teacher-work-type">{item.detail}</span><span className="teacher-work-date">{dateLabel(item.date)}</span><span className={`teacher-status-pill ${item.kind === "plan" ? "is-plan" : "is-exam"}`}>{item.status}</span></Link>)}</div> : <div className="teacher-work-empty">{filter === "plan" ? "No saved plans yet." : filter === "exam" ? "No exams yet." : "No work yet. Create an exam to get started."}</div>}</div>;
}
