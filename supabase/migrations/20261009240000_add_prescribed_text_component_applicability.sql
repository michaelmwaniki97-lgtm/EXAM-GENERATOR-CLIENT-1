-- KICD prescription identity remains in prescribed_text_registry. This mapping
-- is the separately versioned KNEC component applicability authority; it does
-- not contain paper sections, marks, or question rules (those stay in profiles).
create table if not exists public.prescribed_text_component_applicability (
  id uuid primary key default gen_random_uuid(),
  prescribed_text_id uuid not null references public.prescribed_text_registry(id) on delete cascade,
  mapping_version text not null,
  component_code text not null,
  effective_from_year integer not null check (effective_from_year between 2000 and 2100),
  effective_to_year integer check (effective_to_year is null or effective_to_year >= effective_from_year),
  verification_status text not null check (verification_status in ('verified_official', 'unverified', 'pending_verification')),
  official_source_reference text not null,
  official_source_url text,
  lifecycle_status text not null check (lifecycle_status in ('active', 'historical', 'pending_verification', 'retired')),
  created_at timestamptz not null default now(),
  unique (prescribed_text_id, mapping_version, component_code, effective_from_year)
);
create index if not exists prescribed_text_component_applicability_lookup_idx on public.prescribed_text_component_applicability (prescribed_text_id, component_code, effective_from_year, effective_to_year, lifecycle_status);
alter table public.prescribed_text_component_applicability enable row level security;
revoke all on public.prescribed_text_component_applicability from anon, authenticated;
grant select on public.prescribed_text_component_applicability to authenticated;
create policy prescribed_text_component_applicability_authenticated_read on public.prescribed_text_component_applicability for select to authenticated using (lifecycle_status in ('active', 'historical', 'pending_verification'));
