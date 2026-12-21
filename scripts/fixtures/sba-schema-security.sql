-- Run after sba-minimal-postgres.sql and the SBA migration in a disposable DB.
\set ON_ERROR_STOP on
begin;
insert into auth.users(id) values
  ('00000000-0000-4000-8000-000000000001'),
  ('00000000-0000-4000-8000-000000000002');
insert into public.teachers(id,user_id) values
  ('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000002');
insert into public.grades(id,name) values
  ('20000000-0000-4000-8000-000000000008','Grade 8'),
  ('20000000-0000-4000-8000-000000000009','Grade 9');
insert into public.subjects(id,name) values
  ('30000000-0000-4000-8000-000000000001','Integrated Science');
insert into public.sba_tasks(id,teacher_id,grade_id,subject_id,task,source_authorization) values
  ('40000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000008','30000000-0000-4000-8000-000000000001','{}','{}'),
  ('40000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000008','30000000-0000-4000-8000-000000000001','{}','{}');
insert into public.sba_learners(id,teacher_id,grade_id,learner_code,display_name) values
  ('50000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000008','L1','Learner One'),
  ('50000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000008','L2','Learner Two'),
  ('50000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000009','L3','Wrong Grade');
insert into public.sba_records(id,teacher_id,grade_id,task_id,learner_id,record) values
  ('60000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000008','40000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001',
   '{"version":1,"taskId":"40000000-0000-4000-8000-000000000001","learnerId":"50000000-0000-4000-8000-000000000001","revision":1,"status":"draft","evidence":[],"scores":[],"teacherFeedback":null}');

-- The owner can read only their own rows, and can mutate none as authenticated.
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $$ begin
  if (select count(*) from public.sba_tasks) <> 1 or
     (select count(*) from public.sba_learners) <> 2 or
     (select count(*) from public.sba_records) <> 1 then
    raise exception 'SBA owner read isolation failed';
  end if;
  begin
    update public.sba_records set status='scored' where true;
    raise exception 'Authenticated mutation unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
do $$ begin
  if (select count(*) from public.sba_tasks) <> 1 or
     (select count(*) from public.sba_learners) <> 1 or
     (select count(*) from public.sba_records) <> 0 then
    raise exception 'SBA second-owner read isolation failed';
  end if;
end $$;
reset role;

-- Composite keys reject a cross-teacher learner and a wrong-grade learner.
do $$ begin
  begin
    insert into public.sba_records(teacher_id,grade_id,task_id,learner_id,record) values
      ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000008','40000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000002',
       '{"version":1,"taskId":"40000000-0000-4000-8000-000000000001","learnerId":"50000000-0000-4000-8000-000000000002","revision":1,"status":"draft","evidence":[],"scores":[]}');
    raise exception 'Cross-teacher learner unexpectedly linked';
  exception when foreign_key_violation then null;
  end;
  begin
    insert into public.sba_records(teacher_id,grade_id,task_id,learner_id,record) values
      ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000008','40000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000003',
       '{"version":1,"taskId":"40000000-0000-4000-8000-000000000001","learnerId":"50000000-0000-4000-8000-000000000003","revision":1,"status":"draft","evidence":[],"scores":[]}');
    raise exception 'Wrong-grade learner unexpectedly linked';
  exception when foreign_key_violation then null;
  end;
end $$;

-- Revision, frozen rubric and scored-result guards are database-enforced.
do $$ begin
  begin
    update public.sba_records set record=jsonb_set(record,'{revision}','2')
      where id='60000000-0000-4000-8000-000000000001';
    raise exception 'Revision mismatch unexpectedly accepted';
  exception when raise_exception then
    if sqlerrm <> 'SBA record revision must advance exactly once' then raise; end if;
  end;
  begin
    update public.sba_records set revision=2,
      record=jsonb_set(record,'{revision}','2') - 'scores'
      where id='60000000-0000-4000-8000-000000000001';
    raise exception 'Incomplete record JSON unexpectedly accepted';
  exception when check_violation then null;
  end;
  begin
    update public.sba_tasks set task='{"changed":true}',revision=2
      where id='40000000-0000-4000-8000-000000000001';
    raise exception 'Rubric changed after a learner record';
  exception when raise_exception then
    if sqlerrm = 'Rubric changed after a learner record' then raise; end if;
  end;
end $$;
update public.sba_records set revision=2,status='scored',
  record=jsonb_set(jsonb_set(record,'{revision}','2'),'{status}','"scored"')
  where id='60000000-0000-4000-8000-000000000001';
do $$ begin
  begin
    update public.sba_records set revision=3,record=jsonb_set(record,'{revision}','3')
      where id='60000000-0000-4000-8000-000000000001';
    raise exception 'Scored record unexpectedly edited';
  exception when raise_exception then
    if sqlerrm = 'Scored record unexpectedly edited' then raise; end if;
  end;
end $$;
rollback;
select 'SBA_SCHEMA_SECURITY_PASS' as result;
