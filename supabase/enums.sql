-- Valè enum ki ajoute apre premye enstalasyon an. Postgres pa kite yon nouvo valè sèvi nan menm tranzaksyon
-- kote li ajoute a: setup.sql kouri fichye sa a ANVAN "begin" epi li fè "commit" touswit apre.
-- Sou yon baz vid, tip la poko egziste: 0001 kreye l deja ak tout valè yo.
do $enums$ begin
  -- sèlman si se tip BN Santé a (li gen 'pharmacist'): nou pa manyen tip yon lòt app
  if to_regtype('public.member_role') is not null
     and exists (select 1 from pg_enum where enumtypid = to_regtype('public.member_role') and enumlabel = 'pharmacist') then
    alter type public.member_role add value if not exists 'doctor';
    alter type public.member_role add value if not exists 'nurse';
    alter type public.member_role add value if not exists 'receptionist';
    alter type public.member_role add value if not exists 'lab_tech';
  end if;
end $enums$;
