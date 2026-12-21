-- Only the extraction status vocabulary changes; existing scan data is untouched.
alter table public.teacher_scan_page_versions
  drop constraint if exists teacher_scan_page_versions_extraction_status_check;
alter table public.teacher_scan_page_versions
  add constraint teacher_scan_page_versions_extraction_status_check
  check (extraction_status in ('uploaded','manual_required','machine_extracted','corrected','failed'));

-- A corrected/rotated/extracted version refers to the same private image.
alter table public.teacher_scan_page_versions
  drop constraint if exists teacher_scan_page_versions_storage_key_key;
create index if not exists teacher_scan_page_versions_storage_key_idx
  on public.teacher_scan_page_versions(storage_key);

create table public.teacher_scan_ai_attempts (
  id uuid primary key,
  teacher_id uuid not null references public.teachers(id) on delete cascade,
  session_id uuid not null references public.teacher_scan_sessions(id) on delete cascade,
  page_id uuid not null references public.teacher_scan_pages(id) on delete cascade,
  page_version_id uuid not null references public.teacher_scan_page_versions(id) on delete cascade,
  status text not null check (status in ('reserved','succeeded','failed')),
  model text not null,
  input_tokens integer check (input_tokens >= 0),
  output_tokens integer check (output_tokens >= 0),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index teacher_scan_ai_attempts_teacher_date_idx on public.teacher_scan_ai_attempts(teacher_id,created_at);
create index teacher_scan_ai_attempts_session_idx on public.teacher_scan_ai_attempts(session_id);
create index teacher_scan_ai_attempts_page_version_idx on public.teacher_scan_ai_attempts(page_version_id,status);
alter table public.teacher_scan_ai_attempts enable row level security;
create policy teacher_scan_ai_attempts_owner on public.teacher_scan_ai_attempts for select to authenticated using (teacher_id=public.current_teacher_id());
revoke all on public.teacher_scan_ai_attempts from anon, authenticated;
grant select,insert,update,delete on public.teacher_scan_ai_attempts to service_role;
