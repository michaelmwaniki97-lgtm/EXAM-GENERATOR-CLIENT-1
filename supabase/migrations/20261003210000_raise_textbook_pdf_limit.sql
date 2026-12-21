-- Raise Client1 textbook PDF persistence limit from 12 MiB to 64 MiB.
-- Keep this aligned with MAX_PDF_BYTES in the application.

alter table public.textbook_documents
  drop constraint textbook_documents_file_size_check;

alter table public.textbook_documents
  add constraint textbook_documents_file_size_check
  check (file_size > 0 and file_size <= 67108864);

update storage.buckets
set file_size_limit = 67108864
where id = 'textbooks';
