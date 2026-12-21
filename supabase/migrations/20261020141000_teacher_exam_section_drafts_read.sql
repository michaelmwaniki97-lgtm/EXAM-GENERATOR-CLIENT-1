-- The read action uses an authenticated transaction; RLS still limits rows to their owner.
grant select on public.teacher_exam_section_drafts to authenticated;
