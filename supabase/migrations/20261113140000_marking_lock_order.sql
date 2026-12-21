-- PROPOSED: do not apply without approval. Preserves existing function ACLs.
create or replace function public.complete_marking_retry(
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
  -- Match claim_marking_retry: teacher -> exam -> reservation.
  perform 1 from public.teachers where id=p_teacher_id for update;
  select * into v_exam from public.exams where id=p_exam_id for update;
  if not found or v_exam.teacher_id<>p_teacher_id then
    raise exception using errcode='40001',message='stale_marking_retry';
  end if;
  select * into v_reservation from public.ai_operation_reservations where id=p_reservation_id for update;
  if not found or v_reservation.teacher_id<>p_teacher_id or v_reservation.operation_type<>'regeneration' or v_reservation.target_exam_id<>p_exam_id or v_reservation.target_slot_id<>'__marking_scheme__' or v_reservation.request_key<>p_request_key or v_reservation.status<>'active' or v_reservation.lease_expires_at<=now() then
    raise exception using errcode='P0001',message='invalid_marking_retry_reservation';
  end if;

  if not found or v_exam.teacher_id<>p_teacher_id or v_exam.revision<>p_expected_revision or v_exam.content #>> '{meta,markingStatus}' is distinct from 'needs_attention' or exists(select 1 from public.marking_schemes where exam_id=p_exam_id) then
    raise exception using errcode='40001',message='stale_marking_retry';
  end if;
  insert into public.marking_schemes(exam_id,content) values(p_exam_id,p_marking_content);
  update public.exams set content=p_exam_content,revision=revision+1 where id=p_exam_id returning revision into v_revision;
  update public.ai_operation_reservations set status='completed',result_revision=v_revision,completed_at=now(),lease_expires_at=now() where id=p_reservation_id;
  return v_revision;
end;
$$;


create or replace function public.save_failed_marking_retry_progress(
  p_teacher_id uuid, p_reservation_id uuid, p_request_key uuid,
  p_exam_id uuid, p_expected_revision integer, p_entries jsonb, p_reason text
)
returns integer language plpgsql security definer set search_path = pg_catalog
as $$
declare v_exam public.exams%rowtype; v_reservation public.ai_operation_reservations; v_revision integer;
begin
  if jsonb_typeof(p_entries) is distinct from 'array' or length(p_reason)>120 then raise exception using errcode='22023',message='invalid_marking_progress'; end if;
  -- Match claim_marking_retry: teacher -> exam -> reservation.
  perform 1 from public.teachers where id=p_teacher_id for update;
  select * into v_exam from public.exams where id=p_exam_id for update;
  if not found or v_exam.teacher_id<>p_teacher_id then
    raise exception using errcode='40001',message='stale_marking_retry';
  end if;
  select * into v_reservation from public.ai_operation_reservations where id=p_reservation_id for update;
  if not found or v_reservation.teacher_id<>p_teacher_id or v_reservation.target_exam_id<>p_exam_id or v_reservation.target_slot_id<>'__marking_scheme__' or v_reservation.request_key<>p_request_key or v_reservation.status<>'active' then
    raise exception using errcode='P0001',message='invalid_marking_retry_reservation';
  end if;

  if not found or v_exam.teacher_id<>p_teacher_id or v_exam.revision<>p_expected_revision or v_exam.content #>> '{meta,markingStatus}' is distinct from 'needs_attention' or exists(select 1 from public.marking_schemes where exam_id=p_exam_id) then
    raise exception using errcode='40001',message='stale_marking_retry';
  end if;
  update public.exams set content=jsonb_set(jsonb_set(content,'{meta,retainedMarkingEntries}',p_entries,true),'{meta,markingFailureReason}',to_jsonb(p_reason),true), revision=revision+1
    where id=p_exam_id returning revision into v_revision;
  update public.ai_operation_reservations set status='failed',completed_at=now(),lease_expires_at=now() where id=p_reservation_id;
  return v_revision;
end;
$$;

