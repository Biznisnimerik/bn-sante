-- Moun ki ka siyen: non yo ak wòl pwopriyetè a ba yo a. Wòl la parèt sou papye a, konsa yon enfimyè pa ka pase pou yon doktè.
create or replace function public.print_signers(p_establishment uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_user();
  if not private.has_permission(p_establishment, 'patient.view') then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  return (select coalesce(jsonb_object_agg(u.email, jsonb_build_object('name', n.full_name, 'role', m.role)), '{}'::jsonb)
    from public.memberships m join auth.users u on u.id = m.user_id
    left join public.print_names n on n.establishment_id = m.establishment_id and n.user_id = m.user_id
    where m.establishment_id = p_establishment and (n.user_id is not null or m.role in ('doctor', 'nurse', 'lab_tech')));
end $$;
revoke all on function public.print_signers(uuid) from public, anon, authenticated;
grant execute on function public.print_signers(uuid) to authenticated;
