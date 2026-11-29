-- TaxiUrtuu pilot: daily active devices and retention for the admin view.
-- ubzamch_active_sessions keeps only each device's LATEST visit, so there was no per-day history. This adds
-- ubzamch_device_days: one row per (UB calendar day, device). It is filled by a trigger on ubzamch_active_sessions
-- (every heartbeat updates last_seen_at), so the heartbeat RPC itself is not changed.
-- Backfilled once from the history that already exists: beta events (ub_date), zone presence (ub_date) and each
-- session's first / last seen date.
-- RLS on, NO policies, NO grants: clients cannot read it. The admin RPC (PIN) shows only a 4-character suffix of
-- a device id, like the existing admin user stats. No location is stored here.
-- Only CREATE / ALTER / INSERT / UPDATE; no DELETE.

create table public.ubzamch_device_days (
  ub_date date not null,
  device_hash text not null check (device_hash ~ '^[A-Za-z0-9_-]{16,80}$'),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  pings integer not null default 1 check (pings >= 1),
  is_pwa boolean not null default false,
  is_logged_in boolean not null default false,
  -- masked label of a signed-in driver (same as ubzamch_active_sessions.user_label); null for guests
  user_label text check (user_label is null or char_length(user_label) <= 60),
  primary key (ub_date, device_hash)
);
create index ubzamch_device_days_device_idx on public.ubzamch_device_days (device_hash, ub_date);

alter table public.ubzamch_device_days enable row level security;
revoke all on public.ubzamch_device_days from public, anon, authenticated;

-- Trigger: one row per device per UB day; repeat heartbeats only bump the counters.
create function public.ubzamch_track_device_day()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.ubzamch_device_days as d
    (ub_date, device_hash, first_seen_at, last_seen_at, pings, is_pwa, is_logged_in, user_label)
  values
    ((new.last_seen_at at time zone 'Asia/Ulaanbaatar')::date, new.device_hash, new.last_seen_at, new.last_seen_at, 1,
     new.is_pwa, new.is_logged_in, new.user_label)
  on conflict (ub_date, device_hash) do update
     set last_seen_at = greatest(d.last_seen_at, excluded.last_seen_at),
         pings = d.pings + 1,
         is_pwa = d.is_pwa or excluded.is_pwa,
         is_logged_in = d.is_logged_in or excluded.is_logged_in,
         user_label = coalesce(excluded.user_label, d.user_label);
  return null;
end;
$$;
revoke all on function public.ubzamch_track_device_day() from public, anon, authenticated;

create trigger ubzamch_active_sessions_device_day
  after insert or update of last_seen_at on public.ubzamch_active_sessions
  for each row execute function public.ubzamch_track_device_day();

-- One-time backfill from existing history (idempotent: existing rows are left as they are).
insert into public.ubzamch_device_days (ub_date, device_hash, first_seen_at, last_seen_at, pings, is_pwa, is_logged_in, user_label)
select h.ub_date, h.device_hash, min(h.first_at), max(h.last_at), greatest(sum(h.n), 1)::int, false, false, null
  from (
    select ub_date, device_hash, min(created_at) as first_at, max(created_at) as last_at, count(*) as n
      from public.ubzamch_beta_events
     where device_hash ~ '^[A-Za-z0-9_-]{16,80}$'
     group by ub_date, device_hash
    union all
    select ub_date, device_hash, min(first_seen_at), max(last_seen_at), sum(ping_count)
      from public.ubzamch_zone_presence_seen
     where device_hash ~ '^[A-Za-z0-9_-]{16,80}$'
     group by ub_date, device_hash
    union all
    select (first_seen_at at time zone 'Asia/Ulaanbaatar')::date, device_hash, first_seen_at, first_seen_at, 1
      from public.ubzamch_active_sessions
    union all
    select last_seen_ub_date, device_hash, last_seen_at, last_seen_at, 1
      from public.ubzamch_active_sessions
  ) h
 group by h.ub_date, h.device_hash
on conflict (ub_date, device_hash) do nothing;

update public.ubzamch_device_days d
   set is_pwa = s.is_pwa, is_logged_in = s.is_logged_in, user_label = s.user_label
  from public.ubzamch_active_sessions s
 where s.device_hash = d.device_hash and d.ub_date = s.last_seen_ub_date;

-- Admin (PIN): daily active devices for the last p_days days, plus per-device retention.
--   days:    [{ub_date, active, new, returning, pwa}] for every day in range (zero days included)
--   devices: [{device: '••ab12', label, first_day, last_day, active_days, active_days_after_week1, active_last_7}]
--   summary: totals and week-1 retention (devices first seen ≥ 7 days ago that were active in the last 7 days)
create function public.ubzamch_admin_daily_active(p_pin text, p_days int)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  v_err text := public.ubzamch_admin_check(p_pin);
  v_days int := least(greatest(coalesce(p_days, 28), 1), 90);
  v_today date := (now() at time zone 'Asia/Ulaanbaatar')::date;
  v_from date;
begin
  if v_err is not null then
    return jsonb_build_object('ok', false, 'error', v_err);
  end if;
  v_from := v_today - (v_days - 1);
  return jsonb_build_object(
    'ok', true,
    'today', v_today,
    'days', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'ub_date', g.d,
               'active', coalesce(a.active, 0),
               'new', coalesce(a.new, 0),
               'returning', coalesce(a.active, 0) - coalesce(a.new, 0),
               'pwa', coalesce(a.pwa, 0)) order by g.d), '[]'::jsonb)
        from (select gs::date as d from generate_series(v_from::timestamp, v_today::timestamp, interval '1 day') as gs) g
        left join lateral (
          select count(*)::int as active,
                 count(*) filter (where f.first_day = dd.ub_date)::int as new,
                 count(*) filter (where dd.is_pwa)::int as pwa
            from public.ubzamch_device_days dd
            join (select device_hash, min(ub_date) as first_day from public.ubzamch_device_days group by device_hash) f
              on f.device_hash = dd.device_hash
           where dd.ub_date = g.d
        ) a on true
    ),
    'devices', (
      select coalesce(jsonb_agg(x order by x->>'last_day' desc, x->>'device'), '[]'::jsonb)
        from (
          select jsonb_build_object(
                   'device', '••' || right(dev.device_hash, 4),
                   'label', (array_agg(dev.user_label order by dev.ub_date desc) filter (where dev.user_label is not null))[1],
                   'first_day', min(dev.ub_date),
                   'last_day', max(dev.ub_date),
                   'active_days', count(*) filter (where dev.ub_date >= v_from)::int,
                   'active_days_after_week1', count(*) filter (where dev.ub_date >= min_all.first_day + 7)::int,
                   'active_last_7', count(*) filter (where dev.ub_date > v_today - 7)::int,
                   'pwa', bool_or(dev.is_pwa)) as x
            from public.ubzamch_device_days dev
            join (select device_hash, min(ub_date) as first_day from public.ubzamch_device_days group by device_hash) min_all
              on min_all.device_hash = dev.device_hash
           group by dev.device_hash, min_all.first_day
          having max(dev.ub_date) >= v_from
           order by max(dev.ub_date) desc, dev.device_hash
           limit 200
        ) t
    ),
    'summary', (
      select jsonb_build_object(
               'devices_total', count(*)::int,
               'active_today', count(*) filter (where last_day = v_today)::int,
               'active_7d', count(*) filter (where last_day > v_today - 7)::int,
               'eligible_week1', count(*) filter (where first_day <= v_today - 7)::int,
               'retained_week1', count(*) filter (where first_day <= v_today - 7 and last_day > v_today - 7)::int)
        from (select device_hash, min(ub_date) as first_day, max(ub_date) as last_day from public.ubzamch_device_days group by device_hash) s
    )
  );
end;
$$;

revoke all on function public.ubzamch_admin_daily_active(text, int) from public, anon, authenticated;
grant execute on function public.ubzamch_admin_daily_active(text, int) to anon, authenticated;

create function ubzamch_api.ubzamch_admin_daily_active(p_pin text, p_days int)
returns jsonb language sql stable set search_path = ''
as $$ select public.ubzamch_admin_daily_active(p_pin, p_days); $$;
revoke all on function ubzamch_api.ubzamch_admin_daily_active(text, int) from public, anon, authenticated;
grant execute on function ubzamch_api.ubzamch_admin_daily_active(text, int) to anon, authenticated;

notify pgrst, 'reload schema';
