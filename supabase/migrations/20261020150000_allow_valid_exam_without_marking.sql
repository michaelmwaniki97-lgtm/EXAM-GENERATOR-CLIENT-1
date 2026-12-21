-- A verified candidate paper may be saved when its separate marking stage fails.
-- A null marking payload creates no marking-scheme row; never store placeholders.
create or replace function public.persist_generated_exam_and_complete_ai_operation(
  p_teacher_id uuid, p_reservation_id uuid, p_request_key uuid,
  p_subject_id uuid, p_grade_id uuid, p_exam_type text,
  p_marks integer, p_duration integer, p_difficulty text,
  p_term text, p_year integer, p_exam_content jsonb, p_marking_content jsonb
)
returns uuid language plpgsql security definer set search_path = pg_catalog
as $$
declare v_reservation public.ai_operation_reservations; v_exam_id uuid; v_question_issues jsonb;
begin
  if p_teacher_id is null or p_reservation_id is null or p_request_key is null or
     p_subject_id is null or p_grade_id is null or p_exam_type is null or
     p_marks is null or p_duration is null or p_difficulty is null or
     p_term is null or p_year is null or p_exam_content is null then
    raise exception using errcode = '22023', message = 'invalid_generation_persistence';
  end if;
  if p_marking_content is null and p_exam_content #>> '{meta,markingStatus}' is distinct from 'needs_attention' then
    raise exception using errcode = '22023', message = 'missing_marking_status';
  end if;
  v_question_issues := p_exam_content #> '{meta,questionIssues}';
  if v_question_issues is not null and jsonb_typeof(v_question_issues) <> 'array' then
    raise exception using errcode = '22023', message = 'invalid_question_review_state';
  end if;
  select * into v_reservation from public.ai_operation_reservations
    where id = p_reservation_id for update;
  if not found or v_reservation.teacher_id <> p_teacher_id or
     v_reservation.operation_type <> 'generation' or
     v_reservation.request_key <> p_request_key or
     v_reservation.status <> 'active' or v_reservation.lease_expires_at <= now() then
    raise exception using errcode = 'P0001', message = 'invalid_generation_reservation';
  end if;
  insert into public.exams(
    teacher_id, subject_id, grade_id, exam_type, marks, duration, difficulty,
    term, year, status, generation_request_key, content
  ) values (
    p_teacher_id, p_subject_id, p_grade_id, p_exam_type, p_marks, p_duration,
    p_difficulty, p_term, p_year,
    case when jsonb_array_length(coalesce(v_question_issues, '[]'::jsonb)) > 0 then 'draft' else 'generated' end,
    p_request_key, p_exam_content
  ) returning id into v_exam_id;
  if p_marking_content is not null then
    insert into public.marking_schemes(exam_id, content) values (v_exam_id, p_marking_content);
  end if;
  update public.ai_operation_reservations
    set status = 'completed', result_exam_id = v_exam_id, completed_at = now(), lease_expires_at = now()
    where id = p_reservation_id;
  return v_exam_id;
end;
$$;

revoke all on function public.persist_generated_exam_and_complete_ai_operation(uuid, uuid, uuid, uuid, uuid, text, integer, integer, text, text, integer, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.persist_generated_exam_and_complete_ai_operation(uuid, uuid, uuid, uuid, uuid, text, integer, integer, text, text, integer, jsonb, jsonb) to service_role;

create function public.update_paper_without_marking(
  p_exam_id uuid, p_teacher_id uuid, p_expected_revision integer, p_exam_content jsonb
)
returns integer language plpgsql set search_path = pg_catalog
as $$
declare v_exam public.exams%rowtype; v_revision integer; v_issues jsonb;
begin
  if p_exam_id is null or p_teacher_id is null or p_expected_revision < 1 or p_exam_content is null then
    raise exception using errcode = '22023', message = 'invalid_paper_update';
  end if;
  select * into v_exam from public.exams where id=p_exam_id for update;
  if not found or v_exam.teacher_id<>p_teacher_id then raise exception using errcode='P0001', message='exam_not_editable'; end if;
  if v_exam.status in ('paid','downloaded') then raise exception using errcode='P0001', message='exam_locked'; end if;
  if v_exam.revision<>p_expected_revision then raise exception using errcode='40001', message='stale_exam_revision'; end if;
  if v_exam.content #>> '{meta,markingStatus}' is distinct from 'needs_attention' or exists(select 1 from public.marking_schemes where exam_id=p_exam_id) or
     p_exam_content #>> '{meta,markingStatus}' is distinct from 'needs_attention' then
    raise exception using errcode='P0001', message='marking_state_changed';
  end if;
  v_issues := p_exam_content #> '{meta,questionIssues}';
  if jsonb_typeof(v_issues) is distinct from 'array' then raise exception using errcode='22023', message='invalid_question_review_state'; end if;
  update public.exams set content=p_exam_content,
    status=case when jsonb_array_length(v_issues)>0 then 'draft' else 'generated' end,
    revision=revision+1 where id=p_exam_id returning revision into v_revision;
  return v_revision;
end;
$$;
revoke all on function public.update_paper_without_marking(uuid,uuid,integer,jsonb) from public,anon,authenticated;
grant execute on function public.update_paper_without_marking(uuid,uuid,integer,jsonb) to service_role;

create function public.claim_marking_retry(
  p_teacher_id uuid, p_exam_id uuid, p_request_key uuid, p_expected_revision integer
)
returns table(outcome text, reservation_id uuid, result_revision integer)
language plpgsql security definer set search_path = pg_catalog
as $$
declare v_exam public.exams%rowtype; v_existing public.ai_operation_reservations; v_id uuid;
begin
  if p_teacher_id is null or p_exam_id is null or p_request_key is null or p_expected_revision < 1 then
    return query select 'invalid'::text,null::uuid,null::integer; return;
  end if;
  perform 1 from public.teachers where id=p_teacher_id for update;
  if not found then return query select 'invalid'::text,null::uuid,null::integer; return; end if;
  select * into v_exam from public.exams where id=p_exam_id and teacher_id=p_teacher_id for update;
  if not found or v_exam.content #>> '{meta,markingStatus}' is distinct from 'needs_attention' or exists(select 1 from public.marking_schemes where exam_id=p_exam_id) then
    return query select 'invalid'::text,null::uuid,null::integer; return;
  end if;
  update public.ai_operation_reservations set status='expired',completed_at=now()
    where teacher_id=p_teacher_id and target_exam_id=p_exam_id and status='active' and lease_expires_at<=now();
  select * into v_existing from public.ai_operation_reservations where teacher_id=p_teacher_id and operation_type='regeneration' and request_key=p_request_key;
  if found then
    if v_existing.target_exam_id<>p_exam_id or v_existing.target_slot_id<>'__marking_scheme__' then return query select 'terminal'::text,v_existing.id,null::integer;
    elsif v_existing.status='completed' then return query select 'completed'::text,v_existing.id,v_existing.result_revision;
    elsif v_existing.status='active' then return query select 'duplicate_active'::text,v_existing.id,null::integer;
    else return query select 'terminal'::text,v_existing.id,null::integer; end if;
    return;
  end if;
  if v_exam.revision<>p_expected_revision then return query select 'stale'::text,null::uuid,null::integer; return; end if;
  if exists(select 1 from public.ai_operation_reservations where target_exam_id=p_exam_id and operation_type='regeneration' and status='active') then
    return query select 'busy'::text,null::uuid,null::integer; return;
  end if;
  if (select count(*) from public.ai_operation_reservations where teacher_id=p_teacher_id and target_exam_id=p_exam_id and target_slot_id='__marking_scheme__')>=2 then
    return query select 'quota_exceeded'::text,null::uuid,null::integer; return;
  end if;
  insert into public.ai_operation_reservations(teacher_id,operation_type,request_key,target_exam_id,target_slot_id,status,lease_expires_at)
    values(p_teacher_id,'regeneration',p_request_key,p_exam_id,'__marking_scheme__','active',now()+interval '330 seconds') returning id into v_id;
  return query select 'acquired'::text,v_id,null::integer;
end;
$$;
revoke all on function public.claim_marking_retry(uuid,uuid,uuid,integer) from public,anon,authenticated;
grant execute on function public.claim_marking_retry(uuid,uuid,uuid,integer) to service_role;

create function public.complete_marking_retry(
  p_teacher_id uuid, p_reservation_id uuid, p_request_key uuid,
  p_exam_id uuid, p_expected_revision integer, p_exam_content jsonb, p_marking_content jsonb
)
returns integer language plpgsql security definer set search_path = pg_catalog
as $$
declare v_exam public.exams%rowtype; v_reservation public.ai_operation_reservations; v_revision integer;
begin
  if p_exam_content is null or p_marking_content is null or jsonb_typeof(p_marking_content->'entries') is distinct from 'array' or jsonb_array_length(p_marking_content->'entries')<1 then
    raise exception using errcode='22023',message='invalid_marking_retry';
  end if;
  select * into v_reservation from public.ai_operation_reservations where id=p_reservation_id for update;
  if not found or v_reservation.teacher_id<>p_teacher_id or v_reservation.operation_type<>'regeneration' or v_reservation.target_exam_id<>p_exam_id or v_reservation.target_slot_id<>'__marking_scheme__' or v_reservation.request_key<>p_request_key or v_reservation.status<>'active' or v_reservation.lease_expires_at<=now() then
    raise exception using errcode='P0001',message='invalid_marking_retry_reservation';
  end if;
  select * into v_exam from public.exams where id=p_exam_id for update;
  if not found or v_exam.teacher_id<>p_teacher_id or v_exam.revision<>p_expected_revision or v_exam.content #>> '{meta,markingStatus}' is distinct from 'needs_attention' or exists(select 1 from public.marking_schemes where exam_id=p_exam_id) then
    raise exception using errcode='40001',message='stale_marking_retry';
  end if;
  insert into public.marking_schemes(exam_id,content) values(p_exam_id,p_marking_content);
  update public.exams set content=p_exam_content,revision=revision+1 where id=p_exam_id returning revision into v_revision;
  update public.ai_operation_reservations set status='completed',result_revision=v_revision,completed_at=now(),lease_expires_at=now() where id=p_reservation_id;
  return v_revision;
end;
$$;
revoke all on function public.complete_marking_retry(uuid,uuid,uuid,uuid,integer,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.complete_marking_retry(uuid,uuid,uuid,uuid,integer,jsonb,jsonb) to service_role;

create function public.save_failed_marking_retry_progress(
  p_teacher_id uuid, p_reservation_id uuid, p_request_key uuid,
  p_exam_id uuid, p_expected_revision integer, p_entries jsonb, p_reason text
)
returns integer language plpgsql security definer set search_path = pg_catalog
as $$
declare v_exam public.exams%rowtype; v_reservation public.ai_operation_reservations; v_revision integer;
begin
  if jsonb_typeof(p_entries) is distinct from 'array' or length(p_reason)>120 then raise exception using errcode='22023',message='invalid_marking_progress'; end if;
  select * into v_reservation from public.ai_operation_reservations where id=p_reservation_id for update;
  if not found or v_reservation.teacher_id<>p_teacher_id or v_reservation.target_exam_id<>p_exam_id or v_reservation.target_slot_id<>'__marking_scheme__' or v_reservation.request_key<>p_request_key or v_reservation.status<>'active' then
    raise exception using errcode='P0001',message='invalid_marking_retry_reservation';
  end if;
  select * into v_exam from public.exams where id=p_exam_id for update;
  if not found or v_exam.teacher_id<>p_teacher_id or v_exam.revision<>p_expected_revision or v_exam.content #>> '{meta,markingStatus}' is distinct from 'needs_attention' or exists(select 1 from public.marking_schemes where exam_id=p_exam_id) then
    raise exception using errcode='40001',message='stale_marking_retry';
  end if;
  update public.exams set content=jsonb_set(jsonb_set(content,'{meta,retainedMarkingEntries}',p_entries,true),'{meta,markingFailureReason}',to_jsonb(p_reason),true), revision=revision+1
    where id=p_exam_id returning revision into v_revision;
  update public.ai_operation_reservations set status='failed',completed_at=now(),lease_expires_at=now() where id=p_reservation_id;
  return v_revision;
end;
$$;
revoke all on function public.save_failed_marking_retry_progress(uuid,uuid,uuid,uuid,integer,jsonb,text) from public,anon,authenticated;
grant execute on function public.save_failed_marking_retry_progress(uuid,uuid,uuid,uuid,integer,jsonb,text) to service_role;
