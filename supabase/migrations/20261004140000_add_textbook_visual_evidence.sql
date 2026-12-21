-- Local textbook visual-source evidence only. No image bytes or retrieval state.
alter table public.textbook_documents
  add constraint textbook_documents_id_textbook_id_key unique (id, textbook_id);

create table public.textbook_visual_evidence (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null,
  textbook_id uuid not null,
  visual_region_id text not null check (char_length(trim(visual_region_id)) > 0),
  page_number integer not null check (page_number > 0),
  bounds jsonb not null check (jsonb_typeof(bounds) = 'object'),
  source_type text not null check (source_type in ('embedded_image', 'vector_drawing')),
  extraction_method text not null check (extraction_method = 'pdfjs_operator_list'),
  caption_evidence jsonb,
  nearby_text_evidence jsonb not null default '[]'::jsonb check (jsonb_typeof(nearby_text_evidence) = 'array'),
  hierarchy_node jsonb,
  hierarchy_path jsonb not null default '[]'::jsonb check (jsonb_typeof(hierarchy_path) = 'array'),
  hierarchy_page_range jsonb,
  confidence jsonb not null default '{}'::jsonb check (jsonb_typeof(confidence) = 'object'),
  evidence jsonb not null default '[]'::jsonb check (jsonb_typeof(evidence) = 'array'),
  created_at timestamptz not null default now(),
  foreign key (document_id, textbook_id)
    references public.textbook_documents(id, textbook_id) on delete cascade,
  unique (document_id, visual_region_id)
);

create index textbook_visual_evidence_document_page_idx
  on public.textbook_visual_evidence(document_id, page_number);

alter table public.textbook_visual_evidence enable row level security;

create policy textbook_visual_evidence_admin_select on public.textbook_visual_evidence
  for select to authenticated using (public.is_admin());

revoke all on public.textbook_visual_evidence from anon, authenticated;
grant select, insert, update, delete on public.textbook_visual_evidence to service_role;
