-- Teacher workspace preferences, administrator announcements, and support reports.
create table public.teacher_workspace_preferences (
  teacher_id uuid primary key references public.teachers(id) on delete cascade,
  theme text not null default 'system' check (theme in ('light','dark','system')),
  density text not null default 'comfortable' check (density in ('comfortable','compact')),
  text_size text not null default 'normal' check (text_size in ('normal','large','extra-large')),
  tour_completed_at timestamptz,
  updated_at timestamptz not null default now()
);
create table public.teacher_system_announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 3 and 160),
  body text not null check (char_length(body) between 3 and 3000),
  link_path text check (link_path is null or link_path ~ '^/(teacher|help)/[a-zA-Z0-9/_?=&-]*$'),
  published_at timestamptz not null default now(),
  expires_at timestamptz,
  created_by uuid not null references public.admins(id)
);
create table public.teacher_notification_reads (
  teacher_id uuid not null references public.teachers(id) on delete cascade,
  notification_key text not null check (char_length(notification_key) between 1 and 150),
  read_at timestamptz not null default now(),
  primary key (teacher_id, notification_key)
);
create table public.teacher_problem_reports (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.teachers(id) on delete cascade,
  subject text not null check (char_length(subject) between 5 and 160),
  description text not null check (char_length(description) between 20 and 4000),
  page_path text not null check (char_length(page_path) between 1 and 500),
  status text not null default 'open' check (status in ('open','reviewing','resolved')),
  created_at timestamptz not null default now()
);
create index teacher_problem_reports_owner_idx on public.teacher_problem_reports(teacher_id, created_at desc);
create index teacher_system_announcements_published_idx on public.teacher_system_announcements(published_at desc);
alter table public.teacher_workspace_preferences enable row level security;
alter table public.teacher_system_announcements enable row level security;
alter table public.teacher_notification_reads enable row level security;
alter table public.teacher_problem_reports enable row level security;
create policy teacher_workspace_preferences_owner on public.teacher_workspace_preferences for select to authenticated using (teacher_id=public.current_teacher_id());
create policy teacher_system_announcements_visible on public.teacher_system_announcements for select to authenticated using (published_at<=now() and (expires_at is null or expires_at>now()));
create policy teacher_notification_reads_owner on public.teacher_notification_reads for select to authenticated using (teacher_id=public.current_teacher_id());
create policy teacher_problem_reports_owner on public.teacher_problem_reports for select to authenticated using (teacher_id=public.current_teacher_id());
revoke all on public.teacher_workspace_preferences, public.teacher_system_announcements, public.teacher_notification_reads, public.teacher_problem_reports from anon, authenticated;
grant select on public.teacher_workspace_preferences, public.teacher_system_announcements, public.teacher_notification_reads, public.teacher_problem_reports to authenticated;
grant select, insert, update, delete on public.teacher_workspace_preferences, public.teacher_system_announcements, public.teacher_notification_reads, public.teacher_problem_reports to service_role;
