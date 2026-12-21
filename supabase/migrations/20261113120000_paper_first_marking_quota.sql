-- New paper-first exams receive one initial marking attempt and two retries.
-- Existing exams keep their original two-attempt limit.
create or replace function public.claim_marking_retry(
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
  if not found then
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
  if v_exam.content #>> '{meta,markingStatus}' is distinct from 'needs_attention' or exists(select 1 from public.marking_schemes where exam_id=p_exam_id) then
    return query select 'invalid'::text,null::uuid,null::integer; return;
  end if;
  if v_exam.revision<>p_expected_revision then return query select 'stale'::text,null::uuid,null::integer; return; end if;
  if exists(select 1 from public.ai_operation_reservations where target_exam_id=p_exam_id and operation_type='regeneration' and status='active') then
    return query select 'busy'::text,null::uuid,null::integer; return;
  end if;
  if (select count(*) from public.ai_operation_reservations where teacher_id=p_teacher_id and target_exam_id=p_exam_id and target_slot_id='__marking_scheme__') >= (case when v_exam.content #>> '{meta,markingInitialAllowance}' = 'true' then 3 else 2 end) then
    return query select 'quota_exceeded'::text,null::uuid,null::integer; return;
  end if;
  insert into public.ai_operation_reservations(teacher_id,operation_type,request_key,target_exam_id,target_slot_id,status,lease_expires_at)
    values(p_teacher_id,'regeneration',p_request_key,p_exam_id,'__marking_scheme__','active',now()+interval '330 seconds') returning id into v_id;
  return query select 'acquired'::text,v_id,null::integer;
end;
$$;
revoke all on function public.claim_marking_retry(uuid,uuid,uuid,integer) from public,anon,authenticated;
grant execute on function public.claim_marking_retry(uuid,uuid,uuid,integer) to service_role;



