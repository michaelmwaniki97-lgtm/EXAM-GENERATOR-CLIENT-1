-- Forward-only visual evidence extension for reviewed teacher scans.
-- The caller is the grounding trigger. Do not grant direct access to crop metadata.
create or replace function public.reviewed_scan_crop_available(snapshot jsonb, candidate uuid, owner_id uuid, scan_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select coalesce(
    snapshot->>'version' = '3'
    and snapshot->>'source' = 'teacher_scan'
    and snapshot->>'sessionId' = scan_id::text
    and snapshot->>'visualGenerationAuthorized' = 'true'
    and exists (
      select 1
      from public.teacher_scan_crops c
      join public.teacher_scan_pages p on p.id = c.page_id and p.session_id = c.session_id and p.teacher_id = c.teacher_id and p.removed_at is null
      join public.teacher_scan_page_versions v on v.id = c.page_version_id and v.page_id = p.id and v.session_id = c.session_id and v.teacher_id = c.teacher_id and v.version = p.current_version
      where c.id = candidate and c.session_id = scan_id and c.teacher_id = owner_id and c.removed_at is null
        and c.storage_key = 'teacher-scans/' || owner_id || '/' || scan_id || '/crops/' || candidate || '.png'
        and c.mime_type = 'image/png' and c.byte_size between 1 and 2097152
        and c.content_sha256 ~ '^[0-9a-f]{64}$'
        and exists (
          select 1 from jsonb_array_elements(snapshot->'crops') crop
          join lateral jsonb_array_elements(snapshot->'pages') page on page->>'pageVersionId' = crop->>'pageVersionId'
          where crop->>'cropId' = candidate::text and crop->>'pageId' = p.id::text
            and crop->>'pageVersionId' = v.id::text and crop->'bounds' = c.bounds
            and crop->>'name' = c.name and crop->>'instructions' = c.instructions
            and crop->>'page' = (p.position + 1)::text and page->>'position' = p.position::text
        )
        and exists (
          select 1 from jsonb_array_elements(snapshot->'selections') selection
          where selection->>'type' = 'crop' and selection->>'cropMode' = 'exact' and selection->>'cropId' = candidate::text
        )
        and not exists (
          select 1 from jsonb_array_elements(snapshot->'selections') selection
          where (selection->>'type' = 'crop' and selection->>'cropMode' = 'exclude' and selection->>'cropId' = candidate::text)
             or (selection->>'type' = 'exclude_page' and selection->>'pageVersionId' = v.id::text)
        )
    ), false);
$$;
revoke all on function public.reviewed_scan_crop_available(jsonb, uuid, uuid, uuid) from public, anon, authenticated;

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
  assignment jsonb;
  section_row jsonb;
  question_row jsonb;
  crop_ref jsonb;
  resource jsonb;
  approved_crop jsonb;
  assigned_crop text;
  visual_count integer;
  has_visuals boolean;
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
    if source->>'kind' <> 'teacher_scan' and jsonb_array_length(source->'chunks') = 0 then raise exception 'source_evidence_required'; end if;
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
      has_visuals := jsonb_array_length(source->'chunks') = 0;
      for section_row in select value from jsonb_array_elements(coalesce(new.content->'sections', '[]'::jsonb)) loop
        for question_row in select value from jsonb_array_elements(coalesce(section_row->'questions', '[]'::jsonb)) loop
          if exists (select 1 from jsonb_array_elements(coalesce(question_row->'resources', '[]'::jsonb)) r where r->'payload'->>'kind' = 'teacher_scan_visual_evidence') then has_visuals := true; end if;
        end loop;
      end loop;
      for assignment in select value from jsonb_array_elements(coalesce(manifest->'sectionAssignments', '[]'::jsonb)) loop
        if jsonb_array_length(coalesce(assignment->'cropIds', '[]'::jsonb)) > 0 or jsonb_array_length(coalesce(assignment->'questionCrops', '[]'::jsonb)) > 0 then has_visuals := true; end if;
      end loop;
      if has_visuals then
        if jsonb_typeof(manifest->'sectionAssignments') <> 'array' or jsonb_array_length(manifest->'sectionAssignments') = 0
          or jsonb_typeof(new.content->'sections') <> 'array' or jsonb_array_length(new.content->'sections') = 0 then raise exception 'scan_visual_assignments_unavailable'; end if;
        if jsonb_array_length(manifest->'sectionAssignments') <> jsonb_array_length(new.content->'sections') then raise exception 'scan_visual_assignments_unavailable'; end if;
        for assignment in select value from jsonb_array_elements(manifest->'sectionAssignments') loop
          if jsonb_typeof(coalesce(assignment->'cropIds', '[]'::jsonb)) is distinct from 'array' or jsonb_typeof(coalesce(assignment->'questionCrops', '[]'::jsonb)) is distinct from 'array'
            or jsonb_typeof(assignment->'chunkIds') is distinct from 'array' then raise exception 'scan_visual_assignments_unavailable'; end if;
          if jsonb_array_length(source->'chunks') = 0 and jsonb_array_length(assignment->'chunkIds') <> 0 then raise exception 'scan_visual_assignments_unavailable'; end if;
          if (select count(*) from jsonb_array_elements(new.content->'sections') s where s->>'id' = assignment->>'sectionId') <> 1
            or (select count(*) from jsonb_array_elements(manifest->'sectionAssignments') a where a->>'sectionId' = assignment->>'sectionId') <> 1 then raise exception 'scan_visual_assignments_unavailable'; end if;
          for crop_ref in select value from jsonb_array_elements(coalesce(assignment->'cropIds', '[]'::jsonb)) loop
            if jsonb_typeof(crop_ref) <> 'string' or crop_ref #>> '{}' !~ '^[0-9a-f-]{36}$'
              or (select count(*) from jsonb_array_elements(assignment->'cropIds') c where c = crop_ref) <> 1
              or not public.reviewed_scan_crop_available(scan_revision.evidence, (crop_ref #>> '{}')::uuid, new.teacher_id, (source->>'documentId')::uuid)
            then raise exception 'scan_crop_unavailable'; end if;
          end loop;
          for crop_ref in select value from jsonb_array_elements(coalesce(assignment->'questionCrops', '[]'::jsonb)) loop
            if jsonb_typeof(crop_ref) <> 'object' or crop_ref->>'slotId' is null or crop_ref->>'cropId' is null
              or (select count(*) from jsonb_array_elements(assignment->'questionCrops') c where c->>'slotId' = crop_ref->>'slotId') <> 1
              or not exists (select 1 from jsonb_array_elements(assignment->'cropIds') c where c #>> '{}' = crop_ref->>'cropId')
              or not exists (select 1 from jsonb_array_elements(new.content->'sections') s, jsonb_array_elements(s->'questions') q where s->>'id' = assignment->>'sectionId' and q->>'slotId' = crop_ref->>'slotId')
            then raise exception 'scan_visual_assignments_unavailable'; end if;
          end loop;
        end loop;
        for section_row in select value from jsonb_array_elements(new.content->'sections') loop
          select value into assignment from jsonb_array_elements(manifest->'sectionAssignments') where value->>'sectionId' = section_row->>'id';
          if assignment is null or jsonb_typeof(section_row->'questions') <> 'array' or jsonb_array_length(section_row->'questions') = 0 then raise exception 'scan_visual_assignments_unavailable'; end if;
          for question_row in select value from jsonb_array_elements(section_row->'questions') loop
            if question_row->>'slotId' is null
              or (select count(*) from jsonb_array_elements(section_row->'questions') q where q->>'slotId' = question_row->>'slotId') <> 1 then raise exception 'scan_visual_assignments_unavailable'; end if;
            select value->>'cropId' into assigned_crop from jsonb_array_elements(coalesce(assignment->'questionCrops', '[]'::jsonb)) where value->>'slotId' = question_row->>'slotId';
            visual_count := 0;
            for resource in select value from jsonb_array_elements(coalesce(question_row->'resources', '[]'::jsonb)) loop
              if resource->'payload'->>'kind' <> 'teacher_scan_visual_evidence' then continue; end if;
              visual_count := visual_count + 1;
              if assigned_crop is null or resource->'payload'->'evidence'->>'cropId' is distinct from assigned_crop
                or resource->'payload'->'evidence'->>'sessionId' is distinct from source->>'documentId'
                or resource->'payload'->'evidence'->>'evidenceRevision' is distinct from source->>'revision' then raise exception 'scan_visual_resource_mismatch'; end if;
              select value into approved_crop from jsonb_array_elements(scan_revision.evidence->'crops') where value->>'cropId' = assigned_crop;
              if approved_crop is null or resource->'payload'->'evidence'->>'pageId' is distinct from approved_crop->>'pageId'
                or resource->'payload'->'evidence'->>'pageVersionId' is distinct from approved_crop->>'pageVersionId'
                or resource->'payload'->'evidence'->'bounds' is distinct from approved_crop->'bounds'
                or resource->'payload'->'evidence'->>'name' is distinct from approved_crop->>'name'
                or resource->'payload'->'evidence'->>'instructions' is distinct from approved_crop->>'instructions' then raise exception 'scan_visual_resource_mismatch'; end if;
            end loop;
            if visual_count <> (case when assigned_crop is null then 0 else 1 end)
              or (jsonb_array_length(source->'chunks') = 0 and assigned_crop is null) then raise exception 'scan_visual_resource_mismatch'; end if;
          end loop;
        end loop;
      elsif jsonb_array_length(source->'chunks') = 0 then
        raise exception 'source_evidence_required';
      end if;
    else raise exception 'unknown_grounding_source'; end if;
  end loop;
  insert into public.exam_grounding_sources(exam_id, exam_revision, teacher_id, manifest) values(new.id, new.revision, new.teacher_id, manifest) on conflict(exam_id, exam_revision) do update set manifest = excluded.manifest;
  return new;
end;
$$;
