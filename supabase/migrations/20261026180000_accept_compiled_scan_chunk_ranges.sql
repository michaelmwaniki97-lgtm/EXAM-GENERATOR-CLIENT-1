-- Scan text compilation uses page-version ranges after applying reviewed inclusions
-- and exclusions. Validate those ranges against the immutable reviewed snapshot.
-- Keep the earlier scan:<selection-id> form for already saved exam revisions.
create or replace function public.reviewed_scan_chunk_available(snapshot jsonb, candidate jsonb)
returns boolean
language plpgsql
immutable
set search_path = pg_catalog
as $$
declare
  legacy_id text;
  parts text[];
  page jsonb;
  selected_page jsonb;
  item jsonb;
  start_pos integer;
  end_pos integer;
  page_length integer;
  allowed int4multirange := '{}'::int4multirange;
  excluded int4multirange := '{}'::int4multirange;
begin
  if candidate->>'topicId' <> 'teacher_scan' then return false; end if;
  legacy_id := substring(candidate->>'id' from '^scan:([0-9a-f-]{36})$');
  if legacy_id is not null then
    return exists (
      select 1 from jsonb_array_elements(snapshot->'selections') selection
      where selection->>'id' = legacy_id and selection->>'type' in ('whole_page', 'text_span')
    );
  end if;
  parts := regexp_match(candidate->>'id', '^scan:([0-9a-f-]{36}):([0-9]{1,6})-([0-9]{1,6})$');
  if parts is null then return false; end if;
  start_pos := parts[2]::integer;
  end_pos := parts[3]::integer;
  for page in select value from jsonb_array_elements(snapshot->'pages') loop
    if page->>'pageVersionId' = parts[1] then selected_page := page; exit; end if;
  end loop;
  if selected_page is null or selected_page->>'extractionStatus' <> 'corrected' then return false; end if;
  page_length := char_length(selected_page->>'text');
  if start_pos < 0 or end_pos <= start_pos or end_pos > page_length
     or candidate->>'pageStart' <> ((selected_page->>'position')::integer + 1)::text
     or candidate->>'pageEnd' <> candidate->>'pageStart' then return false; end if;
  for item in select value from jsonb_array_elements(snapshot->'selections') loop
    if item->>'pageVersionId' <> parts[1] then continue; end if;
    if item->>'type' = 'exclude_page' then return false; end if;
    if item->>'type' = 'whole_page' then
      allowed := allowed + int4multirange(int4range(0, page_length, '[)'));
    elsif item->>'type' = 'text_span' then
      allowed := allowed + int4multirange(int4range((item->>'textStart')::integer, (item->>'textEnd')::integer, '[)'));
    elsif item->>'type' = 'exclude_text_span' then
      excluded := excluded + int4multirange(int4range((item->>'textStart')::integer, (item->>'textEnd')::integer, '[)'));
    end if;
  end loop;
  return int4range(start_pos, end_pos, '[)') <@ (allowed - excluded);
end;
$$;

-- Keep the teacher-reviewed scan placeholder separate from real curriculum IDs.
-- Version 2 textbook manifests pin each selected topic to its source grade.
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
  scan_revision record;
  scoped_id text;
  scan_mode boolean;
begin
  manifest := new.content->'meta'->'client1Grounding';
  if TG_OP = 'UPDATE' and old.content->'meta' ? 'client1Grounding' and (manifest is null or manifest = 'null'::jsonb) then raise exception 'grounding_cannot_be_removed'; end if;
  if manifest is null or manifest = 'null'::jsonb then return new; end if;
  if manifest->>'version' not in ('1','2') or manifest->'scope'->>'confirmed' <> 'true' or jsonb_array_length(manifest->'scope'->'topicIds') = 0 or jsonb_array_length(manifest->'sources') = 0 then raise exception 'invalid_grounding'; end if;
  scan_mode := manifest->>'textbookId' = 'teacher_scan';
  if scan_mode then
    if manifest->>'version' <> '1' or jsonb_array_length(manifest->'scope'->'topicIds') <> 1 or manifest->'scope'->'topicIds'->>0 <> '00000000-0000-4000-8000-000000000001' or jsonb_array_length(manifest->'sources') <> 1 or manifest->'sources'->0->>'kind' <> 'teacher_scan' then raise exception 'invalid_scan_scope'; end if;
  else
    for scoped_id in select jsonb_array_elements_text(manifest->'scope'->'topicIds') loop
      if not exists (
        select 1 from public.sub_strands ss join public.strands st on st.id = ss.strand_id
        where ss.id = scoped_id::uuid and st.subject_id = new.subject_id and st.is_active
          and (st.grade_id = new.grade_id or (manifest->>'version' = '2' and exists (
            select 1 from jsonb_array_elements(manifest->'sources') s,
              jsonb_array_elements(s->'chunks') c
            where s->>'kind' = 'textbook' and s->>'gradeId' = st.grade_id::text and c->>'topicId' = scoped_id
          )))
      ) then raise exception 'grounding_outside_curriculum'; end if;
    end loop;
  end if;
  if not exists (select 1 from jsonb_array_elements(manifest->'sources') x where x->>'kind' in ('textbook', 'teacher_scan')) then raise exception 'textbook_required'; end if;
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
      if not found or book.processing_status <> 'ready' or book.content_sha256 <> source->>'sha256' or book.textbook_id <> (case when manifest->>'version' = '2' then (source->>'textbookId')::uuid else (manifest->>'textbookId')::uuid end) or not exists (select 1 from public.textbooks where id = book.textbook_id and grade_id = (case when manifest->>'version' = '2' then (source->>'gradeId')::uuid else new.grade_id end) and subject_id = new.subject_id) then raise exception 'textbook_grounding_unavailable'; end if;
      for chunk in select * from jsonb_array_elements(source->'chunks') loop
        if not exists (select 1 from public.textbook_chunks c where c.id = (chunk->>'id')::uuid and c.document_id = book.id and (manifest->>'version' <> '2' or (chunk->>'topicId')::uuid in (select ss.id from public.sub_strands ss join public.strands st on st.id=ss.strand_id where st.grade_id=(source->>'gradeId')::uuid and st.subject_id=new.subject_id))) then raise exception 'textbook_chunk_unavailable'; end if;
      end loop;
    elsif source->>'kind' = 'teacher_scan' then
      select evidence.evidence into scan_revision from public.teacher_scan_evidence_revisions evidence join public.teacher_scan_sessions session on session.id=evidence.session_id and session.teacher_id=evidence.teacher_id where evidence.session_id=(source->>'documentId')::uuid and evidence.teacher_id=new.teacher_id and evidence.revision=(source->>'revision')::integer and evidence.evidence_sha256=source->>'sha256' and session.status='reviewed' and session.reviewed_revision=evidence.revision for share of evidence, session;
      if not scan_mode or not found or source->>'embeddingIdentity' <> 'teacher_scan' then raise exception 'teacher_scan_grounding_unavailable'; end if;
      for chunk in select * from jsonb_array_elements(source->'chunks') loop
        if not public.reviewed_scan_chunk_available(scan_revision.evidence, chunk) then raise exception 'scan_chunk_unavailable'; end if;
      end loop;
    else raise exception 'unknown_grounding_source'; end if;
  end loop;
  insert into public.exam_grounding_sources(exam_id, exam_revision, teacher_id, manifest) values(new.id, new.revision, new.teacher_id, manifest) on conflict(exam_id, exam_revision) do update set manifest = excluded.manifest;
  return new;
end;
$$;
