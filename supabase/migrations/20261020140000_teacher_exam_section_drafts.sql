-- Private, resumable exam plans. Confirmed evidence itself remains in its source tables.
create table if not exists public.teacher_exam_section_drafts (
  id uuid primary key,
  teacher_id uuid not null references public.teachers(id) on delete cascade,
  content jsonb not null check (jsonb_typeof(content) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists teacher_exam_section_drafts_owner_idx on public.teacher_exam_section_drafts(teacher_id, updated_at desc);
alter table public.teacher_exam_section_drafts enable row level security;
create policy teacher_exam_section_drafts_owner on public.teacher_exam_section_drafts for select to authenticated using (teacher_id = public.current_teacher_id());
revoke all on public.teacher_exam_section_drafts from anon, authenticated;
grant select, insert, update, delete on public.teacher_exam_section_drafts to service_role;
