-- Immutable application records may only be removed by an explicitly marked
-- trusted maintenance transaction (used by disposable local integration tests).
create or replace function public.prevent_question_bank_version_mutation()
returns trigger
language plpgsql
as $$
begin
  if current_setting('app.allow_question_bank_version_cleanup', true) = 'on' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  raise exception 'question_bank_versions are immutable';
end;
$$;
