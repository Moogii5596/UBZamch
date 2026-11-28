-- UBZamch: presence heartbeat for the /admin -> Хэрэглэгчид dashboard.
-- One row per anonymous device (UPSERT), so the table grows with the number of devices, not with usage.
-- No public SELECT policy: clients can only call ubzamch_heartbeat; only the admin-PIN RPC reads the table.
-- CREATE / INSERT / UPDATE only — no DELETE. Only ubzamch_ objects are touched.

create table public.ubzamch_active_sessions (
  device_hash text primary key check (device_hash ~ '^[A-Za-z0-9_-]{16,80}$'),
  is_logged_in boolean not null default false,
  -- ubzamch_profiles.id (as text) while signed in with phone + PIN; null for guests
  user_id text check (user_id is null or char_length(user_id) <= 64),
  -- short display label with the phone masked, e.g. "Бат · ••••1234"; null for guests
  user_label text check (user_label is null or char_length(user_label) <= 60),
  current_tab text not null default 'radar' check (current_tab in ('radar', 'delivery', 'chat', 'schedule', 'shift', 'other')),
  has_gps boolean not null default false,
  is_pwa boolean not null default false,
  device_type text not null default 'mobile' check (device_type in ('mobile', 'desktop')),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  last_seen_ub_date date not null default ((now() at time zone 'Asia/Ulaanbaatar')::date),
  session_pings integer not null default 1
);
create index ubzamch_active_sessions_last_seen_idx on public.ubzamch_active_sessions (last_seen_at desc);
create index ubzamch_active_sessions_ub_date_idx on public.ubzamch_active_sessions (last_seen_ub_date);

-- RLS on, no policies, no grants: nobody can read or write the table directly.
alter table public.ubzamch_active_sessions enable row level security;
revoke all on public.ubzamch_active_sessions from public, anon, authenticated;

-- a) Presence ping from the driver app (never from /admin).
create function public.ubzamch_heartbeat(
  p_device_hash text, p_is_logged_in boolean, p_user_id text, p_user_label text,
  p_current_tab text, p_has_gps boolean, p_is_pwa boolean, p_device_type text
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_tab text := coalesce(p_current_tab, 'radar');
  v_device text := coalesce(p_device_type, 'mobile');
  v_user_id text := nullif(btrim(coalesce(p_user_id, '')), '');
  v_logged boolean;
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
  -- "Logged in" only counts when the reported id is a real UBZamch profile; anything else is a guest.
  v_logged := coalesce(p_is_logged_in, false) and v_user_id is not null
    and exists (select 1 from public.ubzamch_profiles p where p.id::text = v_user_id);

  insert into public.ubzamch_active_sessions as s
    (device_hash, is_logged_in, user_id, user_label, current_tab, has_gps, is_pwa, device_type)
  values
    (p_device_hash, v_logged,
     case when v_logged then v_user_id end,
     case when v_logged then nullif(left(btrim(coalesce(p_user_label, '')), 60), '') end,
     v_tab, coalesce(p_has_gps, false), coalesce(p_is_pwa, false), v_device)
  on conflict (device_hash) do update
     set is_logged_in = excluded.is_logged_in,
         user_id = excluded.user_id,
         user_label = excluded.user_label,
         current_tab = excluded.current_tab,
         has_gps = excluded.has_gps,
         is_pwa = excluded.is_pwa,
         device_type = excluded.device_type,
         last_seen_at = now(),
         last_seen_ub_date = (now() at time zone 'Asia/Ulaanbaatar')::date,
         session_pings = s.session_pings + 1;
  return jsonb_build_object('ok', true);
end;
$$;

-- b) Admin dashboard numbers. Same PIN helper as /admin -> Буудал / 24ц.
create function public.ubzamch_admin_user_stats(p_pin text)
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
    'recent_sessions', coalesce((
      select jsonb_agg(jsonb_build_object(
               -- never the full hash: only a 4-character suffix
               'device', '#' || right(r.device_hash, 4),
               'is_logged_in', r.is_logged_in, 'user_label', r.user_label, 'current_tab', r.current_tab,
               'has_gps', r.has_gps, 'is_pwa', r.is_pwa, 'device_type', r.device_type,
               'last_seen_at', r.last_seen_at, 'session_pings', r.session_pings)
             order by r.last_seen_at desc)
        from (select * from public.ubzamch_active_sessions
               where last_seen_at >= v_now - interval '24 hours'
               order by last_seen_at desc limit 30) r), '[]'::jsonb));
end;
$$;

revoke all on function
  public.ubzamch_heartbeat(text, boolean, text, text, text, boolean, boolean, text),
  public.ubzamch_admin_user_stats(text)
from public, anon, authenticated;
grant execute on function
  public.ubzamch_heartbeat(text, boolean, text, text, text, boolean, boolean, text),
  public.ubzamch_admin_user_stats(text)
to anon, authenticated;

-- Data API surface (the project exposes only the ubzamch_api schema). No view: the table is not readable.
create function ubzamch_api.ubzamch_heartbeat(p_device_hash text, p_is_logged_in boolean, p_user_id text, p_user_label text, p_current_tab text, p_has_gps boolean, p_is_pwa boolean, p_device_type text)
returns jsonb language sql set search_path = ''
as $$ select public.ubzamch_heartbeat(p_device_hash, p_is_logged_in, p_user_id, p_user_label, p_current_tab, p_has_gps, p_is_pwa, p_device_type); $$;

create function ubzamch_api.ubzamch_admin_user_stats(p_pin text)
returns jsonb language sql set search_path = ''
as $$ select public.ubzamch_admin_user_stats(p_pin); $$;

revoke all on function
  ubzamch_api.ubzamch_heartbeat(text, boolean, text, text, text, boolean, boolean, text),
  ubzamch_api.ubzamch_admin_user_stats(text)
from public, anon, authenticated;
grant execute on function
  ubzamch_api.ubzamch_heartbeat(text, boolean, text, text, text, boolean, boolean, text),
  ubzamch_api.ubzamch_admin_user_stats(text)
to anon, authenticated;

notify pgrst, 'reload schema';
