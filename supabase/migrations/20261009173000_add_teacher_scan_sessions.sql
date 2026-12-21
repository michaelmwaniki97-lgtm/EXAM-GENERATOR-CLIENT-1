-- Teacher-owned source scans. These are intentionally separate from approved textbooks.
create table public.teacher_scan_sessions (
  id uuid primary key,
  teacher_id uuid not null references public.teachers(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 180),
  permission_confirmed boolean not null default false,
  status text not null default 'draft' check (status in ('draft','reviewed','archived')),
  reviewed_revision integer,
  future_context jsonb not null default '{}'::jsonb check (jsonb_typeof(future_context)='object'),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), archived_at timestamptz
);
create table public.teacher_scan_pages (
  id uuid primary key, session_id uuid not null references public.teacher_scan_sessions(id) on delete cascade,
  teacher_id uuid not null references public.teachers(id) on delete cascade, position integer not null check(position >= 0),
  current_version integer not null default 1 check(current_version > 0), removed_at timestamptz,
  unique(session_id, position) deferrable initially deferred
);
create table public.teacher_scan_page_versions (
  id uuid primary key, page_id uuid not null references public.teacher_scan_pages(id) on delete cascade,
  session_id uuid not null references public.teacher_scan_sessions(id) on delete cascade,
  teacher_id uuid not null references public.teachers(id) on delete cascade, version integer not null check(version > 0),
  storage_key text not null unique, original_filename text not null, mime_type text not null check(mime_type in ('image/jpeg','image/png','image/webp')),
  byte_size integer not null check(byte_size > 0 and byte_size <= 5242880), content_sha256 text not null,
  rotation integer not null default 0 check(rotation in (0,90,180,270)), extraction_status text not null default 'uploaded' check(extraction_status in ('uploaded','manual_required','corrected','failed')),
  extraction_attempts integer not null default 0 check(extraction_attempts >= 0), extracted_text text, corrected_text text,
  extraction_metadata jsonb not null default '{}'::jsonb check(jsonb_typeof(extraction_metadata)='object'), created_at timestamptz not null default now(),
  unique(page_id, version)
);
create table public.teacher_scan_crops (
  id uuid primary key, session_id uuid not null references public.teacher_scan_sessions(id) on delete cascade,
  page_id uuid not null references public.teacher_scan_pages(id) on delete cascade, page_version_id uuid not null references public.teacher_scan_page_versions(id) on delete restrict,
  teacher_id uuid not null references public.teachers(id) on delete cascade, name text not null check(char_length(trim(name)) between 1 and 180),
  instructions text not null default '' check(char_length(instructions) <= 2000), bounds jsonb not null check(jsonb_typeof(bounds)='object'), storage_key text not null unique, mime_type text not null default 'image/png', byte_size integer not null check(byte_size > 0), content_sha256 text not null,
  created_at timestamptz not null default now(), removed_at timestamptz
);
create table public.teacher_scan_evidence_revisions (
  id uuid primary key, session_id uuid not null references public.teacher_scan_sessions(id) on delete cascade,
  teacher_id uuid not null references public.teachers(id) on delete cascade, revision integer not null check(revision > 0),
  evidence jsonb not null check(jsonb_typeof(evidence)='object'), evidence_sha256 text not null, created_at timestamptz not null default now(),
  unique(session_id, revision)
);
create index teacher_scan_sessions_owner_idx on public.teacher_scan_sessions(teacher_id, status);
create index teacher_scan_pages_session_idx on public.teacher_scan_pages(session_id, position) where removed_at is null;
create index teacher_scan_crops_session_idx on public.teacher_scan_crops(session_id) where removed_at is null;
alter table public.teacher_scan_sessions enable row level security;
alter table public.teacher_scan_pages enable row level security;
alter table public.teacher_scan_page_versions enable row level security;
alter table public.teacher_scan_crops enable row level security;
alter table public.teacher_scan_evidence_revisions enable row level security;
create policy teacher_scan_sessions_owner on public.teacher_scan_sessions for select to authenticated using (teacher_id = public.current_teacher_id());
create policy teacher_scan_pages_owner on public.teacher_scan_pages for select to authenticated using (teacher_id = public.current_teacher_id());
create policy teacher_scan_page_versions_owner on public.teacher_scan_page_versions for select to authenticated using (teacher_id = public.current_teacher_id());
create policy teacher_scan_crops_owner on public.teacher_scan_crops for select to authenticated using (teacher_id = public.current_teacher_id());
create policy teacher_scan_evidence_revisions_owner on public.teacher_scan_evidence_revisions for select to authenticated using (teacher_id = public.current_teacher_id());
revoke all on public.teacher_scan_sessions, public.teacher_scan_pages, public.teacher_scan_page_versions, public.teacher_scan_crops, public.teacher_scan_evidence_revisions from anon, authenticated;
grant select,insert,update,delete on public.teacher_scan_sessions, public.teacher_scan_pages, public.teacher_scan_page_versions, public.teacher_scan_crops, public.teacher_scan_evidence_revisions to service_role;
