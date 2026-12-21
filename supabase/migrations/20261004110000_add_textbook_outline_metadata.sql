-- Persist only the verified structural summary; raw PDF layout and body text
-- remain in private storage/chunks and are never copied into this metadata.
alter table public.textbook_documents
  add column if not exists outline_metadata jsonb not null default '{}'::jsonb;

alter table public.textbook_documents
  add constraint textbook_documents_outline_metadata_object_check
  check (jsonb_typeof(outline_metadata) = 'object');
