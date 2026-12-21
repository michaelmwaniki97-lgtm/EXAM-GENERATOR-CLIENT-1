-- Runtime assessment-style evidence derived from development/reference papers.
-- Stores structural style evidence only; no raw exam-question corpus text.

create table public.assessment_style_evidence (
  id text primary key
    check (id ~ '^style_[0-9a-f]{24}$'),

  level text not null
    check (char_length(level) between 3 and 40),

  subject text not null
    check (char_length(subject) between 2 and 100),

  assessment_type text not null
    check (char_length(assessment_type) between 2 and 60),

  kind text not null
    check (kind in ('question_paper', 'marking_scheme')),

  source_family text not null
    check (source_family in ('school', 'kcse')),

  source_year integer
    check (
      source_year is null or
      source_year between 2000 and 2100
    ),

  paper text
    check (
      paper is null or
      char_length(paper) between 1 and 80
    ),

  source_sha256 text not null
    check (source_sha256 ~ '^[0-9a-f]{64}$'),

  extractor_version text not null
    check (char_length(extractor_version) between 3 and 80),

  evidence_text text not null
    check (char_length(evidence_text) between 40 and 5000),

  features jsonb not null
    check (jsonb_typeof(features) = 'object'),

  embedding_model text not null,
  embedding_identity text not null,

  embedding_dimension integer not null
    check (embedding_dimension = 2048),

  embedding extensions.vector(2048) not null,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index assessment_style_lookup_idx
  on public.assessment_style_evidence (
    kind,
    lower(subject),
    lower(level),
    lower(assessment_type)
  );

create index assessment_style_source_sha_idx
  on public.assessment_style_evidence (source_sha256);

alter table public.assessment_style_evidence
  enable row level security;

revoke all
  on public.assessment_style_evidence
  from public, anon, authenticated;

grant select, insert, update, delete
  on public.assessment_style_evidence
  to service_role;


-- Vector ranking is deliberately restricted to an already matched
-- subject + evidence kind. Developmental fallback remains application-owned.
create function public.match_assessment_style_evidence(
  p_subject text,
  p_kind text,
  p_query_embedding extensions.vector(2048),
  p_limit integer default 100
)
returns table (
  id text,
  level text,
  subject text,
  assessment_type text,
  kind text,
  evidence_text text,
  embedding_identity text,
  relevance_score double precision
)
language sql
security definer
stable
set search_path = public, extensions
as $$
  select
    e.id,
    e.level,
    e.subject,
    e.assessment_type,
    e.kind,
    e.evidence_text,
    e.embedding_identity,
    1 - (
      e.embedding OPERATOR(extensions.<=>)
      p_query_embedding
    ) as relevance_score
  from public.assessment_style_evidence e
  where auth.role() = 'service_role'
    and lower(e.subject) = lower(trim(p_subject))
    and e.kind = p_kind
  order by
    e.embedding OPERATOR(extensions.<=>)
      p_query_embedding
  limit least(
    greatest(p_limit, 1),
    200
  );
$$;

revoke all
  on function public.match_assessment_style_evidence(
    text,
    text,
    extensions.vector,
    integer
  )
  from public, anon, authenticated;

grant execute
  on function public.match_assessment_style_evidence(
    text,
    text,
    extensions.vector,
    integer
  )
  to service_role;
