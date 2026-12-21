-- Teacher-owned branding. Badge files live in private application storage; this
-- table stores only the opaque identifier and display metadata.
create table if not exists public.teacher_branding (
  teacher_id uuid primary key references public.teachers(id) on delete cascade,
  school_name text not null default '',
  motto text,
  address text,
  contact_details text,
  badge_id uuid,
  badge_mime text check (badge_mime in ('image/png', 'image/jpeg')),
  updated_at timestamptz not null default now()
);

alter table public.teacher_branding enable row level security;
create policy teacher_branding_select_own on public.teacher_branding for select
  using (teacher_id = public.current_teacher_id());

-- Writes are made by authenticated server actions after resolving the teacher
-- identity; direct browser table mutation remains unavailable.
revoke insert, update, delete on public.teacher_branding from authenticated;
grant select on public.teacher_branding to authenticated;
grant all on public.teacher_branding to service_role;
