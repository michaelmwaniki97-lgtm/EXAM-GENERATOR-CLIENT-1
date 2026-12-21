-- A registry entry identifies an officially prescribed work.  It deliberately
-- stores no literary text or retrieval permission; authorised evidence remains
-- in the existing textbook/scan source models.
create table if not exists public.prescribed_text_registry (
  id uuid primary key default gen_random_uuid(),
  registry_version text not null,
  education_system text not null check (education_system in ('CBC', '8-4-4')),
  subject_id uuid not null references public.subjects(id) on delete restrict,
  grade_id uuid not null references public.grades(id) on delete restrict,
  effective_from_year integer not null check (effective_from_year between 2000 and 2100),
  effective_to_year integer check (effective_to_year is null or effective_to_year >= effective_from_year),
  official_title text not null,
  official_author text,
  literary_category text not null check (literary_category in ('novel', 'play', 'poetry', 'short_stories', 'other')),
  component_code text,
  verification_status text not null check (verification_status in ('verified_official', 'unverified', 'pending_verification')),
  lifecycle_status text not null check (lifecycle_status in ('active', 'historical', 'pending_verification', 'retired')),
  official_source_reference text,
  official_source_url text,
  created_at timestamptz not null default now(),
  retired_at timestamptz,
  unique (registry_version, subject_id, grade_id, effective_from_year, official_title, component_code)
);

create index if not exists prescribed_text_registry_lookup_idx
  on public.prescribed_text_registry (education_system, subject_id, grade_id, effective_from_year, effective_to_year, lifecycle_status);

alter table public.prescribed_text_registry enable row level security;
revoke all on public.prescribed_text_registry from anon, authenticated;
grant select on public.prescribed_text_registry to authenticated;
create policy prescribed_text_registry_authenticated_read on public.prescribed_text_registry
  for select to authenticated
  using (lifecycle_status in ('active', 'historical', 'pending_verification'));

-- Writes are intentionally service-role/admin controlled.  No seed is added:
-- the repository contains no authoritative prescribed-work list to import.
