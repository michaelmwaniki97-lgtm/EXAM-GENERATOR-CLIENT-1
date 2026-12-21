-- Text, rotation, and metadata revisions retain the immutable private image.
-- Replacement uploads receive a new key, so only the global uniqueness rule is removed.
alter table public.teacher_scan_page_versions
  drop constraint teacher_scan_page_versions_storage_key_key;
