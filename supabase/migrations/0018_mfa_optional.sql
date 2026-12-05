-- Verifikasyon an 2 etap vin OPSYONÈL pou itilizatè yo (desizyon itilizatè a, 2026-12-05).
--   * Chak moun (pwopriyetè yo tou) aktive oswa dezaktive l li menm nan Paramèt app la; login lan pa fòse l ankò.
--   * Admin BN (panèl platfòm lan) rete obligatwa: kont sa a ka wè tout etablisman yo.
--   * Si yon kont aktive 2 etap, sèvè a toujou mande kòd la (sesyon aal2) anvan l montre done yo (session_ok pa chanje).
create or replace function private.mfa_required(u uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.platform_admins a where a.user_id = u);
$$;
revoke all on function private.mfa_required(uuid) from public, anon;
