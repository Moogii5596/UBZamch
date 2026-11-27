-- UBZamch: 5К/7К/10К хүргэлт, баг, чат, жолоочийн баталгаажуулалт.
-- Everything here is prefixed ubzamch_. No auth.* or non-ubzamch objects are touched.
-- Identity is phone + 4-digit PIN with an opaque session token; every write goes
-- through a SECURITY DEFINER RPC that checks the token, so the tables themselves
-- are closed to anon / authenticated (except read-only public pickups and chat).

create extension if not exists pgcrypto with schema extensions;

-- ====================================================================
-- Tables
-- ====================================================================

create table public.ubzamch_profiles (
  id uuid primary key default gen_random_uuid(),
  phone text not null unique check (phone ~ '^[0-9]{8}$'),
  pin_hash text not null,
  session_token uuid not null unique default gen_random_uuid(),
  full_name text not null check (char_length(full_name) between 2 and 40),
  car_model text check (car_model is null or char_length(car_model) <= 40),
  car_color text check (car_color is null or char_length(car_color) <= 30),
  plate_number text check (plate_number is null or char_length(plate_number) <= 12),
  driver_status text not null default 'none'
    check (driver_status in ('none', 'pending', 'approved', 'rejected')),
  verified_at timestamptz,
  failed_attempts int not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now()
);

create table public.ubzamch_teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 30),
  join_code text not null unique check (join_code ~ '^[A-Z0-9]{6}$'),
  created_by uuid references public.ubzamch_profiles (id),
  created_at timestamptz not null default now()
);

create table public.ubzamch_team_members (
  team_id uuid not null references public.ubzamch_teams (id) on delete cascade,
  profile_id uuid not null references public.ubzamch_profiles (id) on delete cascade,
  role text not null default 'member',
  joined_at timestamptz not null default now(),
  primary key (team_id, profile_id)
);
create index ubzamch_team_members_profile_idx on public.ubzamch_team_members (profile_id);

create table public.ubzamch_pickups (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.ubzamch_profiles (id),
  driver_id uuid references public.ubzamch_profiles (id),
  tier text not null check (tier in ('5k', '7k', '10k')),
  price_mnt int not null,
  scope text not null check (scope in ('team', 'public')),
  team_id uuid references public.ubzamch_teams (id) on delete set null,
  pickup_label text not null check (char_length(pickup_label) between 2 and 80),
  pickup_lat double precision not null check (pickup_lat between 47.4 and 48.3),
  pickup_lng double precision not null check (pickup_lng between 106.2 and 107.7),
  dropoff_label text not null check (char_length(dropoff_label) between 2 and 80),
  note text check (note is null or char_length(note) <= 200),
  status text not null default 'open'
    check (status in ('open', 'accepted', 'arrived', 'completed', 'cancelled')),
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  expires_at timestamptz not null default now() + interval '20 minutes',
  constraint ubzamch_pickups_tier_price check (
    (tier = '5k' and price_mnt = 5000) or
    (tier = '7k' and price_mnt = 7000) or
    (tier = '10k' and price_mnt = 10000)
  )
);
create index ubzamch_pickups_open_idx on public.ubzamch_pickups (status, expires_at);
create index ubzamch_pickups_driver_idx on public.ubzamch_pickups (driver_id)
  where status in ('accepted', 'arrived');
create index ubzamch_pickups_requester_idx on public.ubzamch_pickups (requester_id);
create index ubzamch_pickups_team_idx on public.ubzamch_pickups (team_id);

create table public.ubzamch_messages (
  id uuid primary key default gen_random_uuid(),
  scope text not null check (scope in ('public', 'team')),
  team_id uuid references public.ubzamch_teams (id) on delete cascade,
  sender_id uuid not null references public.ubzamch_profiles (id),
  sender_name text not null,
  body text not null check (char_length(body) between 1 and 500),
  pickup_id uuid references public.ubzamch_pickups (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '48 hours',
  constraint ubzamch_messages_team_scope check (scope = 'public' or team_id is not null)
);
create index ubzamch_messages_feed_idx on public.ubzamch_messages (scope, team_id, created_at desc);
create index ubzamch_messages_sender_idx on public.ubzamch_messages (sender_id, created_at desc);

create table public.ubzamch_admin_secrets (
  id int primary key default 1 check (id = 1),
  pin_hash text not null,
  failed_attempts int not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

-- ====================================================================
-- RLS and grants
-- ====================================================================

alter table public.ubzamch_profiles enable row level security;
alter table public.ubzamch_teams enable row level security;
alter table public.ubzamch_team_members enable row level security;
alter table public.ubzamch_pickups enable row level security;
alter table public.ubzamch_messages enable row level security;
alter table public.ubzamch_admin_secrets enable row level security;

revoke all on public.ubzamch_profiles from anon, authenticated;
revoke all on public.ubzamch_teams from anon, authenticated;
revoke all on public.ubzamch_team_members from anon, authenticated;
revoke all on public.ubzamch_pickups from anon, authenticated;
revoke all on public.ubzamch_messages from anon, authenticated;
revoke all on public.ubzamch_admin_secrets from anon, authenticated;

-- Only public-scope rows are directly readable (this is what Realtime delivers).
-- Team pickups and team chat are returned only by token-checked RPCs.
grant select on public.ubzamch_pickups to anon, authenticated;
grant select on public.ubzamch_messages to anon, authenticated;

create policy "ubzamch_pickups: read recent public"
  on public.ubzamch_pickups for select
  to anon, authenticated
  using (scope = 'public' and created_at > now() - interval '1 day');

create policy "ubzamch_messages: read public chat"
  on public.ubzamch_messages for select
  to anon, authenticated
  using (scope = 'public' and expires_at > now());

-- ====================================================================
-- Internal helpers (not callable by anon / authenticated)
-- ====================================================================

create function public.ubzamch_profile_from_token(p_token uuid)
returns public.ubzamch_profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.ubzamch_profiles;
begin
  if p_token is null then
    raise exception 'Эхлээд нэвтэрнэ үү' using hint = 'ubz_auth';
  end if;
  select * into v from public.ubzamch_profiles where session_token = p_token;
  if not found then
    raise exception 'Нэвтрэлт хүчингүй болсон. Дахин нэвтэрнэ үү' using hint = 'ubz_auth';
  end if;
  return v;
end;
$$;

create function public.ubzamch_profile_json(p public.ubzamch_profiles)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p.id,
    'phone', p.phone,
    'full_name', p.full_name,
    'car_model', p.car_model,
    'car_color', p.car_color,
    'plate_number', p.plate_number,
    'driver_status', p.driver_status
  );
$$;

create function public.ubzamch_team_json(p_team_id uuid, p_profile_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', t.id,
    'name', t.name,
    'join_code', t.join_code,
    'role', m.role,
    'member_count', (select count(*) from public.ubzamch_team_members x where x.team_id = t.id)
  )
  from public.ubzamch_teams t
  join public.ubzamch_team_members m on m.team_id = t.id and m.profile_id = p_profile_id
  where t.id = p_team_id;
$$;

-- Pickup as seen by one viewer. Phone numbers and car details are only included
-- for the two people in an accepted pickup.
create function public.ubzamch_pickup_json(p public.ubzamch_pickups, p_viewer uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p.id,
    'tier', p.tier,
    'price_mnt', p.price_mnt,
    'scope', p.scope,
    'team_id', p.team_id,
    'team_name', (select t.name from public.ubzamch_teams t where t.id = p.team_id),
    'pickup_label', p.pickup_label,
    'pickup_lat', p.pickup_lat,
    'pickup_lng', p.pickup_lng,
    'dropoff_label', p.dropoff_label,
    'note', p.note,
    'status', p.status,
    'created_at', p.created_at,
    'accepted_at', p.accepted_at,
    'expires_at', p.expires_at,
    'is_mine', p_viewer is not null and p.requester_id = p_viewer,
    'is_my_job', p_viewer is not null and p.driver_id = p_viewer,
    'requester_name', r.full_name,
    'requester_phone',
      case when p_viewer is not null and p_viewer in (p.requester_id, p.driver_id) then r.phone end,
    'driver',
      case when d.id is not null and p_viewer is not null and p_viewer in (p.requester_id, p.driver_id) then
        jsonb_build_object(
          'name', d.full_name,
          'phone', d.phone,
          'car_model', d.car_model,
          'car_color', d.car_color,
          'plate_number', d.plate_number
        )
      end
  )
  from public.ubzamch_profiles r
  left join public.ubzamch_profiles d on d.id = p.driver_id
  where r.id = p.requester_id;
$$;

create function public.ubzamch_gen_join_code()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code text;
begin
  loop
    select string_agg(substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1), '')
      into v_code
      from generate_series(1, 6);
    exit when not exists (select 1 from public.ubzamch_teams where join_code = v_code);
  end loop;
  return v_code;
end;
$$;

-- Returns null when the admin PIN is right, otherwise a Mongolian error text.
-- Callers must RETURN (not raise) on failure so the attempt counter is kept.
create function public.ubzamch_admin_check(p_admin_pin text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.ubzamch_admin_secrets;
begin
  select * into s from public.ubzamch_admin_secrets where id = 1 for update;
  if not found then
    return 'Админ PIN тохируулаагүй байна';
  end if;
  if s.locked_until is not null and s.locked_until > now() then
    return 'Олон удаа буруу оруулсан. 15 минутын дараа дахин оролдоно уу';
  end if;
  if p_admin_pin is not null and s.pin_hash = extensions.crypt(p_admin_pin, s.pin_hash) then
    update public.ubzamch_admin_secrets set failed_attempts = 0, locked_until = null where id = 1;
    return null;
  end if;
  update public.ubzamch_admin_secrets
     set failed_attempts = case when failed_attempts + 1 >= 5 then 0 else failed_attempts + 1 end,
         locked_until = case when failed_attempts + 1 >= 5 then now() + interval '15 minutes' end
   where id = 1;
  return 'Админ PIN буруу байна';
end;
$$;

-- ====================================================================
-- Public RPCs
-- ====================================================================

-- Login or sign up. Returns {ok:false, code, error} instead of raising so that
-- failed-PIN counters are not rolled back.
create function public.ubzamch_auth_upsert(p_phone text, p_pin text, p_full_name text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.ubzamch_profiles;
  v_phone text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_name text := btrim(coalesce(p_full_name, ''));
begin
  if v_phone !~ '^[0-9]{8}$' then
    return jsonb_build_object('ok', false, 'code', 'bad_phone', 'error', 'Утасны дугаар 8 оронтой байх ёстой');
  end if;
  if coalesce(p_pin, '') !~ '^[0-9]{4}$' then
    return jsonb_build_object('ok', false, 'code', 'bad_pin_format', 'error', 'PIN код 4 оронтой тоо байх ёстой');
  end if;

  select * into v from public.ubzamch_profiles where phone = v_phone for update;
  if found then
    if v.locked_until is not null and v.locked_until > now() then
      return jsonb_build_object('ok', false, 'code', 'locked',
        'error', 'PIN кодыг олон удаа буруу оруулсан. 15 минутын дараа дахин оролдоно уу');
    end if;
    if v.pin_hash = extensions.crypt(p_pin, v.pin_hash) then
      update public.ubzamch_profiles set failed_attempts = 0, locked_until = null where id = v.id;
      return jsonb_build_object('ok', true, 'created', false,
        'session_token', v.session_token, 'profile', public.ubzamch_profile_json(v));
    end if;
    update public.ubzamch_profiles
       set failed_attempts = case when failed_attempts + 1 >= 5 then 0 else failed_attempts + 1 end,
           locked_until = case when failed_attempts + 1 >= 5 then now() + interval '15 minutes' end
     where id = v.id;
    return jsonb_build_object('ok', false, 'code', 'bad_pin', 'error', 'PIN код буруу байна');
  end if;

  if char_length(v_name) < 2 then
    return jsonb_build_object('ok', false, 'code', 'need_name',
      'error', 'Шинэ дугаар байна. Нэрээ оруулаад бүртгүүлнэ үү');
  end if;
  if char_length(v_name) > 40 then
    return jsonb_build_object('ok', false, 'code', 'bad_name', 'error', 'Нэр хэт урт байна');
  end if;

  begin
    insert into public.ubzamch_profiles (phone, pin_hash, full_name)
    values (v_phone, extensions.crypt(p_pin, extensions.gen_salt('bf', 8)), v_name)
    returning * into v;
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'code', 'retry', 'error', 'Дахин оролдоно уу');
  end;

  return jsonb_build_object('ok', true, 'created', true,
    'session_token', v.session_token, 'profile', public.ubzamch_profile_json(v));
end;
$$;

create function public.ubzamch_my_state(p_token uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me public.ubzamch_profiles := public.ubzamch_profile_from_token(p_token);
begin
  return jsonb_build_object(
    'profile', public.ubzamch_profile_json(me),
    'teams', coalesce((
      select jsonb_agg(public.ubzamch_team_json(m.team_id, me.id) order by m.joined_at)
        from public.ubzamch_team_members m
       where m.profile_id = me.id
    ), '[]'::jsonb)
  );
end;
$$;

create function public.ubzamch_apply_driver(
  p_token uuid, p_full_name text, p_car_model text, p_car_color text, p_plate text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.ubzamch_profiles := public.ubzamch_profile_from_token(p_token);
  v_name text := btrim(coalesce(p_full_name, ''));
  v_model text := btrim(coalesce(p_car_model, ''));
  v_color text := btrim(coalesce(p_car_color, ''));
  v_plate text := upper(btrim(coalesce(p_plate, '')));
begin
  if char_length(v_name) not between 2 and 40 then
    raise exception 'Овог нэрээ бүтнээр оруулна уу';
  end if;
  if char_length(v_model) not between 2 and 40 then
    raise exception 'Машины маркаа оруулна уу';
  end if;
  if char_length(v_color) not between 2 and 30 then
    raise exception 'Машины өнгөө оруулна уу';
  end if;
  if char_length(v_plate) not between 4 and 12 then
    raise exception 'Улсын дугаараа зөв оруулна уу';
  end if;

  update public.ubzamch_profiles
     set full_name = v_name,
         car_model = v_model,
         car_color = v_color,
         plate_number = v_plate,
         driver_status = 'pending',
         verified_at = null
   where id = me.id
  returning * into me;

  return public.ubzamch_profile_json(me);
end;
$$;

create function public.ubzamch_create_team(p_token uuid, p_name text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.ubzamch_profiles := public.ubzamch_profile_from_token(p_token);
  v_name text := btrim(coalesce(p_name, ''));
  v_team_id uuid;
begin
  if char_length(v_name) not between 2 and 30 then
    raise exception 'Багийн нэр 2–30 тэмдэгт байх ёстой';
  end if;
  if (select count(*) from public.ubzamch_team_members where profile_id = me.id) >= 5 then
    raise exception 'Нэг хүн хамгийн ихдээ 5 багт байж болно';
  end if;

  insert into public.ubzamch_teams (name, join_code, created_by)
  values (v_name, public.ubzamch_gen_join_code(), me.id)
  returning id into v_team_id;

  insert into public.ubzamch_team_members (team_id, profile_id, role)
  values (v_team_id, me.id, 'owner');

  return public.ubzamch_team_json(v_team_id, me.id);
end;
$$;

create function public.ubzamch_join_team(p_token uuid, p_join_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.ubzamch_profiles := public.ubzamch_profile_from_token(p_token);
  v_code text := upper(regexp_replace(coalesce(p_join_code, ''), '\s', '', 'g'));
  v_team_id uuid;
begin
  select id into v_team_id from public.ubzamch_teams where join_code = v_code for update;
  if not found then
    raise exception 'Ийм кодтой баг олдсонгүй';
  end if;
  if exists (select 1 from public.ubzamch_team_members where team_id = v_team_id and profile_id = me.id) then
    return public.ubzamch_team_json(v_team_id, me.id);
  end if;
  if (select count(*) from public.ubzamch_team_members where profile_id = me.id) >= 5 then
    raise exception 'Нэг хүн хамгийн ихдээ 5 багт байж болно';
  end if;
  if (select count(*) from public.ubzamch_team_members where team_id = v_team_id) >= 200 then
    raise exception 'Энэ баг дүүрсэн байна';
  end if;

  insert into public.ubzamch_team_members (team_id, profile_id) values (v_team_id, me.id);
  return public.ubzamch_team_json(v_team_id, me.id);
end;
$$;

create function public.ubzamch_leave_team(p_token uuid, p_team_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.ubzamch_profiles := public.ubzamch_profile_from_token(p_token);
begin
  delete from public.ubzamch_team_members where team_id = p_team_id and profile_id = me.id;
  if not found then
    raise exception 'Та энэ багийн гишүүн биш байна';
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

create function public.ubzamch_create_pickup(
  p_token uuid, p_tier text, p_scope text, p_team_id uuid, p_pickup_label text,
  p_lat float8, p_lng float8, p_dropoff_label text, p_note text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.ubzamch_profiles := public.ubzamch_profile_from_token(p_token);
  v_price int;
  v_tier_label text;
  v_from text := btrim(coalesce(p_pickup_label, ''));
  v_to text := btrim(coalesce(p_dropoff_label, ''));
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_team_id uuid := null;
  v_row public.ubzamch_pickups;
begin
  case p_tier
    when '5k' then v_price := 5000; v_tier_label := '5К';
    when '7k' then v_price := 7000; v_tier_label := '7К';
    when '10k' then v_price := 10000; v_tier_label := '10К';
    else raise exception 'Үнийн ангиллаа сонгоно уу';
  end case;

  if p_scope = 'team' then
    if p_team_id is null or not exists (
      select 1 from public.ubzamch_team_members where team_id = p_team_id and profile_id = me.id
    ) then
      raise exception 'Та энэ багийн гишүүн биш байна';
    end if;
    v_team_id := p_team_id;
  elsif p_scope is distinct from 'public' then
    raise exception 'Хэнд илгээхээ сонгоно уу';
  end if;

  if char_length(v_from) not between 2 and 80 then
    raise exception 'Авах газраа бичнэ үү';
  end if;
  if char_length(v_to) not between 2 and 80 then
    raise exception 'Очих газраа бичнэ үү';
  end if;
  if v_note is not null and char_length(v_note) > 200 then
    raise exception 'Тайлбар хэт урт байна';
  end if;
  if p_lat is null or p_lng is null
     or p_lat not between 47.4 and 48.3 or p_lng not between 106.2 and 107.7 then
    raise exception 'Байршил Улаанбаатарын бүсээс гадна байна';
  end if;

  -- Serialise per requester so a double tap cannot create two requests.
  perform 1 from public.ubzamch_profiles where id = me.id for update;
  if exists (
    select 1 from public.ubzamch_pickups
     where requester_id = me.id
       and (status in ('accepted', 'arrived') or (status = 'open' and expires_at > now()))
  ) then
    raise exception 'Танд идэвхтэй дуудлага байна';
  end if;

  insert into public.ubzamch_pickups
    (requester_id, tier, price_mnt, scope, team_id, pickup_label, pickup_lat, pickup_lng, dropoff_label, note)
  values
    (me.id, p_tier, v_price, p_scope, v_team_id, v_from, p_lat, p_lng, v_to, v_note)
  returning * into v_row;

  if p_scope = 'team' then
    insert into public.ubzamch_messages (scope, team_id, sender_id, sender_name, body, pickup_id)
    values ('team', v_team_id, me.id, me.full_name,
            format('🚕 %s хүргэлт: %s → %s', v_tier_label, v_from, v_to), v_row.id);
  end if;

  return public.ubzamch_pickup_json(v_row, me.id);
end;
$$;

create function public.ubzamch_escalate_pickup_to_public(p_token uuid, p_pickup_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.ubzamch_profiles := public.ubzamch_profile_from_token(p_token);
  v_row public.ubzamch_pickups;
begin
  select * into v_row from public.ubzamch_pickups where id = p_pickup_id for update;
  if not found or v_row.requester_id <> me.id then
    raise exception 'Дуудлага олдсонгүй';
  end if;
  if v_row.status <> 'open' then
    raise exception 'Энэ дуудлагыг аль хэдийн жолооч авсан байна';
  end if;
  if v_row.scope = 'public' then
    return public.ubzamch_pickup_json(v_row, me.id);
  end if;

  update public.ubzamch_pickups
     set scope = 'public', expires_at = now() + interval '20 minutes'
   where id = p_pickup_id
  returning * into v_row;

  return public.ubzamch_pickup_json(v_row, me.id);
end;
$$;

-- Atomic accept with tier concurrency rules.
create function public.ubzamch_accept_pickup(p_token uuid, p_pickup_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.ubzamch_profiles := public.ubzamch_profile_from_token(p_token);
  v_row public.ubzamch_pickups;
  v_active_total int;
  v_active_big int;
  v_active_5k int;
begin
  -- Lock the driver first so two parallel accepts by one driver run one at a time,
  -- then lock the pickup so two drivers cannot take the same one.
  select * into me from public.ubzamch_profiles where id = me.id for update;
  select * into v_row from public.ubzamch_pickups where id = p_pickup_id for update;

  if not found then
    raise exception 'Дуудлага олдсонгүй';
  end if;
  if me.driver_status <> 'approved' then
    raise exception 'Дуудлага авахын тулд жолоочийн эрхээ баталгаажуулна уу';
  end if;
  if v_row.requester_id = me.id then
    raise exception 'Өөрийн дуудлагыг авах боломжгүй';
  end if;
  if v_row.status <> 'open' or v_row.expires_at <= now() then
    raise exception 'Энэ дуудлагыг өөр жолооч авсан эсвэл хугацаа нь дууссан байна';
  end if;
  if v_row.scope = 'team' and not exists (
    select 1 from public.ubzamch_team_members where team_id = v_row.team_id and profile_id = me.id
  ) then
    raise exception 'Та энэ багийн гишүүн биш байна';
  end if;

  select count(*),
         count(*) filter (where tier in ('7k', '10k')),
         count(*) filter (where tier = '5k')
    into v_active_total, v_active_big, v_active_5k
    from public.ubzamch_pickups
   where driver_id = me.id and status in ('accepted', 'arrived');

  if v_row.tier in ('7k', '10k') then
    if v_active_total >= 1 then
      raise exception 'Танд идэвхтэй дуудлага байна. 7К/10К дуудлагыг зөвхөн ганцаар нь авна';
    end if;
  else
    if v_active_big >= 1 then
      raise exception 'Танд идэвхтэй 7К/10К дуудлага байна. Эхлээд түүнийгээ дуусгана уу';
    end if;
    if v_active_5k >= 3 then
      raise exception 'Нэг дор хамгийн ихдээ 3 ширхэг 5К дуудлага авна';
    end if;
  end if;

  update public.ubzamch_pickups
     set driver_id = me.id, status = 'accepted', accepted_at = now()
   where id = p_pickup_id
  returning * into v_row;

  return public.ubzamch_pickup_json(v_row, me.id);
end;
$$;

create function public.ubzamch_update_pickup_status(p_token uuid, p_pickup_id uuid, p_new_status text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.ubzamch_profiles := public.ubzamch_profile_from_token(p_token);
  v_row public.ubzamch_pickups;
  v_is_driver boolean;
  v_is_requester boolean;
begin
  select * into v_row from public.ubzamch_pickups where id = p_pickup_id for update;
  if not found then
    raise exception 'Дуудлага олдсонгүй';
  end if;
  v_is_driver := v_row.driver_id = me.id;
  v_is_requester := v_row.requester_id = me.id;
  if not coalesce(v_is_driver, false) and not v_is_requester then
    raise exception 'Дуудлага олдсонгүй';
  end if;
  if v_row.status in ('completed', 'cancelled') then
    raise exception 'Энэ дуудлага аль хэдийн хаагдсан байна';
  end if;

  if coalesce(v_is_driver, false) and p_new_status = 'arrived' and v_row.status = 'accepted' then
    update public.ubzamch_pickups set status = 'arrived' where id = p_pickup_id returning * into v_row;
  elsif coalesce(v_is_driver, false) and p_new_status = 'open' and v_row.status in ('accepted', 'arrived') then
    -- Driver hands the job back: it becomes available again for another 20 minutes.
    update public.ubzamch_pickups
       set status = 'open', driver_id = null, accepted_at = null,
           expires_at = now() + interval '20 minutes'
     where id = p_pickup_id
    returning * into v_row;
  elsif p_new_status = 'completed' and v_row.status in ('accepted', 'arrived') then
    update public.ubzamch_pickups set status = 'completed' where id = p_pickup_id returning * into v_row;
  elsif v_is_requester and p_new_status = 'cancelled' then
    update public.ubzamch_pickups set status = 'cancelled' where id = p_pickup_id returning * into v_row;
  else
    raise exception 'Энэ үйлдлийг одоо хийх боломжгүй';
  end if;

  return public.ubzamch_pickup_json(v_row, me.id);
end;
$$;

-- Pickups relevant to the caller. With no token: open public pickups only.
create function public.ubzamch_list_pickups(p_token uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := null;
begin
  if p_token is not null then
    v_me := (public.ubzamch_profile_from_token(p_token)).id;
  end if;

  return coalesce((
    select jsonb_agg(public.ubzamch_pickup_json(p, v_me) order by p.created_at desc)
      from public.ubzamch_pickups p
     where
       (p.status = 'open' and p.expires_at > now() and (
          p.scope = 'public'
          or (v_me is not null and exists (
                select 1 from public.ubzamch_team_members m
                 where m.team_id = p.team_id and m.profile_id = v_me))
       ))
       or (v_me is not null and (p.requester_id = v_me or p.driver_id = v_me) and (
          p.status in ('accepted', 'arrived')
          or (p.status = 'open' and p.expires_at > now() - interval '30 minutes')
          or (p.status in ('completed', 'cancelled') and p.created_at > now() - interval '3 hours')
       ))
  ), '[]'::jsonb);
end;
$$;

create function public.ubzamch_send_message(p_token uuid, p_scope text, p_team_id uuid, p_body text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me public.ubzamch_profiles := public.ubzamch_profile_from_token(p_token);
  v_body text := btrim(coalesce(p_body, ''));
  v_team_id uuid := null;
  v_id uuid;
begin
  if char_length(v_body) not between 1 and 500 then
    raise exception 'Мессеж 1–500 тэмдэгт байх ёстой';
  end if;
  if p_scope = 'team' then
    if p_team_id is null or not exists (
      select 1 from public.ubzamch_team_members where team_id = p_team_id and profile_id = me.id
    ) then
      raise exception 'Та энэ багийн гишүүн биш байна';
    end if;
    v_team_id := p_team_id;
  elsif p_scope is distinct from 'public' then
    raise exception 'Чатаа сонгоно уу';
  end if;
  if (select count(*) from public.ubzamch_messages
       where sender_id = me.id and created_at > now() - interval '1 minute') >= 12 then
    raise exception 'Хэт олон мессеж илгээлээ. Түр хүлээнэ үү';
  end if;

  insert into public.ubzamch_messages (scope, team_id, sender_id, sender_name, body)
  values (p_scope, v_team_id, me.id, me.full_name, v_body)
  returning id into v_id;

  return jsonb_build_object('id', v_id);
end;
$$;

-- Last 100 messages, oldest first. Public chat needs no token.
create function public.ubzamch_list_messages(p_token uuid, p_scope text, p_team_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := null;
begin
  if p_scope = 'team' then
    v_me := (public.ubzamch_profile_from_token(p_token)).id;
    if p_team_id is null or not exists (
      select 1 from public.ubzamch_team_members where team_id = p_team_id and profile_id = v_me
    ) then
      raise exception 'Та энэ багийн гишүүн биш байна';
    end if;
  elsif p_scope is distinct from 'public' then
    raise exception 'Чатаа сонгоно уу';
  end if;

  return coalesce((
    select jsonb_agg(to_jsonb(x) order by x.created_at)
      from (
        select m.id, m.scope, m.team_id, m.sender_id, m.sender_name, m.body, m.pickup_id, m.created_at
          from public.ubzamch_messages m
         where m.scope = p_scope
           and m.expires_at > now()
           and (p_scope = 'public' or m.team_id = p_team_id)
         order by m.created_at desc
         limit 100
      ) x
  ), '[]'::jsonb);
end;
$$;

create function public.ubzamch_admin_list_drivers(p_admin_pin text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_err text := public.ubzamch_admin_check(p_admin_pin);
begin
  if v_err is not null then
    return jsonb_build_object('ok', false, 'error', v_err);
  end if;
  return jsonb_build_object('ok', true, 'drivers', coalesce((
    select jsonb_agg(
             public.ubzamch_profile_json(p)
               || jsonb_build_object('created_at', p.created_at, 'verified_at', p.verified_at)
             order by (p.driver_status = 'pending') desc, p.created_at desc)
      from public.ubzamch_profiles p
     where p.driver_status <> 'none'
  ), '[]'::jsonb));
end;
$$;

create function public.ubzamch_admin_set_driver_status(p_admin_pin text, p_profile_id uuid, p_status text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_err text := public.ubzamch_admin_check(p_admin_pin);
begin
  if v_err is not null then
    return jsonb_build_object('ok', false, 'error', v_err);
  end if;
  if p_status not in ('pending', 'approved', 'rejected') then
    return jsonb_build_object('ok', false, 'error', 'Төлөв буруу байна');
  end if;
  update public.ubzamch_profiles
     set driver_status = p_status,
         verified_at = case when p_status = 'approved' then now() end
   where id = p_profile_id and driver_status <> 'none';
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Жолооч олдсонгүй');
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- ====================================================================
-- Function privileges: internal helpers are closed, the API is open to anon.
-- ====================================================================

revoke all on function
  public.ubzamch_profile_from_token(uuid),
  public.ubzamch_profile_json(public.ubzamch_profiles),
  public.ubzamch_team_json(uuid, uuid),
  public.ubzamch_pickup_json(public.ubzamch_pickups, uuid),
  public.ubzamch_gen_join_code(),
  public.ubzamch_admin_check(text),
  public.ubzamch_auth_upsert(text, text, text),
  public.ubzamch_my_state(uuid),
  public.ubzamch_apply_driver(uuid, text, text, text, text),
  public.ubzamch_create_team(uuid, text),
  public.ubzamch_join_team(uuid, text),
  public.ubzamch_leave_team(uuid, uuid),
  public.ubzamch_create_pickup(uuid, text, text, uuid, text, float8, float8, text, text),
  public.ubzamch_escalate_pickup_to_public(uuid, uuid),
  public.ubzamch_accept_pickup(uuid, uuid),
  public.ubzamch_update_pickup_status(uuid, uuid, text),
  public.ubzamch_list_pickups(uuid),
  public.ubzamch_send_message(uuid, text, uuid, text),
  public.ubzamch_list_messages(uuid, text, uuid),
  public.ubzamch_admin_list_drivers(text),
  public.ubzamch_admin_set_driver_status(text, uuid, text)
from public, anon, authenticated;

grant execute on function
  public.ubzamch_auth_upsert(text, text, text),
  public.ubzamch_my_state(uuid),
  public.ubzamch_apply_driver(uuid, text, text, text, text),
  public.ubzamch_create_team(uuid, text),
  public.ubzamch_join_team(uuid, text),
  public.ubzamch_leave_team(uuid, uuid),
  public.ubzamch_create_pickup(uuid, text, text, uuid, text, float8, float8, text, text),
  public.ubzamch_escalate_pickup_to_public(uuid, uuid),
  public.ubzamch_accept_pickup(uuid, uuid),
  public.ubzamch_update_pickup_status(uuid, uuid, text),
  public.ubzamch_list_pickups(uuid),
  public.ubzamch_send_message(uuid, text, uuid, text),
  public.ubzamch_list_messages(uuid, text, uuid),
  public.ubzamch_admin_list_drivers(text),
  public.ubzamch_admin_set_driver_status(text, uuid, text)
to anon, authenticated;

-- ====================================================================
-- Realtime
-- ====================================================================

alter publication supabase_realtime add table public.ubzamch_pickups;
alter publication supabase_realtime add table public.ubzamch_messages;

-- The admin PIN is NOT set here on purpose (this file is in git). Set it with:
--   insert into public.ubzamch_admin_secrets (id, pin_hash)
--   values (1, extensions.crypt('<PIN>', extensions.gen_salt('bf', 10)))
--   on conflict (id) do update
--     set pin_hash = excluded.pin_hash, failed_attempts = 0, locked_until = null, updated_at = now();
