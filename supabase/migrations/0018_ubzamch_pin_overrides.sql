-- TaxiUrtuu phase 4: admin-corrected map pin coordinates ("Байршил засах").
-- One row per radar pin (event venue, transport hub, demand zone or 24/7 driver spot). When a row exists the
-- app shows the pin at overridden_lat / overridden_lng instead of the coordinates in code or in
-- ubzamch_driver_spots. Anyone may read the corrections; only the admin PIN can write them, through
-- SECURITY DEFINER RPCs. updated_by_hash is never readable by clients. Only ubzamch_ objects are touched.

create table public.ubzamch_pin_overrides (
  -- Radar pin id: 'lm:…' (venue landmark), 'hub:…', 'zone:…' or a ubzamch_driver_spots uuid
  target_id text primary key check (char_length(target_id) between 1 and 160),
  category text not null check (category in ('venue', 'hub', 'zone', 'spot')),
  -- Cached display name, for reference only
  name text not null check (char_length(btrim(name)) between 1 and 160),
  overridden_lat double precision not null check (overridden_lat between 47.60 and 48.10),
  overridden_lng double precision not null check (overridden_lng between 106.50 and 107.30),
  updated_by_hash text,
  updated_at timestamptz not null default now()
);

alter table public.ubzamch_pin_overrides enable row level security;
revoke all on public.ubzamch_pin_overrides from anon, authenticated;
-- Column-level grant: updated_by_hash stays private.
grant select (target_id, category, name, overridden_lat, overridden_lng, updated_at)
  on public.ubzamch_pin_overrides to anon, authenticated;
create policy "ubzamch_pin_overrides: public read"
  on public.ubzamch_pin_overrides for select to anon, authenticated
  using (true);

-- Admin: save (insert or replace) the corrected coordinates of one pin.
create function public.ubzamch_save_pin_override(
  p_pin text, p_target_id text, p_category text, p_name text, p_lat float8, p_lng float8, p_device_hash text
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_err text := public.ubzamch_admin_check(p_pin);
  v_row public.ubzamch_pin_overrides;
begin
  if v_err is not null then
    return jsonb_build_object('ok', false, 'error', v_err);
  end if;
  if char_length(btrim(coalesce(p_target_id, ''))) not between 1 and 160 then
    return jsonb_build_object('ok', false, 'error', 'Цэгийн дугаар буруу байна');
  end if;
  if p_category is null or p_category not in ('venue', 'hub', 'zone', 'spot') then
    return jsonb_build_object('ok', false, 'error', 'Ангилал буруу байна');
  end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 160 then
    return jsonb_build_object('ok', false, 'error', 'Нэр 1–160 тэмдэгт байх ёстой');
  end if;
  if p_lat is null or p_lng is null or p_lat not between 47.60 and 48.10 or p_lng not between 106.50 and 107.30 then
    return jsonb_build_object('ok', false, 'error', 'Байршил Улаанбаатарын хүрээнээс гадуур байна');
  end if;

  insert into public.ubzamch_pin_overrides (target_id, category, name, overridden_lat, overridden_lng, updated_by_hash)
  values (
    btrim(p_target_id), p_category, btrim(p_name), p_lat, p_lng,
    case when coalesce(p_device_hash, '') ~ '^[A-Za-z0-9_-]{16,64}$' then p_device_hash else null end
  )
  on conflict (target_id) do update
    set category = excluded.category, name = excluded.name,
        overridden_lat = excluded.overridden_lat, overridden_lng = excluded.overridden_lng,
        updated_by_hash = excluded.updated_by_hash, updated_at = now()
  returning * into v_row;

  return jsonb_build_object('ok', true, 'override', jsonb_build_object(
    'target_id', v_row.target_id, 'category', v_row.category, 'name', v_row.name,
    'overridden_lat', v_row.overridden_lat, 'overridden_lng', v_row.overridden_lng, 'updated_at', v_row.updated_at));
end;
$$;

-- Admin: drop a correction, so the pin returns to its original coordinates.
create function public.ubzamch_delete_pin_override(p_pin text, p_target_id text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_err text := public.ubzamch_admin_check(p_pin);
begin
  if v_err is not null then
    return jsonb_build_object('ok', false, 'error', v_err);
  end if;
  delete from public.ubzamch_pin_overrides where target_id = p_target_id;
  return jsonb_build_object('ok', true, 'removed', found);
end;
$$;

revoke all on function
  public.ubzamch_save_pin_override(text, text, text, text, float8, float8, text),
  public.ubzamch_delete_pin_override(text, text)
from public, anon, authenticated;
grant execute on function
  public.ubzamch_save_pin_override(text, text, text, text, float8, float8, text),
  public.ubzamch_delete_pin_override(text, text)
to anon, authenticated;

-- Data API surface (the project exposes only the ubzamch_api schema).
create view ubzamch_api.ubzamch_pin_overrides with (security_invoker = true) as
  select target_id, category, name, overridden_lat, overridden_lng, updated_at
    from public.ubzamch_pin_overrides;
revoke all on ubzamch_api.ubzamch_pin_overrides from anon, authenticated;
grant select on ubzamch_api.ubzamch_pin_overrides to anon, authenticated;

create function ubzamch_api.ubzamch_save_pin_override(p_pin text, p_target_id text, p_category text, p_name text, p_lat float8, p_lng float8, p_device_hash text)
returns jsonb language sql set search_path = ''
as $$ select public.ubzamch_save_pin_override(p_pin, p_target_id, p_category, p_name, p_lat, p_lng, p_device_hash); $$;

create function ubzamch_api.ubzamch_delete_pin_override(p_pin text, p_target_id text)
returns jsonb language sql set search_path = ''
as $$ select public.ubzamch_delete_pin_override(p_pin, p_target_id); $$;

revoke all on function
  ubzamch_api.ubzamch_save_pin_override(text, text, text, text, float8, float8, text),
  ubzamch_api.ubzamch_delete_pin_override(text, text)
from public, anon, authenticated;
grant execute on function
  ubzamch_api.ubzamch_save_pin_override(text, text, text, text, float8, float8, text),
  ubzamch_api.ubzamch_delete_pin_override(text, text)
to anon, authenticated;

notify pgrst, 'reload schema';
