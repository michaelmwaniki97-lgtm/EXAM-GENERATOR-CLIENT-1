-- Isolated disposable PostgreSQL prelude for the SBA migration security test.
create extension if not exists pgcrypto;
create schema auth;
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;
create table public.teachers (id uuid primary key, user_id uuid not null unique references auth.users(id));
create table public.grades (id uuid primary key, name text not null);
create table public.subjects (id uuid primary key, name text not null);
create table public.strands (
  id uuid primary key, grade_id uuid not null references public.grades(id),
  subject_id uuid not null references public.subjects(id),
  is_active boolean not null default true, sort_order integer not null default 0, source_ref text,
  verification_status text not null default 'unverified'
);
create table public.sub_strands (
  id uuid primary key, strand_id uuid not null references public.strands(id),
  sort_order integer not null default 0, source_ref text, verification_status text not null default 'unverified'
);
create table public.learning_outcomes (
  id uuid primary key, sub_strand_id uuid not null references public.sub_strands(id),
  description text not null, sort_order integer not null default 0,
  verification_status text not null default 'unverified'
);
create function public.current_teacher_id() returns uuid language sql stable security definer
  set search_path = public as $$
  select id from public.teachers where user_id = auth.uid();
$$;
grant usage on schema public to anon, authenticated, service_role;
grant select on public.teachers, public.grades, public.subjects,
  public.strands, public.sub_strands, public.learning_outcomes to service_role;
grant select on public.grades, public.subjects, public.strands,
  public.sub_strands, public.learning_outcomes to authenticated;
