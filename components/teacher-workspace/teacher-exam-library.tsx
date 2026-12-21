"use client";

import Link from "next/link";
import { useState } from "react";

export type LibraryItem = {
  id: string;
  href: string;
  title: string;
  detail: string;
  status: "Saved plan" | "Generated" | "Draft";
  date: string;
};

const filters = ["All", "Saved plans", "Generated", "Drafts"] as const;
type Filter = typeof filters[number];

export function TeacherExamLibrary({ items }: { items: LibraryItem[] }) {
  const [filter, setFilter] = useState<Filter>("All");
  const visible = items.filter(item => filter === "All" || item.status === (filter === "Saved plans" ? "Saved plan" : filter === "Drafts" ? "Draft" : "Generated"));
  const count = (name: Filter) => name === "All" ? items.length : items.filter(item => item.status === (name === "Saved plans" ? "Saved plan" : name === "Drafts" ? "Draft" : "Generated")).length;

  return <section aria-label="Your exam library">
    <div className="teacher-library-filters" role="group" aria-label="Filter exams">
      {filters.map(name => <button type="button" key={name} aria-pressed={filter === name} onClick={() => setFilter(name)}>{name} <span>{count(name)}</span></button>)}
    </div>
    <div className="teacher-library-table">
      <div className="teacher-library-columns" aria-hidden="true"><span>Exam</span><span>Status</span><span>Updated</span></div>
      {visible.length ? visible.map(item => <Link href={item.href} key={item.id} className="teacher-library-row">
        <span className="teacher-library-title"><strong>{item.title}</strong><small>{item.detail}</small></span>
        <span className={`teacher-state teacher-state-${item.status.toLowerCase().replace(" ", "-")}`}><i aria-hidden="true"/>{item.status}</span>
        <time dateTime={item.date}>{new Date(item.date).toLocaleDateString("en-KE", { day: "numeric", month: "short", year: "numeric" })}</time>
      </Link>) : <p className="teacher-library-empty">{filter === "All" ? "No exams or saved plans yet. Create an exam to begin your library." : `No ${filter.toLowerCase()} in your library.`}</p>}
      <p className="teacher-library-foot">Showing {visible.length} of {items.length} teacher-owned records</p>
    </div>
  </section>;
}
