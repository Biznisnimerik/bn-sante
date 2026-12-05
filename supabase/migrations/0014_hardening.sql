-- Revizyon sekirite (Faz 10): 2 fonksyon kalkil pri te rete ouvè pou "public" pa defo.
-- Yo nan chema private (anon pa ka rive la), men nou fèmen yo kanmenm.
revoke all on function private.plan_amount(bigint, text) from public, anon;
revoke all on function private.cycle_interval(text) from public, anon;
