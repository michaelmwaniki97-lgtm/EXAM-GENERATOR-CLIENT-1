-- Mutable teacher-directed selections are version-pinned; confirmations remain immutable evidence revisions.
alter table public.teacher_scan_sessions add column assessment_instructions text not null default '' check(char_length(assessment_instructions)<=5000);
create table public.teacher_scan_evidence_selections (
  id uuid primary key,
  session_id uuid not null references public.teacher_scan_sessions(id) on delete cascade,
  teacher_id uuid not null references public.teachers(id) on delete cascade,
  selection_type text not null check(selection_type in ('whole_page','text_span','crop','exclude_page','exclude_text_span')),
  page_id uuid references public.teacher_scan_pages(id) on delete cascade,
  page_version_id uuid references public.teacher_scan_page_versions(id) on delete restrict,
  crop_id uuid references public.teacher_scan_crops(id) on delete restrict,
  text_start integer, text_end integer,
  crop_mode text check(crop_mode in ('exact','reference','exclude')),
  instructions text not null default '' check(char_length(instructions)<=2000),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check ((selection_type='crop') = (crop_id is not null)),
  check ((selection_type in ('whole_page','text_span','exclude_page','exclude_text_span')) = (page_id is not null and page_version_id is not null)),
  check ((selection_type in ('text_span','exclude_text_span')) = (text_start is not null and text_end is not null and text_start>=0 and text_end>text_start)),
  check ((selection_type<>'crop') or crop_mode is not null)
);
create index teacher_scan_evidence_selections_session_idx on public.teacher_scan_evidence_selections(session_id, created_at);
alter table public.teacher_scan_evidence_selections enable row level security;
create policy teacher_scan_evidence_selections_owner on public.teacher_scan_evidence_selections for select to authenticated using(teacher_id=public.current_teacher_id());
revoke all on public.teacher_scan_evidence_selections from anon, authenticated;
grant select,insert,update,delete on public.teacher_scan_evidence_selections to service_role;
