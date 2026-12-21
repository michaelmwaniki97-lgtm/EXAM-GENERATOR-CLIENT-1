-- Bank versions are append-only snapshots. New versions are inserted; existing
-- version payloads and lineage must never be changed or deleted in place.
create or replace function public.prevent_question_bank_version_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'question_bank_versions are immutable';
end;
$$;

drop trigger if exists question_bank_versions_immutable on public.question_bank_versions;
create trigger question_bank_versions_immutable
before update or delete on public.question_bank_versions
for each row execute function public.prevent_question_bank_version_mutation();
