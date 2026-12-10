-- BN Santé S8b: chak liy katalòg vaksen gen yon sous (egz: "Kat vaksinasyon MSPP 2025") ak dat dènye verifikasyon.
-- Rezon: kalandriye a soti nan dokiman ofisyèl MSPP; ekip la dwe ka wè ki dokiman ak ki lè yo te verifye l.
alter table public.vaccines add column if not exists source text check (length(source) <= 200);
alter table public.vaccines add column if not exists verified_on date;

create or replace function private.vaccine_json(x public.vaccines) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', x.id, 'series', x.series, 'dose_no', x.dose_no, 'target', x.target, 'age_days', x.age_days,
    'min_age_days', x.min_age_days, 'min_interval_days', x.min_interval_days, 'max_age_days', x.max_age_days, 'is_active', x.is_active,
    'source', x.source, 'verified_on', x.verified_on);
$$;

create or replace function public.save_vaccine(p_establishment uuid, p_vaccine jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare x public.vaccines; vid uuid := nullif(p_vaccine ->> 'id', '')::uuid;
  d int[] := array[nullif(p_vaccine ->> 'age_days', '')::int, nullif(p_vaccine ->> 'min_age_days', '')::int,
    nullif(p_vaccine ->> 'min_interval_days', '')::int, nullif(p_vaccine ->> 'max_age_days', '')::int];
  src text := nullif(btrim(coalesce(p_vaccine ->> 'source', '')), ''); ver date := nullif(p_vaccine ->> 'verified_on', '')::date;
begin
  perform private.require_write(p_establishment, 'vaccine.manage');
  perform private.require_care(p_establishment);
  if ver > private.haiti_today() then raise exception 'BN:vaccine_invalid' using errcode = '22023'; end if;
  if vid is null then
    insert into public.vaccines (establishment_id, series, dose_no, target, age_days, min_age_days, min_interval_days, max_age_days, source, verified_on)
    values (p_establishment, btrim(p_vaccine ->> 'series'), (p_vaccine ->> 'dose_no')::smallint, coalesce(nullif(p_vaccine ->> 'target', ''), 'child'), d[1], d[2], d[3], d[4], src, ver)
    returning * into x;
  else
    -- Seri ak nimewo doz la pa chanje (doz ki deja bay yo konte sou yo); sèlman laj yo, sous la ak aktif/inaktif.
    update public.vaccines set target = coalesce(nullif(p_vaccine ->> 'target', ''), target), age_days = d[1], min_age_days = d[2],
      min_interval_days = d[3], max_age_days = d[4], source = src, verified_on = ver,
      is_active = coalesce((p_vaccine ->> 'is_active')::boolean, is_active), updated_at = now()
    where establishment_id = p_establishment and id = vid returning * into x;
    if not found then raise exception 'BN:not_found' using errcode = 'P0002'; end if;
  end if;
  perform private.audit(p_establishment, 'vaccine.saved', 'vaccine', x.id::text, jsonb_build_object('series', x.series, 'dose_no', x.dose_no, 'source', x.source));
  return private.vaccine_json(x);
exception
  when unique_violation then raise exception 'BN:duplicate_name' using errcode = '23505';
  when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range or invalid_datetime_format or datetime_field_overflow
    then raise exception 'BN:vaccine_invalid' using errcode = '22023';
end $$;

revoke all on function private.vaccine_json(public.vaccines) from public, anon;
revoke all on function public.save_vaccine(uuid, jsonb) from public, anon;
grant execute on function public.save_vaccine(uuid, jsonb) to authenticated;
