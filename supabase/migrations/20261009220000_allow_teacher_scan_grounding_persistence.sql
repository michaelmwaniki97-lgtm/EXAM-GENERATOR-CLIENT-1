-- A confirmed teacher scan is an alternative primary source.  Keep the
-- textbook validation intact, and accept a scan only when its immutable
-- evidence revision belongs to the exam's teacher.
create or replace function public.persist_client1_grounding()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  manifest jsonb;
  source jsonb;
  chunk jsonb;
  note record;
  book record;
  scoped_id text;
begin
  manifest := new.content->'meta'->'client1Grounding';
  if TG_OP = 'UPDATE' and old.content->'meta' ? 'client1Grounding' and (manifest is null or manifest = 'null'::jsonb) then
    raise exception 'grounding_cannot_be_removed';
  end if;
  if manifest is null or manifest = 'null'::jsonb then return new; end if;
  if manifest->>'version' <> '1' or manifest->'scope'->>'confirmed' <> 'true' or jsonb_array_length(manifest->'scope'->'topicIds') = 0 or jsonb_array_length(manifest->'sources') = 0 then
    raise exception 'invalid_grounding';
  end if;
  for scoped_id in select jsonb_array_elements_text(manifest->'scope'->'topicIds') loop
    if not exists (
      select 1 from public.sub_strands ss join public.strands st on st.id = ss.strand_id
      where ss.id = scoped_id::uuid and st.grade_id = new.grade_id and st.subject_id = new.subject_id and st.is_active
    ) then raise exception 'grounding_outside_curriculum'; end if;
  end loop;
  if not exists (select 1 from jsonb_array_elements(manifest->'sources') x where x->>'kind' in ('textbook', 'teacher_scan')) then
    raise exception 'textbook_required';
  end if;
  for source in select * from jsonb_array_elements(manifest->'sources') loop
    if jsonb_array_length(source->'chunks') = 0 then raise exception 'source_evidence_required'; end if;
    if source->>'kind' = 'note' then
      select * into note from public.teacher_note_documents where id = (source->>'documentId')::uuid and teacher_id = new.teacher_id for share;
      if not found or note.status <> 'ready' or note.grade_id <> new.grade_id or note.subject_id <> new.subject_id or (note.textbook_id is not null and note.textbook_id <> (manifest->>'textbookId')::uuid) or note.revision <> (source->>'revision')::integer or note.content_sha256 <> source->>'sha256' or note.embedding_identity <> source->>'embeddingIdentity' then raise exception 'note_grounding_unavailable'; end if;
      for chunk in select * from jsonb_array_elements(source->'chunks') loop
        if not exists (select 1 from public.teacher_note_chunks c where c.id = (chunk->>'id')::uuid and c.document_id = note.id and c.teacher_id = new.teacher_id and c.revision = note.revision) then raise exception 'note_chunk_unavailable'; end if;
      end loop;
    elsif source->>'kind' = 'textbook' then
      select * into book from public.textbook_documents where id = (source->>'documentId')::uuid for share;
      if not found or book.processing_status <> 'ready' or book.content_sha256 <> source->>'sha256' or book.textbook_id <> (manifest->>'textbookId')::uuid or not exists (select 1 from public.textbooks where id = book.textbook_id and grade_id = new.grade_id and subject_id = new.subject_id) then raise exception 'textbook_grounding_unavailable'; end if;
      for chunk in select * from jsonb_array_elements(source->'chunks') loop
        if not exists (select 1 from public.textbook_chunks c where c.id = (chunk->>'id')::uuid and c.document_id = book.id) then raise exception 'textbook_chunk_unavailable'; end if;
      end loop;
    elsif source->>'kind' = 'teacher_scan' then
      if manifest->>'textbookId' <> 'teacher_scan' or not exists (
        select 1 from public.teacher_scan_evidence_revisions evidence
        where evidence.session_id = (source->>'documentId')::uuid
          and evidence.teacher_id = new.teacher_id
          and evidence.revision = (source->>'revision')::integer
      ) then raise exception 'teacher_scan_grounding_unavailable'; end if;
    else raise exception 'unknown_grounding_source'; end if;
  end loop;
  insert into public.exam_grounding_sources(exam_id, exam_revision, teacher_id, manifest)
    values(new.id, new.revision, new.teacher_id, manifest)
    on conflict(exam_id, exam_revision) do update set manifest = excluded.manifest;
  return new;
end;
$$;
