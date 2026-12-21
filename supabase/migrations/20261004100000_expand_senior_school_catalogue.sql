-- Expand existing Client1 installations from the initial 13 regular learning
-- areas to the complete, canonical 39-area Senior School catalogue. This is
-- catalogue-only: it creates no curriculum hierarchy or books.

begin;

insert into public.subjects (name)
select v.name
from (values
  ('Agriculture'), ('Computer Studies'), ('Home Science'), ('ICT'),
  ('Fine Arts'), ('Music & Dance'), ('Physical Education'), ('Sports & Recreation'), ('Theatre & Film'),
  ('Arabic'), ('French'), ('German'), ('Mandarin Chinese'),
  ('Business Studies'), ('Community Service Learning'), ('Geography'), ('History & Citizenship'),
  ('English'), ('Fasihi ya Kiswahili'), ('Indigenous Languages'), ('Kiswahili'), ('Literature in English'),
  ('Biology'), ('Chemistry'), ('Core Mathematics'), ('Essential Mathematics'), ('General Science'), ('Physics'),
  ('Christian Religious Education'), ('Hindu Religious Education'), ('Islamic Religious Education'),
  ('Aviation'), ('Building Construction'), ('Electricity'), ('Marine & Fisheries Technology'), ('Media Technology'),
  ('Metalwork'), ('Power Mechanics'), ('Woodwork')
) as v(name)
where not exists (select 1 from public.subjects s where lower(s.name) = lower(v.name));

commit;
