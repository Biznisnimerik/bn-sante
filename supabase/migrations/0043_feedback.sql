-- Konsèy, kritik ak pwoblèm: tout manm ekip la ka ekri BN (Mesaj BN rete pou pwopriyetè/manadjè).
-- Yo rive nan menm fil la, ak yon kòd devan ("BN:feedback_advice"), kidonk admin nan ka reponn.
create or replace function public.feedback_send(p_establishment uuid, p_kind text, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
declare sent int; mine int;
begin
  perform private.require_user();
  if not (p_establishment = any (private.my_establishments())) then raise exception 'BN:forbidden' using errcode = '42501'; end if;
  if p_kind is null or p_kind not in ('advice','critique','problem') or char_length(btrim(coalesce(p_body, ''))) not between 3 and 900 then
    raise exception 'BN:invalid_message' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('feedback:' || p_establishment::text, 0));
  -- Limit support_send se 20 pa è: nou kite 5 plas pou pwopriyetè a
  select count(*), count(*) filter (where author_id = auth.uid()) into sent, mine from public.support_messages
    where establishment_id = p_establishment and not from_bn and created_at > now() - interval '1 hour';
  if mine >= 5 or sent >= 15 then raise exception 'BN:rate' using errcode = '22023'; end if;
  insert into public.support_messages (establishment_id, from_bn, body, author_id)
  values (p_establishment, false, 'BN:feedback_' || p_kind || E'\n' || btrim(p_body), auth.uid());
end $$;
revoke all on function public.feedback_send(uuid, text, text) from public, anon;
grant execute on function public.feedback_send(uuid, text, text) to authenticated;
