-- Reviewed scan ranges use JavaScript string offsets (UTF-16 code units).
-- PostgreSQL char_length counts Unicode scalar values; astral characters
-- therefore need one additional unit each when validating immutable ranges.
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
  encoded bytea;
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
  encoded := convert_to(selected_page->>'text', 'UTF8');
  select char_length(selected_page->>'text') + count(*)::integer into page_length
  from generate_series(0, octet_length(encoded) - 1) byte_index
  where get_byte(encoded, byte_index) between 240 and 244;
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
