-- Senior School catalogue foundation
-- Grades 10-12 use canonical KICD Senior School subject names.
--
-- IMPORTANT:
-- - This migration DOES NOT seed strands/sub-strands.
-- - It DOES NOT copy Grade 10 curriculum into Grades 11/12.
-- - It DOES NOT rename legacy subjects used by other grades/forms.
-- - Grade-specific subject availability continues to come from curriculum strands.
-- - Official KICD curriculum will be imported separately, grade by grade.

begin;

-- ---------------------------------------------------------------------------
-- Senior School grade ordering
-- ---------------------------------------------------------------------------

-- Make room for Grade 11 and Grade 12 before the legacy 8-4-4 Form sequence.
update public.grades
set sort_order = case name
  when 'Form 1' then 15
  when 'Form 2' then 16
  when 'Form 3' then 17
  when 'Form 4' then 18
  else sort_order
end
where name in (
  'Form 1',
  'Form 2',
  'Form 3',
  'Form 4'
);

-- Add missing Senior School grades without duplicating existing rows.
insert into public.grades (
  name,
  level,
  sort_order
)
select
  v.name,
  v.level,
  v.sort_order
from (
  values
    ('Grade 11', 'Senior School', 13),
    ('Grade 12', 'Senior School', 14)
) as v(name, level, sort_order)
where not exists (
  select 1
  from public.grades g
  where lower(g.name) = lower(v.name)
);

-- Normalize all Senior School grade metadata.
update public.grades
set
  level = 'Senior School',
  sort_order = case name
    when 'Grade 10' then 12
    when 'Grade 11' then 13
    when 'Grade 12' then 14
    else sort_order
  end
where name in (
  'Grade 10',
  'Grade 11',
  'Grade 12'
);

-- ---------------------------------------------------------------------------
-- Canonical Senior School subject catalogue
-- ---------------------------------------------------------------------------

insert into public.subjects (name)
select v.name
from (
  values

    ('Agriculture'),
    ('Computer Studies'),
    ('Business Studies'),
    ('Geography'),
    ('History & Citizenship'),
    ('English'),
    ('Kiswahili'),
    ('Biology'),
    ('Chemistry'),
    ('Core Mathematics'),
    ('Essential Mathematics'),
    ('Physics'),
    ('Christian Religious Education')

) as v(name)
where not exists (
  select 1
  from public.subjects s
  where lower(s.name) = lower(v.name)
);

commit;
