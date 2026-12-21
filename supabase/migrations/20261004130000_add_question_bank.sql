-- Immutable, teacher-owned assessment-item bank. Version payloads retain the
-- complete structured question and matching marking entry, including visuals.
create table public.question_bank_items (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.teachers(id) on delete restrict,
  grade_id uuid not null references public.grades(id) on delete restrict,
  subject_id uuid not null references public.subjects(id) on delete restrict,
  lifecycle text not null check (lifecycle in ('generated','edited','approved','locked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.question_bank_versions (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.question_bank_items(id) on delete restrict,
  version_number integer not null check (version_number > 0),
  source_exam_id uuid references public.exams(id) on delete set null,
  source_slot_id text not null,
  question_snapshot jsonb not null,
  marking_snapshot jsonb not null,
  provenance_snapshot jsonb not null default '{}'::jsonb,
  lifecycle text not null check (lifecycle in ('generated','edited','approved','locked')),
  created_by uuid not null references public.teachers(id) on delete restrict,
  approved_by uuid references public.teachers(id) on delete restrict,
  approved_at timestamptz,
  locked_by uuid references public.teachers(id) on delete restrict,
  locked_at timestamptz,
  created_at timestamptz not null default now(),
  unique(item_id, version_number)
);
create index question_bank_items_scope_idx on public.question_bank_items(teacher_id, grade_id, subject_id, lifecycle);
create index question_bank_versions_item_idx on public.question_bank_versions(item_id, version_number desc);
alter table public.question_bank_items enable row level security;
alter table public.question_bank_versions enable row level security;
revoke all on public.question_bank_items, public.question_bank_versions from anon, authenticated;
grant select, insert, update, delete on public.question_bank_items, public.question_bank_versions to service_role;
