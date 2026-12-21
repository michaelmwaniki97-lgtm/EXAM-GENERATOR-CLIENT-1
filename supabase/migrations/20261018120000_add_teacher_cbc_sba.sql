-- School-defined CBC/CBE tasks and learner evidence. This is not an official
-- KNEC task store. Only trusted server code may mutate these rows.
create table public.sba_tasks (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.teachers(id) on delete cascade,
  grade_id uuid not null references public.grades(id) on delete restrict,
  subject_id uuid not null references public.subjects(id) on delete restrict,
  task jsonb not null check (jsonb_typeof(task) = 'object'),
  source_authorization jsonb not null check (jsonb_typeof(source_authorization) = 'object'),
  revision integer not null default 1 check (revision > 0),
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, teacher_id, grade_id)
);

create table public.sba_learners (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.teachers(id) on delete cascade,
  grade_id uuid not null references public.grades(id) on delete restrict,
  learner_code text not null check (char_length(trim(learner_code)) between 1 and 80),
  display_name text not null check (char_length(trim(display_name)) between 1 and 160),
  created_at timestamptz not null default now(),
  unique (teacher_id, learner_code),
  unique (id, teacher_id, grade_id)
);

create table public.sba_records (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.teachers(id) on delete cascade,
  grade_id uuid not null references public.grades(id) on delete restrict,
  task_id uuid not null,
  learner_id uuid not null,
  revision integer not null default 1 check (revision > 0),
  status text not null default 'draft' check (status in ('draft', 'scored')),
  record jsonb not null check (jsonb_typeof(record) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (task_id, learner_id),
  unique (id, teacher_id, grade_id),
  foreign key (task_id, teacher_id, grade_id)
    references public.sba_tasks(id, teacher_id, grade_id) on delete restrict,
  foreign key (learner_id, teacher_id, grade_id)
    references public.sba_learners(id, teacher_id, grade_id) on delete restrict,
  check (record ? 'revision' and (record ->> 'revision')::integer = revision),
  check (record ? 'status' and record ->> 'status' = status),
  check (record ? 'taskId' and record ->> 'taskId' = task_id::text),
  check (record ? 'learnerId' and record ->> 'learnerId' = learner_id::text),
  check (record ? 'version' and record ->> 'version' = '1'),
  check (record ? 'evidence' and jsonb_typeof(record -> 'evidence') = 'array'),
  check (record ? 'scores' and jsonb_typeof(record -> 'scores') = 'array')
);

create table public.sba_assets (
  id uuid primary key,
  teacher_id uuid not null references public.teachers(id) on delete cascade,
  grade_id uuid not null references public.grades(id) on delete restrict,
  record_id uuid not null,
  requirement_id text not null check (char_length(requirement_id) between 1 and 120),
  medium text not null check (medium in ('photo', 'video', 'audio')),
  mime_type text not null check (char_length(mime_type) between 1 and 80),
  storage_key text not null unique check (char_length(storage_key) between 1 and 500),
  byte_size integer not null check (byte_size between 1 and 30000000),
  content_sha256 text not null check (content_sha256 ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  foreign key (record_id, teacher_id, grade_id)
    references public.sba_records(id, teacher_id, grade_id) on delete restrict
);

create function public.sba_guard_task_update()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.id is distinct from old.id or
     new.teacher_id is distinct from old.teacher_id or
     new.grade_id is distinct from old.grade_id or
     new.subject_id is distinct from old.subject_id or
     new.created_at is distinct from old.created_at then
    raise exception 'SBA task identity is immutable';
  end if;
  if old.status = 'archived' or new.revision <> old.revision + 1 then
    raise exception 'SBA task is archived or its revision is stale';
  end if;
  if exists (select 1 from public.sba_records where task_id = old.id) and
     (new.task is distinct from old.task or
      new.source_authorization is distinct from old.source_authorization) then
    raise exception 'A task with learner records cannot change its rubric or curriculum';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger sba_guard_task_update before update on public.sba_tasks
  for each row execute function public.sba_guard_task_update();

-- A concurrent edit must use an atomic revision predicate in the repository.
-- The trigger also prevents accidental rewrites, identity changes and edits
-- after a learner result has been scored.
create function public.sba_guard_record_update()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.id is distinct from old.id or
     new.teacher_id is distinct from old.teacher_id or
     new.grade_id is distinct from old.grade_id or
     new.task_id is distinct from old.task_id or
     new.learner_id is distinct from old.learner_id or
     new.created_at is distinct from old.created_at then
    raise exception 'SBA record identity is immutable';
  end if;
  if old.status = 'scored' then
    raise exception 'A scored SBA record cannot be edited';
  end if;
  if new.revision <> old.revision + 1 then
    raise exception 'SBA record revision must advance exactly once';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger sba_guard_record_update before update on public.sba_records
  for each row execute function public.sba_guard_record_update();

create function public.sba_guard_learner_update()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.id is distinct from old.id or
     new.teacher_id is distinct from old.teacher_id or
     new.grade_id is distinct from old.grade_id or
     new.created_at is distinct from old.created_at then
    raise exception 'SBA learner identity and grade are immutable';
  end if;
  return new;
end;
$$;
create trigger sba_guard_learner_update before update on public.sba_learners
  for each row execute function public.sba_guard_learner_update();

create index sba_tasks_teacher_idx on public.sba_tasks(teacher_id, status, created_at desc);
create index sba_learners_teacher_grade_idx on public.sba_learners(teacher_id, grade_id);
create index sba_records_teacher_task_idx on public.sba_records(teacher_id, task_id);
create index sba_records_learner_idx on public.sba_records(teacher_id, learner_id);
create index sba_assets_record_idx on public.sba_assets(teacher_id, record_id);

alter table public.sba_tasks enable row level security;
alter table public.sba_learners enable row level security;
alter table public.sba_records enable row level security;
alter table public.sba_assets enable row level security;
create policy sba_tasks_teacher_read on public.sba_tasks for select to authenticated
  using (teacher_id = public.current_teacher_id());
create policy sba_learners_teacher_read on public.sba_learners for select to authenticated
  using (teacher_id = public.current_teacher_id());
create policy sba_records_teacher_read on public.sba_records for select to authenticated
  using (teacher_id = public.current_teacher_id());
create policy sba_assets_teacher_read on public.sba_assets for select to authenticated
  using (teacher_id = public.current_teacher_id());
revoke all on public.sba_tasks, public.sba_learners, public.sba_records, public.sba_assets from anon, authenticated;
grant select on public.sba_tasks, public.sba_learners, public.sba_records, public.sba_assets to authenticated;
grant select, insert, update, delete on public.sba_tasks, public.sba_learners, public.sba_records, public.sba_assets to service_role;
