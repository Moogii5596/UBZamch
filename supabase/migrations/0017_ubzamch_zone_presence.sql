-- UBZamch: coarse zone tracking for the /admin -> Хэрэглэгчид dashboard, plus hourly zone history.
-- PRIVACY: the browser classifies its own GPS into one of ~15 named Ulaanbaatar zones and sends only the zone
-- id and label. No latitude / longitude column exists anywhere in these tables.
-- ubzamch_zone_presence_seen holds one row per device per zone per Ulaanbaatar hour (UPSERT), so distinct
-- device counts are exact over any window while rows stay bounded by devices x zones x hours.
-- CREATE / ALTER / INSERT / UPDATE only — no DELETE, no DROP. Only ubzamch_ objects are touched.

alter table public.ubzamch_active_sessions
  add column last_zone_id text check (last_zone_id is null or last_zone_id ~ '^[a-z0-9_]{2,40}$'),
  add column last_zone_label text check (last_zone_label is null or char_length(last_zone_label) <= 60);

create table public.ubzamch_zone_presence_seen (
  ub_date date not null,
  ub_hour smallint not null check (ub_hour between 0 and 23),
  -- 1 = Monday … 7 = Sunday, in +08:00
  day_of_week smallint not null check (day_of_week between 1 and 7),
  zone_id text not null check (zone_id ~ '^[a-z0-9_]{2,40}$'),
  zone_label text not null check (char_length(zone_label) between 1 and 60),
  device_hash text not null,
  is_logged_in boolean not null default false,
  ping_count integer not null default 1,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  primary key (ub_date, ub_hour, zone_id, device_hash)
);
create index ubzamch_zone_presence_seen_date_idx on public.ubzamch_zone_presence_seen (ub_date desc, ub_hour);
create index ubzamch_zone_presence_seen_zone_idx on public.ubzamch_zone_presence_seen (zone_id, ub_date desc);

-- RLS on, no policies, no grants: only the admin-PIN RPC reads it.
alter table public.ubzamch_zone_presence_seen enable row level security;
revoke all on public.ubzamch_zone_presence_seen from public, anon, authenticated;

-- Heartbeat with zone. A separate 10-argument overload (no defaults) keeps the original 8-argument call
-- working for clients that have not updated yet, without dropping anything.
create function public.ubzamch_heartbeat(
  p_device_hash text, p_is_logged_in boolean, p_user_id text, p_user_label text,
  p_current_tab text, p_has_gps boolean, p_is_pwa boolean, p_device_type text,
  p_zone_id text, p_zone_label text
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_tab text := coalesce(p_current_tab, 'radar');
  v_device text := coalesce(p_device_type, 'mobile');
  v_user_id text := nullif(btrim(coalesce(p_user_id, '')), '');
  v_gps boolean := coalesce(p_has_gps, false);
  v_zone text := nullif(btrim(coalesce(p_zone_id, '')), '');
  v_zone_label text;
  v_logged boolean;
  v_local timestamp := now() at time zone 'Asia/Ulaanbaatar';
begin
  if coalesce(p_device_hash, '') !~ '^[A-Za-z0-9_-]{16,80}$' then
    return jsonb_build_object('ok', false, 'error', 'device_hash');
  end if;
  if v_tab not in ('radar', 'delivery', 'chat', 'schedule', 'shift', 'other') then
    return jsonb_build_object('ok', false, 'error', 'current_tab');
  end if;
  if v_device not in ('mobile', 'desktop') then
    return jsonb_build_object('ok', false, 'error', 'device_type');
  end if;
  if v_zone is not null and v_zone !~ '^[a-z0-9_]{2,40}$' then
    return jsonb_build_object('ok', false, 'error', 'zone_id');
  end if;
  -- A zone only counts while the device actually has GPS.
  if not v_gps then
    v_zone := null;
  end if;
  v_zone_label := case when v_zone is not null then coalesce(nullif(left(btrim(coalesce(p_zone_label, '')), 60), ''), v_zone) end;

  v_logged := coalesce(p_is_logged_in, false) and v_user_id is not null
    and exists (select 1 from public.ubzamch_profiles p where p.id::text = v_user_id);

  insert into public.ubzamch_active_sessions as s
    (device_hash, is_logged_in, user_id, user_label, current_tab, has_gps, is_pwa, device_type, last_zone_id, last_zone_label)
  values
    (p_device_hash, v_logged,
     case when v_logged then v_user_id end,
     case when v_logged then nullif(left(btrim(coalesce(p_user_label, '')), 60), '') end,
     v_tab, v_gps, coalesce(p_is_pwa, false), v_device, v_zone, v_zone_label)
  on conflict (device_hash) do update
     set is_logged_in = excluded.is_logged_in,
         user_id = excluded.user_id,
         user_label = excluded.user_label,
         current_tab = excluded.current_tab,
         has_gps = excluded.has_gps,
         is_pwa = excluded.is_pwa,
         device_type = excluded.device_type,
         -- overwrite only when a zone was sent; clear when GPS is off; otherwise keep the last known zone
         last_zone_id = case when excluded.last_zone_id is not null then excluded.last_zone_id
                             when not excluded.has_gps then null else s.last_zone_id end,
         last_zone_label = case when excluded.last_zone_id is not null then excluded.last_zone_label
                                when not excluded.has_gps then null else s.last_zone_label end,
         last_seen_at = now(),
         last_seen_ub_date = (now() at time zone 'Asia/Ulaanbaatar')::date,
         session_pings = s.session_pings + 1;

  if v_zone is not null then
    insert into public.ubzamch_zone_presence_seen as z
      (ub_date, ub_hour, day_of_week, zone_id, zone_label, device_hash, is_logged_in)
    values
      (v_local::date, extract(hour from v_local)::smallint, extract(isodow from v_local)::smallint,
       v_zone, v_zone_label, p_device_hash, v_logged)
    on conflict (ub_date, ub_hour, zone_id, device_hash) do update
       set ping_count = z.ping_count + 1,
           is_logged_in = z.is_logged_in or excluded.is_logged_in,
           zone_label = excluded.zone_label,
           last_seen_at = now();
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- Old 8-argument heartbeat: same behaviour as before, now delegating (no zone).
create or replace function public.ubzamch_heartbeat(
  p_device_hash text, p_is_logged_in boolean, p_user_id text, p_user_label text,
  p_current_tab text, p_has_gps boolean, p_is_pwa boolean, p_device_type text
)
returns jsonb language sql security definer set search_path = ''
as $$
  select public.ubzamch_heartbeat(p_device_hash, p_is_logged_in, p_user_id, p_user_label, p_current_tab, p_has_gps, p_is_pwa, p_device_type, null::text, null::text);
$$;

-- Dashboard numbers, now with online_by_zone and each recent session's coarse zone.
create or replace function public.ubzamch_admin_user_stats(p_pin text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_err text := public.ubzamch_admin_check(p_pin);
  v_now timestamptz := now();
  v_today date := (now() at time zone 'Asia/Ulaanbaatar')::date;
  v_stats jsonb;
begin
  if v_err is not null then
    return jsonb_build_object('ok', false, 'error', v_err);
  end if;

  select jsonb_build_object(
    'online_total', count(*) filter (where online),
    'online_logged_in', count(*) filter (where online and is_logged_in),
    'online_guest', count(*) filter (where online and not is_logged_in),
    'active_15m_total', count(*) filter (where last_seen_at >= v_now - interval '15 minutes'),
    'today_total', count(*) filter (where last_seen_ub_date = v_today),
    'today_logged_in', count(*) filter (where last_seen_ub_date = v_today and is_logged_in),
    'today_guest', count(*) filter (where last_seen_ub_date = v_today and not is_logged_in),
    'week_total', count(*) filter (where last_seen_at >= v_now - interval '7 days'),
    'week_logged_in', count(*) filter (where last_seen_at >= v_now - interval '7 days' and is_logged_in),
    'week_guest', count(*) filter (where last_seen_at >= v_now - interval '7 days' and not is_logged_in),
    'total_known_devices', count(*),
    'online_by_tab', jsonb_build_object(
      'radar', count(*) filter (where online and current_tab = 'radar'),
      'delivery', count(*) filter (where online and current_tab = 'delivery'),
      'chat', count(*) filter (where online and current_tab = 'chat'),
      'schedule', count(*) filter (where online and current_tab = 'schedule'),
      'shift', count(*) filter (where online and current_tab = 'shift'),
      'other', count(*) filter (where online and current_tab = 'other')),
    'online_with_gps', count(*) filter (where online and has_gps),
    'online_pwa', count(*) filter (where online and is_pwa),
    'online_mobile', count(*) filter (where online and device_type = 'mobile'),
    'online_desktop', count(*) filter (where online and device_type = 'desktop')
  ) into v_stats
  from (select s.*, s.last_seen_at >= v_now - interval '3 minutes' as online from public.ubzamch_active_sessions s) t;

  return v_stats || jsonb_build_object(
    'ok', true,
    'generated_at', v_now,
    'total_registered_users', (select count(*) from public.ubzamch_profiles),
    'online_by_zone', coalesce((
      select jsonb_agg(jsonb_build_object('zone_id', z.last_zone_id, 'zone_label', z.zone_label, 'count', z.n) order by z.n desc, z.zone_label)
        from (select last_zone_id, max(last_zone_label) as zone_label, count(*) as n
                from public.ubzamch_active_sessions
               where last_seen_at >= v_now - interval '3 minutes' and last_zone_id is not null
               group by last_zone_id) z), '[]'::jsonb),
    'recent_sessions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'device', '#' || right(r.device_hash, 4),
               'is_logged_in', r.is_logged_in, 'user_label', r.user_label, 'current_tab', r.current_tab,
               'has_gps', r.has_gps, 'is_pwa', r.is_pwa, 'device_type', r.device_type,
               'last_seen_at', r.last_seen_at, 'session_pings', r.session_pings,
               'last_zone_id', r.last_zone_id, 'last_zone_label', r.last_zone_label)
             order by r.last_seen_at desc)
        from (select * from public.ubzamch_active_sessions
               where last_seen_at >= v_now - interval '24 hours'
               order by last_seen_at desc limit 30) r), '[]'::jsonb));
end;
$$;

-- Historical driver concentration by zone and time of day.
--   p_days   1 = today (+08:00), 7 = last 7 UB days, 30 = last 30 UB days (anything else = 1)
--   p_period all | morning 6–11 | day 12–17 | evening 18–22 | night 23, 0–5 (anything else = all)
create function public.ubzamch_admin_zone_history(p_pin text, p_days integer default 1, p_period text default 'all', p_only_logged_in boolean default false)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_err text := public.ubzamch_admin_check(p_pin);
  v_today date := (now() at time zone 'Asia/Ulaanbaatar')::date;
  v_days integer := case when p_days in (7, 30) then p_days else 1 end;
  v_period text := case when p_period in ('morning', 'day', 'evening', 'night') then p_period else 'all' end;
  v_only boolean := coalesce(p_only_logged_in, false);
  v_hours smallint[];
  v_out jsonb;
begin
  if v_err is not null then
    return jsonb_build_object('ok', false, 'error', v_err);
  end if;
  v_hours := case v_period
    when 'morning' then array[6, 7, 8, 9, 10, 11]
    when 'day' then array[12, 13, 14, 15, 16, 17]
    when 'evening' then array[18, 19, 20, 21, 22]
    when 'night' then array[23, 0, 1, 2, 3, 4, 5]
    else array[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23]
  end::smallint[];

  with f as materialized (
    select * from public.ubzamch_zone_presence_seen
     where ub_date between v_today - (v_days - 1) and v_today
       and ub_hour = any (v_hours)
       and (not v_only or is_logged_in)
  ),
  per_zone_hour as (
    select zone_id, ub_hour, count(distinct device_hash) as n from f group by zone_id, ub_hour
  ),
  zone_peak as (
    select distinct on (zone_id) zone_id, ub_hour from per_zone_hour order by zone_id, n desc, ub_hour
  ),
  zones as (
    select f.zone_id,
           (array_agg(f.zone_label order by f.last_seen_at desc))[1] as zone_label,
           count(distinct f.device_hash) as unique_devices,
           count(distinct f.device_hash) filter (where f.is_logged_in) as logged_in_devices,
           sum(f.ping_count) as total_pings
      from f group by f.zone_id
  ),
  hour_top as (
    select distinct on (ub_hour) ub_hour, zone_id from per_zone_hour order by ub_hour, n desc, zone_id
  ),
  hour_counts as (
    select ub_hour, count(distinct device_hash) as unique_devices from f group by ub_hour
  )
  select jsonb_build_object(
    'zones', coalesce((
      select jsonb_agg(jsonb_build_object(
               'zone_id', z.zone_id, 'zone_label', z.zone_label, 'unique_devices', z.unique_devices,
               'logged_in_devices', z.logged_in_devices, 'guest_devices', z.unique_devices - z.logged_in_devices,
               'total_pings', z.total_pings, 'peak_hour', p.ub_hour)
             order by z.unique_devices desc, z.total_pings desc, z.zone_label)
        from zones z left join zone_peak p on p.zone_id = z.zone_id), '[]'::jsonb),
    'hourly_totals', (
      select jsonb_agg(jsonb_build_object('hour', h.hour, 'unique_devices', coalesce(c.unique_devices, 0), 'top_zone_label', z.zone_label) order by h.ord)
        from unnest(v_hours) with ordinality as h(hour, ord)
        left join hour_counts c on c.ub_hour = h.hour
        left join hour_top t on t.ub_hour = h.hour
        left join zones z on z.zone_id = t.zone_id),
    'total_unique_devices', (select count(distinct device_hash) from f),
    'total_pings', coalesce((select sum(ping_count) from f), 0)
  ) into v_out;

  return v_out || jsonb_build_object('ok', true, 'days', v_days, 'period', v_period, 'only_logged_in', v_only);
end;
$$;

revoke all on function
  public.ubzamch_heartbeat(text, boolean, text, text, text, boolean, boolean, text, text, text),
  public.ubzamch_admin_zone_history(text, integer, text, boolean)
from public, anon, authenticated;
grant execute on function
  public.ubzamch_heartbeat(text, boolean, text, text, text, boolean, boolean, text, text, text),
  public.ubzamch_admin_zone_history(text, integer, text, boolean)
to anon, authenticated;

-- Data API surface.
create function ubzamch_api.ubzamch_heartbeat(p_device_hash text, p_is_logged_in boolean, p_user_id text, p_user_label text, p_current_tab text, p_has_gps boolean, p_is_pwa boolean, p_device_type text, p_zone_id text, p_zone_label text)
returns jsonb language sql set search_path = ''
as $$ select public.ubzamch_heartbeat(p_device_hash, p_is_logged_in, p_user_id, p_user_label, p_current_tab, p_has_gps, p_is_pwa, p_device_type, p_zone_id, p_zone_label); $$;

create function ubzamch_api.ubzamch_admin_zone_history(p_pin text, p_days integer default 1, p_period text default 'all', p_only_logged_in boolean default false)
returns jsonb language sql set search_path = ''
as $$ select public.ubzamch_admin_zone_history(p_pin, p_days, p_period, p_only_logged_in); $$;

revoke all on function
  ubzamch_api.ubzamch_heartbeat(text, boolean, text, text, text, boolean, boolean, text, text, text),
  ubzamch_api.ubzamch_admin_zone_history(text, integer, text, boolean)
from public, anon, authenticated;
grant execute on function
  ubzamch_api.ubzamch_heartbeat(text, boolean, text, text, text, boolean, boolean, text, text, text),
  ubzamch_api.ubzamch_admin_zone_history(text, integer, text, boolean)
to anon, authenticated;

notify pgrst, 'reload schema';
