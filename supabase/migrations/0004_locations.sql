-- Lokalizasyon: gwo komin yo + yon "Lòt zòn" pou chak depatman.
-- Sous (30 novanm 2026):
--   https://simple.wikipedia.org/wiki/List_of_cities_in_Haiti (60 pi gwo yo; paj la pa site resansman li)
--   Chèf-lye depatman yo: UK PCGN, Haiti toponymic factfile (Fort-Liberté ajoute)
-- Òtograf "Cavaillon" ak tirè yo korije.

-- Netwayaj ansyen lis la yon SÈL fwa: anvan kolòn is_other la genyen okenn "Lòt zòn".
alter table public.cities add column if not exists is_other boolean not null default false;
create unique index if not exists one_other_zone_per_department on public.cities (department) where is_other;
alter table public.establishments add column if not exists locality text check (length(btrim(locality)) between 2 and 80);

do $$ begin
  if not exists (select 1 from public.cities where is_other) then
    delete from public.cities c where not exists (select 1 from public.establishments p where p.city_id = c.id);
  end if;
end $$;

insert into public.cities (department, name, is_other) values
('Artibonite','Gonaïves',false),
('Artibonite','Saint-Marc',false),
('Artibonite','Dessalines',false),
('Artibonite','Petite-Rivière-de-l''Artibonite',false),
('Artibonite','Gros-Morne',false),
('Artibonite','Saint-Michel-de-l''Atalaye',false),
('Artibonite','Verrettes',false),
('Artibonite','Ennery',false),
('Centre','Hinche',false),
('Centre','Mirebalais',false),
('Centre','Belladère',false),
('Centre','Thomassique',false),
('Centre','Thomonde',false),
('Centre','Maïssade',false),
('Centre','Cerca-la-Source',false),
('Centre','Boucan-Carré',false),
('Grand''Anse','Jérémie',false),
('Nippes','Miragoâne',false),
('Nord','Cap-Haïtien',false),
('Nord','Limbé',false),
('Nord','Plaisance',false),
('Nord','Borgne',false),
('Nord','Acul-du-Nord',false),
('Nord','Limonade',false),
('Nord','Pilate',false),
('Nord','Port-Margot',false),
('Nord-Est','Fort-Liberté',false),
('Nord-Est','Ouanaminthe',false),
('Nord-Est','Trou-du-Nord',false),
('Nord-Ouest','Port-de-Paix',false),
('Nord-Ouest','Jean-Rabel',false),
('Nord-Ouest','Saint-Louis-du-Nord',false),
('Nord-Ouest','Bassin-Bleu',false),
('Ouest','Port-au-Prince',false),
('Ouest','Carrefour',false),
('Ouest','Delmas',false),
('Ouest','Pétion-Ville',false),
('Ouest','Cité Soleil',false),
('Ouest','Croix-des-Bouquets',false),
('Ouest','Léogâne',false),
('Ouest','Petit-Goâve',false),
('Ouest','Grand-Goâve',false),
('Ouest','Arcahaie',false),
('Ouest','Tabarre',false),
('Ouest','Cabaret',false),
('Ouest','Anse-à-Galets',false),
('Ouest','Ganthier',false),
('Ouest','Cornillon',false),
('Ouest','Kenscoff',false),
('Ouest','Thomazeau',false),
('Ouest','Fonds-Verrettes',false),
('Sud','Les Cayes',false),
('Sud','Aquin',false),
('Sud','Torbeck',false),
('Sud','Saint-Louis-du-Sud',false),
('Sud','Cavaillon',false),
('Sud-Est','Jacmel',false),
('Sud-Est','Bainet',false),
('Sud-Est','Belle-Anse',false),
('Sud-Est','Marigot',false),
('Sud-Est','Côtes-de-Fer',false),
('Artibonite','Lòt zòn',true),
('Centre','Lòt zòn',true),
('Grand''Anse','Lòt zòn',true),
('Nippes','Lòt zòn',true),
('Nord','Lòt zòn',true),
('Nord-Est','Lòt zòn',true),
('Nord-Ouest','Lòt zòn',true),
('Ouest','Lòt zòn',true),
('Sud','Lòt zòn',true),
('Sud-Est','Lòt zòn',true)
on conflict (department, name) do nothing;

-- Nan "Lòt zòn", non lokalite a obligatwa; yon komin ki nan lis la pa bezwen l.
create or replace function private.check_locality() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select c.is_other from public.cities c where c.id = new.city_id) then
    if new.locality is null then raise exception 'Ekri non zòn nan' using errcode = '22023'; end if;
    new.locality := btrim(new.locality);
  else
    new.locality := null;
  end if;
  return new;
end $$;
revoke all on function private.check_locality() from public;
create or replace trigger establishments_b_locality before insert or update of city_id, locality on public.establishments
  for each row execute function private.check_locality();

-- Chanje komin oswa lokalite retire verifikasyon an.
create or replace function private.reverify_on_city_change() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.city_id is distinct from old.city_id or btrim(new.locality) is distinct from old.locality then
    new.verification := 'pending'; new.network_opt_in := false;
  end if;
  return new;
end $$;
grant update (locality) on public.establishments to authenticated;

drop function if exists public.create_establishment(text, bigint);
create or replace function public.create_establishment(p_name text, p_city_id bigint, p_locality text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.require_user(); pid uuid; n int;
begin
  perform pg_advisory_xact_lock(hashtextextended(u::text, 0));
  select count(*) into n from public.establishments where created_by = u;
  if n >= 5 then raise exception 'Limit kantite famasi rive' using errcode = 'P0001'; end if;
  insert into public.establishments (name, city_id, locality, created_by, trial_ends_at)
  values (btrim(p_name), p_city_id, nullif(btrim(p_locality), ''), u, case when n = 0 then now() + interval '30 days' else now() end)
  returning id into pid;
  insert into public.memberships (establishment_id, user_id, role) values (pid, u, 'owner');
  insert into public.branches (establishment_id, name) values (pid, 'Prensipal');
  perform private.audit(pid, 'establishment.created', 'establishment', pid::text);
  return pid;
end $$;
revoke all on function public.create_establishment(text, bigint, text) from public, anon;
grant execute on function public.create_establishment(text, bigint, text) to authenticated;
