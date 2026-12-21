-- Teacher access to an admin-ingested textbook requires an explicit publish action.
-- Existing documents remain unpublished until reviewed and published by an admin.
alter table public.textbook_documents
  add column if not exists client1_authorized boolean not null default false;
