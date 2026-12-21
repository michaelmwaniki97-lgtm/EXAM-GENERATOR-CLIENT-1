create unique index question_bank_versions_source_slot_unique
  on public.question_bank_versions(source_exam_id, source_slot_id)
  where source_exam_id is not null;
