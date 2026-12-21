-- A generation reservation owns all validated question batches for one fixed plan.
-- Progress is private server state; it is never an exam or download entitlement.
create table public.ai_generation_checkpoints (
  reservation_id uuid primary key references public.ai_operation_reservations(id) on delete cascade,
  teacher_id uuid not null references public.teachers(id) on delete cascade,
  request_key uuid not null,
  plan_sha256 text not null check (plan_sha256 ~ '^[0-9a-f]{64}$'),
  question_content jsonb not null default '{}'::jsonb check (jsonb_typeof(question_content) = 'object'),
  accepted_slots integer not null default 0 check (accepted_slots between 0 and 200),
  total_slots integer not null check (total_slots between 1 and 200),
  stage text not null default 'preparing_sources' check (stage in ('preparing_sources','generating_questions','validating_questions','preparing_marking')),
  batch_index integer not null default 0 check (batch_index >= 0),
  total_batches integer not null default 0 check (total_batches >= 0),
  resume_count integer not null default 0 check (resume_count between 0 and 3),
  updated_at timestamptz not null default now(),
  unique (teacher_id, request_key),
  check (accepted_slots <= total_slots)
);
create index ai_generation_checkpoints_teacher_request on public.ai_generation_checkpoints(teacher_id, request_key);
alter table public.ai_generation_checkpoints enable row level security;
revoke all on public.ai_generation_checkpoints from public, anon, authenticated;
grant select, insert, update on public.ai_generation_checkpoints to service_role;
