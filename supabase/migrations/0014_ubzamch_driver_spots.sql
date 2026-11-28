-- UBZamch phase 3: 24/7 driver utilities (tire repair, 24h fuel / LPG, late food & coffee, restrooms).
-- A separate layer from the demand radar: the app shows these rows only under the "24ц / 00" filter.
-- Drivers add spots and vote open / closed through SECURITY DEFINER RPCs; admins verify, edit and soft-hide.
-- Nothing is ever deleted (is_active = false hides a spot). created_by_hash and the votes table are never
-- readable by clients. Only ubzamch_ objects are touched.

create table public.ubzamch_driver_spots (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in ('tire', 'fuel_gas', 'food_coffee', 'restroom')),
  name text not null check (char_length(btrim(name)) between 2 and 80),
  note text check (note is null or char_length(note) <= 140),
  lat double precision not null check (lat between 47.60 and 48.10),
  lng double precision not null check (lng between 106.50 and 107.30),
  is_24h boolean not null default true,
  -- true = admin verified; false = driver-submitted or provisional
  is_verified boolean not null default false,
  is_active boolean not null default true,
  open_confirmations integer not null default 0 check (open_confirmations >= 0),
  closed_reports integer not null default 0 check (closed_reports >= 0),
  -- last time a driver confirmed the spot OPEN
  last_confirmed_at timestamptz,
  created_by_hash text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index ubzamch_driver_spots_category_idx on public.ubzamch_driver_spots (category) where is_active;
create index ubzamch_driver_spots_creator_idx on public.ubzamch_driver_spots (created_by_hash, created_at) where created_by_hash is not null;

alter table public.ubzamch_driver_spots enable row level security;
revoke all on public.ubzamch_driver_spots from anon, authenticated;
-- Column-level grant: created_by_hash stays private.
grant select (id, category, name, note, lat, lng, is_24h, is_verified, is_active, open_confirmations, closed_reports,
              last_confirmed_at, created_at, updated_at)
  on public.ubzamch_driver_spots to anon, authenticated;
create policy "ubzamch_driver_spots: public read active"
  on public.ubzamch_driver_spots for select to anon, authenticated
  using (is_active);

-- One row per (spot, device): the latest open / closed vote. Reached only through ubzamch_verify_driver_spot.
create table public.ubzamch_spot_votes (
  spot_id uuid not null references public.ubzamch_driver_spots (id),
  device_hash text not null check (device_hash ~ '^[A-Za-z0-9_-]{16,64}$'),
  status text not null check (status in ('open', 'closed')),
  voted_at timestamptz not null default now(),
  primary key (spot_id, device_hash)
);
alter table public.ubzamch_spot_votes enable row level security;
revoke all on public.ubzamch_spot_votes from anon, authenticated;

create function public.ubzamch_driver_spot_json(s public.ubzamch_driver_spots)
returns jsonb language sql immutable set search_path = ''
as $$
  select jsonb_build_object(
    'id', s.id, 'category', s.category, 'name', s.name, 'note', s.note, 'lat', s.lat, 'lng', s.lng,
    'is_24h', s.is_24h, 'is_verified', s.is_verified, 'is_active', s.is_active,
    'open_confirmations', s.open_confirmations, 'closed_reports', s.closed_reports,
    'last_confirmed_at', s.last_confirmed_at, 'created_at', s.created_at, 'updated_at', s.updated_at,
    -- "Хаалттай байж магадгүй": at least 3 closed reports and more closed than open
    'maybe_closed', s.closed_reports >= 3 and s.closed_reports > s.open_confirmations
  );
$$;

-- Shared field checks. Returns an error message, or null when everything is fine.
create function public.ubzamch_driver_spot_check(p_category text, p_name text, p_note text, p_lat float8, p_lng float8)
returns text language sql immutable set search_path = ''
as $$
  select case
    when p_category is null or p_category not in ('tire', 'fuel_gas', 'food_coffee', 'restroom') then 'Төрлийг сонгоно уу'
    when char_length(btrim(coalesce(p_name, ''))) not between 2 and 80 then 'Нэр 2–80 тэмдэгт байх ёстой'
    when char_length(btrim(coalesce(p_note, ''))) > 140 then 'Тайлбар 140 тэмдэгтээс хэтрэхгүй'
    when p_lat is null or p_lng is null or p_lat not between 47.60 and 48.10 or p_lng not between 106.50 and 107.30
      then 'Байршил Улаанбаатарын хүрээнээс гадуур байна'
    else null
  end;
$$;

-- a) A driver adds a utility spot. At most 3 per device per 24 h; always unverified until an admin checks it.
create function public.ubzamch_add_driver_spot(p_category text, p_name text, p_note text, p_lat float8, p_lng float8, p_is_24h boolean, p_device_hash text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_err text := public.ubzamch_driver_spot_check(p_category, p_name, p_note, p_lat, p_lng);
  v_row public.ubzamch_driver_spots;
begin
  if coalesce(p_device_hash, '') !~ '^[A-Za-z0-9_-]{16,64}$' then
    return jsonb_build_object('ok', false, 'error', 'Төхөөрөмжийн дугаар буруу байна');
  end if;
  if v_err is not null then
    return jsonb_build_object('ok', false, 'error', v_err);
  end if;
  if (select count(*) from public.ubzamch_driver_spots
       where created_by_hash = p_device_hash and created_at > now() - interval '24 hours') >= 3 then
    return jsonb_build_object('ok', false, 'throttled', true,
      'error', '24 цагт 3 хүртэл цэг нэмэх боломжтой. Маргааш дахин оролдоно уу.');
  end if;
  insert into public.ubzamch_driver_spots (category, name, note, lat, lng, is_24h, created_by_hash)
  values (p_category, btrim(p_name), nullif(btrim(coalesce(p_note, '')), ''), p_lat, p_lng, coalesce(p_is_24h, true), p_device_hash)
  returning * into v_row;
  return jsonb_build_object('ok', true, 'spot', public.ubzamch_driver_spot_json(v_row));
end;
$$;

-- b) "Нээлттэй байна" / "Хаасан байна". One vote per (spot, device) per 12 h.
create function public.ubzamch_verify_driver_spot(p_spot_id uuid, p_status text, p_device_hash text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_row public.ubzamch_driver_spots;
begin
  if coalesce(p_device_hash, '') !~ '^[A-Za-z0-9_-]{16,64}$' then
    return jsonb_build_object('ok', false, 'error', 'Төхөөрөмжийн дугаар буруу байна');
  end if;
  if p_status is null or p_status not in ('open', 'closed') then
    return jsonb_build_object('ok', false, 'error', 'Төлөв буруу байна');
  end if;
  select * into v_row from public.ubzamch_driver_spots where id = p_spot_id and is_active for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Цэг олдсонгүй');
  end if;
  if exists (select 1 from public.ubzamch_spot_votes
              where spot_id = p_spot_id and device_hash = p_device_hash and voted_at > now() - interval '12 hours') then
    return jsonb_build_object('ok', true, 'already', true, 'spot', public.ubzamch_driver_spot_json(v_row));
  end if;

  insert into public.ubzamch_spot_votes (spot_id, device_hash, status)
  values (p_spot_id, p_device_hash, p_status)
  on conflict (spot_id, device_hash) do update set status = excluded.status, voted_at = now();

  update public.ubzamch_driver_spots
     set open_confirmations = open_confirmations + (p_status = 'open')::int,
         closed_reports = closed_reports + (p_status = 'closed')::int,
         last_confirmed_at = case when p_status = 'open' then now() else last_confirmed_at end,
         updated_at = now()
   where id = p_spot_id
  returning * into v_row;
  return jsonb_build_object('ok', true, 'already', false, 'spot', public.ubzamch_driver_spot_json(v_row));
end;
$$;

-- c) Admin: every spot, hidden ones included.
create function public.ubzamch_admin_list_driver_spots(p_admin_pin text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_err text := public.ubzamch_admin_check(p_admin_pin);
begin
  if v_err is not null then
    return jsonb_build_object('ok', false, 'error', v_err);
  end if;
  return jsonb_build_object('ok', true, 'spots', coalesce((
    select jsonb_agg(public.ubzamch_driver_spot_json(s) order by s.category, s.name)
      from public.ubzamch_driver_spots s), '[]'::jsonb));
end;
$$;

-- Admin: create (p_id null) or edit one spot.
create function public.ubzamch_admin_upsert_driver_spot(
  p_admin_pin text, p_id uuid, p_category text, p_name text, p_note text, p_lat float8, p_lng float8,
  p_is_24h boolean, p_is_verified boolean
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_err text := public.ubzamch_admin_check(p_admin_pin);
  v_row public.ubzamch_driver_spots;
begin
  if v_err is not null then
    return jsonb_build_object('ok', false, 'error', v_err);
  end if;
  v_err := public.ubzamch_driver_spot_check(p_category, p_name, p_note, p_lat, p_lng);
  if v_err is not null then
    return jsonb_build_object('ok', false, 'error', v_err);
  end if;
  if p_id is null then
    insert into public.ubzamch_driver_spots (category, name, note, lat, lng, is_24h, is_verified)
    values (p_category, btrim(p_name), nullif(btrim(coalesce(p_note, '')), ''), p_lat, p_lng, coalesce(p_is_24h, true), coalesce(p_is_verified, true))
    returning * into v_row;
  else
    update public.ubzamch_driver_spots
       set category = p_category, name = btrim(p_name), note = nullif(btrim(coalesce(p_note, '')), ''),
           lat = p_lat, lng = p_lng, is_24h = coalesce(p_is_24h, true), is_verified = coalesce(p_is_verified, false),
           updated_at = now()
     where id = p_id
    returning * into v_row;
    if not found then
      return jsonb_build_object('ok', false, 'error', 'Цэг олдсонгүй');
    end if;
  end if;
  return jsonb_build_object('ok', true, 'spot', public.ubzamch_driver_spot_json(v_row));
end;
$$;

-- Admin: 1-tap verify and soft-hide. A null flag is left unchanged.
create function public.ubzamch_admin_set_driver_spot(p_admin_pin text, p_id uuid, p_is_verified boolean, p_is_active boolean)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_err text := public.ubzamch_admin_check(p_admin_pin);
begin
  if v_err is not null then
    return jsonb_build_object('ok', false, 'error', v_err);
  end if;
  update public.ubzamch_driver_spots
     set is_verified = coalesce(p_is_verified, is_verified), is_active = coalesce(p_is_active, is_active), updated_at = now()
   where id = p_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Цэг олдсонгүй');
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function
  public.ubzamch_driver_spot_json(public.ubzamch_driver_spots),
  public.ubzamch_driver_spot_check(text, text, text, float8, float8),
  public.ubzamch_add_driver_spot(text, text, text, float8, float8, boolean, text),
  public.ubzamch_verify_driver_spot(uuid, text, text),
  public.ubzamch_admin_list_driver_spots(text),
  public.ubzamch_admin_upsert_driver_spot(text, uuid, text, text, text, float8, float8, boolean, boolean),
  public.ubzamch_admin_set_driver_spot(text, uuid, boolean, boolean)
from public, anon, authenticated;
grant execute on function
  public.ubzamch_add_driver_spot(text, text, text, float8, float8, boolean, text),
  public.ubzamch_verify_driver_spot(uuid, text, text),
  public.ubzamch_admin_list_driver_spots(text),
  public.ubzamch_admin_upsert_driver_spot(text, uuid, text, text, text, float8, float8, boolean, boolean),
  public.ubzamch_admin_set_driver_spot(text, uuid, boolean, boolean)
to anon, authenticated;

-- Data API surface (the project exposes only the ubzamch_api schema).
create view ubzamch_api.ubzamch_driver_spots with (security_invoker = true) as
  select id, category, name, note, lat, lng, is_24h, is_verified, is_active, open_confirmations, closed_reports,
         last_confirmed_at, created_at, updated_at
    from public.ubzamch_driver_spots;
revoke all on ubzamch_api.ubzamch_driver_spots from anon, authenticated;
grant select on ubzamch_api.ubzamch_driver_spots to anon, authenticated;

create function ubzamch_api.ubzamch_add_driver_spot(p_category text, p_name text, p_note text, p_lat float8, p_lng float8, p_is_24h boolean, p_device_hash text)
returns jsonb language sql set search_path = ''
as $$ select public.ubzamch_add_driver_spot(p_category, p_name, p_note, p_lat, p_lng, p_is_24h, p_device_hash); $$;

create function ubzamch_api.ubzamch_verify_driver_spot(p_spot_id uuid, p_status text, p_device_hash text)
returns jsonb language sql set search_path = ''
as $$ select public.ubzamch_verify_driver_spot(p_spot_id, p_status, p_device_hash); $$;

create function ubzamch_api.ubzamch_admin_list_driver_spots(p_admin_pin text)
returns jsonb language sql set search_path = ''
as $$ select public.ubzamch_admin_list_driver_spots(p_admin_pin); $$;

create function ubzamch_api.ubzamch_admin_upsert_driver_spot(p_admin_pin text, p_id uuid, p_category text, p_name text, p_note text, p_lat float8, p_lng float8, p_is_24h boolean, p_is_verified boolean)
returns jsonb language sql set search_path = ''
as $$ select public.ubzamch_admin_upsert_driver_spot(p_admin_pin, p_id, p_category, p_name, p_note, p_lat, p_lng, p_is_24h, p_is_verified); $$;

create function ubzamch_api.ubzamch_admin_set_driver_spot(p_admin_pin text, p_id uuid, p_is_verified boolean, p_is_active boolean)
returns jsonb language sql set search_path = ''
as $$ select public.ubzamch_admin_set_driver_spot(p_admin_pin, p_id, p_is_verified, p_is_active); $$;

revoke all on function
  ubzamch_api.ubzamch_add_driver_spot(text, text, text, float8, float8, boolean, text),
  ubzamch_api.ubzamch_verify_driver_spot(uuid, text, text),
  ubzamch_api.ubzamch_admin_list_driver_spots(text),
  ubzamch_api.ubzamch_admin_upsert_driver_spot(text, uuid, text, text, text, float8, float8, boolean, boolean),
  ubzamch_api.ubzamch_admin_set_driver_spot(text, uuid, boolean, boolean)
from public, anon, authenticated;
grant execute on function
  ubzamch_api.ubzamch_add_driver_spot(text, text, text, float8, float8, boolean, text),
  ubzamch_api.ubzamch_verify_driver_spot(uuid, text, text),
  ubzamch_api.ubzamch_admin_list_driver_spots(text),
  ubzamch_api.ubzamch_admin_upsert_driver_spot(text, uuid, text, text, text, float8, float8, boolean, boolean),
  ubzamch_api.ubzamch_admin_set_driver_spot(text, uuid, boolean, boolean)
to anon, authenticated;

-- Eight PROVISIONAL starter spots along the main night-taxi corridors, two per category. The coordinates are
-- corridor placeholders, not confirmed businesses: is_verified = false until an admin or drivers check them.
-- Idempotent: skipped once the table has any row.
insert into public.ubzamch_driver_spots (category, name, note, lat, lng, is_24h, is_verified)
select v.* from (values
  ('food_coffee', '24ц Хоол, кофе — Хотын төв', 'Халуун хоол, кофе. Урьдчилсан байршил — баталгаажуулна уу', 47.9172, 106.9120, true, false),
  ('fuel_gas', '24ц АЗС / Газ — 3,4-р хороолол', '24 цаг, газтай. Урьдчилсан байршил — баталгаажуулна уу', 47.9225, 106.8790, true, false),
  ('tire', '24ц Дугуй засвар — Саппоро / Драгон', 'Дугуй нөхөх, солих. Урьдчилсан байршил — баталгаажуулна уу', 47.9152, 106.8520, true, false),
  ('food_coffee', '24ц Цайны газар — 13-р хороолол', 'Шөнийн хоол, халуун цай. Урьдчилсан байршил — баталгаажуулна уу', 47.9172, 106.9392, true, false),
  ('restroom', '00, амрах цэг — Зайсан', 'Цэвэр 00. Урьдчилсан байршил — баталгаажуулна уу', 47.8902, 106.9152, true, false),
  ('fuel_gas', '24ц АЗС / Газ — 120 мянгат', '24 цаг, газтай. Урьдчилсан байршил — баталгаажуулна уу', 47.9022, 106.9122, true, false),
  ('tire', '24ц Дугуй засвар — Нарны зам', 'Дугуй нөхөх, солих. Урьдчилсан байршил — баталгаажуулна уу', 47.9098, 106.9300, true, false),
  ('restroom', '00 — Офицеруудын ордон', 'Цэвэр 00. Урьдчилсан байршил — баталгаажуулна уу', 47.9172, 106.9722, true, false)
) as v(category, name, note, lat, lng, is_24h, is_verified)
where not exists (select 1 from public.ubzamch_driver_spots);

notify pgrst, 'reload schema';
