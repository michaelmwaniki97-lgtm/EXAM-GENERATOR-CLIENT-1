-- Source identity remains idempotent for v1 while permitting later immutable
-- revisions of that bank item from the same authoritative source slot.
drop index if exists public.question_bank_versions_source_slot_unique;
create unique index question_bank_versions_source_v1_unique
  on public.question_bank_versions(source_exam_id, source_slot_id)
  where version_number = 1;
