-- Client1 additive private materials. Apply only to the isolated Client1 database.
alter table public.textbook_documents add column client1_authorized boolean not null default false;

create table public.teacher_note_documents (
 id uuid primary key,
 teacher_id uuid not null references public.teachers(id) on delete cascade,
 grade_id uuid not null references public.grades(id),
 subject_id uuid not null references public.subjects(id),
 textbook_id uuid references public.textbooks(id),
 title text not null check (char_length(title) between 1 and 180),
 storage_key text not null unique,
 content_sha256 text not null check (content_sha256 ~ '^[0-9a-f]{64}$'),
 file_size integer not null check (file_size between 1 and 12582912),
 status text not null default 'uploaded' check (status in ('uploaded','processing','ready','failed','retired','deleted')),
 processing_error text,
 page_count integer check(page_count > 0),
 chunk_count integer not null default 0 check(chunk_count >= 0),
 embedding_identity text,
 revision integer not null default 0 check(revision >= 0),
 lease_token uuid,
 lease_expires_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 retired_at timestamptz,
 deleted_at timestamptz,
 unique(id,teacher_id),
 check(storage_key = 'teacher-notes/' || teacher_id::text || '/' || id::text || '/source.pdf'),
 check(status <> 'ready' or (page_count is not null and page_count > 0 and chunk_count > 0 and embedding_identity is not null))
);
create table public.teacher_note_topics (
 document_id uuid not null,
 teacher_id uuid not null,
 topic_id uuid not null references public.sub_strands(id),
 primary key(document_id,topic_id),
 foreign key(document_id,teacher_id) references public.teacher_note_documents(id,teacher_id) on delete cascade
);
create table public.teacher_note_chunks (
 id uuid primary key default gen_random_uuid(),
 document_id uuid not null,
 teacher_id uuid not null,
 revision integer not null,
 chunk_index integer not null check(chunk_index >= 0),
 page_start integer not null check(page_start > 0),
 page_end integer not null check(page_end >= page_start),
 text text not null check(char_length(text) between 40 and 3000),
 embedding extensions.vector(2048) not null,
 foreign key(document_id,teacher_id) references public.teacher_note_documents(id,teacher_id) on delete cascade,
 unique(document_id,revision,chunk_index)
);
create table public.exam_grounding_sources (
 exam_id uuid not null references public.exams(id) on delete cascade,
 exam_revision integer not null,
 teacher_id uuid not null references public.teachers(id) on delete cascade,
 manifest jsonb not null,
 created_at timestamptz not null default now(),
 primary key(exam_id,exam_revision)
);
create index teacher_notes_owner_context on public.teacher_note_documents(teacher_id,grade_id,subject_id,status);
create index teacher_note_chunks_document on public.teacher_note_chunks(document_id,revision);
create index teacher_note_topics_owner on public.teacher_note_topics(teacher_id,topic_id);

alter table public.teacher_note_documents enable row level security;
alter table public.teacher_note_topics enable row level security;
alter table public.teacher_note_chunks enable row level security;
alter table public.exam_grounding_sources enable row level security;
create policy notes_owner on public.teacher_note_documents for select to authenticated using (teacher_id in (select id from public.teachers where user_id=auth.uid()));
create policy note_topics_owner on public.teacher_note_topics for select to authenticated using (teacher_id in (select id from public.teachers where user_id=auth.uid()));
create policy note_chunks_owner on public.teacher_note_chunks for select to authenticated using (teacher_id in (select id from public.teachers where user_id=auth.uid()));
create policy grounding_owner on public.exam_grounding_sources for select to authenticated using (teacher_id in (select id from public.teachers where user_id=auth.uid()));
revoke all on public.teacher_note_documents,public.teacher_note_topics,public.teacher_note_chunks,public.exam_grounding_sources from public,anon,authenticated;
grant select on public.teacher_note_documents,public.teacher_note_topics,public.teacher_note_chunks,public.exam_grounding_sources to authenticated;
grant select,insert,update,delete on public.teacher_note_documents,public.teacher_note_topics,public.teacher_note_chunks,public.exam_grounding_sources to service_role;

create function public.validate_teacher_note_context() returns trigger language plpgsql set search_path=public as $$
begin
 if new.textbook_id is not null and not exists(select 1 from public.textbooks where id=new.textbook_id and grade_id=new.grade_id and subject_id=new.subject_id) then raise exception 'note_textbook_context_mismatch'; end if;
 if TG_OP='UPDATE' and (new.teacher_id<>old.teacher_id or new.grade_id<>old.grade_id or new.subject_id<>old.subject_id or new.textbook_id is distinct from old.textbook_id or new.content_sha256<>old.content_sha256) then raise exception 'note_identity_immutable'; end if;
 return new;
end $$;
create trigger teacher_note_context before insert or update on public.teacher_note_documents for each row execute function public.validate_teacher_note_context();
create function public.validate_teacher_note_topic() returns trigger language plpgsql set search_path=public as $$
begin
 if not exists(select 1 from public.teacher_note_documents d join public.sub_strands ss on ss.id=new.topic_id join public.strands s on s.id=ss.strand_id where d.id=new.document_id and d.teacher_id=new.teacher_id and s.grade_id=d.grade_id and s.subject_id=d.subject_id and s.is_active) then raise exception 'note_topic_outside_curriculum'; end if;
 return new;
end $$;
create trigger teacher_note_topic before insert or update on public.teacher_note_topics for each row execute function public.validate_teacher_note_topic();

-- Runs inside the existing reservation-aware exam/marking persistence transaction.
create function public.persist_client1_grounding() returns trigger language plpgsql security definer set search_path=public,extensions as $$
declare manifest jsonb; source jsonb; chunk jsonb; note public.teacher_note_documents; book public.textbook_documents; scoped_id text;
begin
 manifest := new.content->'meta'->'client1Grounding';
 if TG_OP='UPDATE' and old.content->'meta' ? 'client1Grounding' and (manifest is null or manifest='null'::jsonb) then raise exception 'grounding_cannot_be_removed'; end if;
 if manifest is null or manifest='null'::jsonb then return new; end if;
 if manifest->>'version'<>'1' or manifest->'scope'->>'confirmed'<>'true' or jsonb_array_length(manifest->'scope'->'topicIds')=0 or jsonb_array_length(manifest->'sources')=0 then raise exception 'invalid_grounding'; end if;
 for scoped_id in select jsonb_array_elements_text(manifest->'scope'->'topicIds') loop
  if not exists(select 1 from public.sub_strands ss join public.strands st on st.id=ss.strand_id where ss.id=scoped_id::uuid and st.grade_id=new.grade_id and st.subject_id=new.subject_id and st.is_active) then raise exception 'grounding_outside_curriculum'; end if;
 end loop;
 if not exists(select 1 from jsonb_array_elements(manifest->'sources') x where x->>'kind' in ('textbook','teacher_scan')) then raise exception 'textbook_required'; end if;
 for source in select * from jsonb_array_elements(manifest->'sources') loop
  if jsonb_array_length(source->'chunks')=0 then raise exception 'source_evidence_required'; end if;
  if source->>'kind'='note' then
   select * into note from public.teacher_note_documents where id=(source->>'documentId')::uuid and teacher_id=new.teacher_id for share;
   if not found or note.status<>'ready' or note.grade_id<>new.grade_id or note.subject_id<>new.subject_id or (note.textbook_id is not null and note.textbook_id<>(manifest->>'textbookId')::uuid) or note.revision<>(source->>'revision')::integer or note.content_sha256<>source->>'sha256' or note.embedding_identity<>source->>'embeddingIdentity' then raise exception 'note_grounding_unavailable'; end if;
   for chunk in select * from jsonb_array_elements(source->'chunks') loop
    if not exists(select 1 from public.teacher_note_chunks c where c.id=(chunk->>'id')::uuid and c.document_id=note.id and c.teacher_id=new.teacher_id and c.revision=note.revision) then raise exception 'note_chunk_unavailable'; end if;
   end loop;
  elsif source->>'kind'='textbook' then
   select * into book from public.textbook_documents where id=(source->>'documentId')::uuid for share;
   if not found or book.processing_status<>'ready' or book.content_sha256<>source->>'sha256' or book.textbook_id<>(manifest->>'textbookId')::uuid or not exists(select 1 from public.textbooks where id=book.textbook_id and grade_id=new.grade_id and subject_id=new.subject_id) then raise exception 'textbook_grounding_unavailable'; end if;
   for chunk in select * from jsonb_array_elements(source->'chunks') loop
    if not exists(select 1 from public.textbook_chunks c where c.id=(chunk->>'id')::uuid and c.document_id=book.id) then raise exception 'textbook_chunk_unavailable'; end if;
   end loop;
  elsif source->>'kind'='teacher_scan' then
   if manifest->>'textbookId'<>'teacher_scan' or not exists(select 1 from public.teacher_scan_evidence_revisions evidence where evidence.session_id=(source->>'documentId')::uuid and evidence.teacher_id=new.teacher_id and evidence.revision=(source->>'revision')::integer) then raise exception 'teacher_scan_grounding_unavailable'; end if;
  else raise exception 'unknown_grounding_source'; end if;
 end loop;
 insert into public.exam_grounding_sources(exam_id,exam_revision,teacher_id,manifest) values(new.id,new.revision,new.teacher_id,manifest) on conflict(exam_id,exam_revision) do update set manifest=excluded.manifest;
 return new;
end $$;
revoke all on function public.persist_client1_grounding(),public.validate_teacher_note_context(),public.validate_teacher_note_topic() from public,anon,authenticated;
create trigger client1_grounding_persistence after insert or update of content on public.exams for each row execute function public.persist_client1_grounding();
