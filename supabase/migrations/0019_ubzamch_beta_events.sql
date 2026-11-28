-- TaxiUrtuu closed beta: privacy-safe behaviour events (which button / filter / pin was tapped, session length).
-- No coordinates, phone numbers or amounts are ever stored. The app sends events only after the driver accepts
-- the beta consent screen, and never from /admin. Rows are readable only through the admin-PIN RPC.
-- CREATE only; nothing is deleted. Only ubzamch_ objects are touched.

create table public.ubzamch_beta_events (
  id bigserial primary key,
  device_hash text not null check (device_hash ~ '^[A-Za-z0-9_-]{16,64}$'),
  user_label text check (user_label is null or char_length(user_label) <= 40),
  event_name text not null check (event_name in (
    'session_start', 'session_end', 'tab_view', 'filter_click', 'pin_open', 'navigate_click',
    'heatmap_toggle', 'report_open', 'report_submit', 'verify_click', 'shift_action')),
  -- tab name, filter id, venue / spot name, 'on' / 'off'
  target_id text check (target_id is null or char_length(target_id) <= 80),
  -- 'cinema', 'event', 'hub', '24h', 'demand' …
  target_category text check (target_category is null or char_length(target_category) <= 40),
  -- session_end only
  duration_sec integer check (duration_sec is null or duration_sec between 1 and 14400),
  ub_date date not null default ((now() at time zone 'Asia/Ulaanbaatar')::date),
  ub_hour smallint not null default (extract(hour from (now() at time zone 'Asia/Ulaanbaatar'))::smallint),
  created_at timestamptz not null default now()
);
create index ubzamch_beta_events_date_event_idx on public.ubzamch_beta_events (ub_date desc, event_name);
create index ubzamch_beta_events_device_idx on public.ubzamch_beta_events (device_hash, created_at desc);

-- RLS on, no policies, no grants: only the SECURITY DEFINER RPCs below touch the table.
alter table public.ubzamch_beta_events enable row level security;
revoke all on public.ubzamch_beta_events from anon, authenticated;
revoke all on sequence public.ubzamch_beta_events_id_seq from anon, authenticated;

-- a) The app sends a small batch of events. Unknown event names are skipped, strings are truncated,
--    at most 20 rows per call and 3000 rows per device per 24 h.
create function public.ubzamch_track_events(p_device_hash text, p_user_label text, p_events jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_inserted integer := 0;
begin
  if coalesce(p_device_hash, '') !~ '^[A-Za-z0-9_-]{16,64}$' then
    return jsonb_build_object('ok', false, 'error', 'device');
  end if;
  if p_events is null or jsonb_typeof(p_events) <> 'array' then
    return jsonb_build_object('ok', false, 'error', 'events');
  end if;
  if (select count(*) from public.ubzamch_beta_events
       where device_hash = p_device_hash and created_at > now() - interval '24 hours') >= 3000 then
    return jsonb_build_object('ok', true, 'inserted', 0, 'throttled', true);
  end if;

  insert into public.ubzamch_beta_events (device_hash, user_label, event_name, target_id, target_category, duration_sec)
  select
    p_device_hash,
    nullif(left(btrim(coalesce(p_user_label, '')), 40), ''),
    e.item ->> 'event_name',
    nullif(left(btrim(coalesce(e.item ->> 'target_id', '')), 80), ''),
    nullif(left(btrim(coalesce(e.item ->> 'target_category', '')), 40), ''),
    case
      when e.item ->> 'event_name' = 'session_end' and jsonb_typeof(e.item -> 'duration_sec') = 'number'
        then least(14400, greatest(1, round((e.item ->> 'duration_sec')::numeric)))::integer
      else null
    end
  from jsonb_array_elements(p_events) with ordinality as e(item, pos)
  where e.pos <= 20
    and jsonb_typeof(e.item) = 'object'
    and e.item ->> 'event_name' in (
      'session_start', 'session_end', 'tab_view', 'filter_click', 'pin_open', 'navigate_click',
      'heatmap_toggle', 'report_open', 'report_submit', 'verify_click', 'shift_action');
  get diagnostics v_inserted = row_count;
  return jsonb_build_object('ok', true, 'inserted', v_inserted);
end;
$$;

-- b) Admin: how the beta testers use the app over the last p_days Ulaanbaatar days (1 = today).
create function public.ubzamch_admin_behavior_stats(p_pin text, p_days integer default 7)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_err text := public.ubzamch_admin_check(p_pin);
  v_days integer := least(90, greatest(1, coalesce(p_days, 7)));
  v_from date := (now() at time zone 'Asia/Ulaanbaatar')::date - (least(90, greatest(1, coalesce(p_days, 7))) - 1);
  v_summary jsonb;
  v_filters jsonb;
  v_pins jsonb;
  v_tabs jsonb;
  v_testers jsonb;
  v_feed jsonb;
begin
  if v_err is not null then
    return jsonb_build_object('ok', false, 'error', v_err);
  end if;

  select jsonb_build_object(
    'total_sessions', count(*) filter (where event_name = 'session_start'),
    'avg_session_sec', coalesce(round(avg(duration_sec) filter (where event_name = 'session_end')), 0),
    'total_pin_opens', count(*) filter (where event_name = 'pin_open'),
    'total_navigate_clicks', count(*) filter (where event_name = 'navigate_click'),
    'pin_to_nav_rate_pct', coalesce(round(100.0 * count(*) filter (where event_name = 'navigate_click')
                                           / nullif(count(*) filter (where event_name = 'pin_open'), 0)), 0),
    'total_reports_opened', count(*) filter (where event_name = 'report_open'),
    'total_reports_submitted', count(*) filter (where event_name = 'report_submit'),
    'heatmap_off_count', count(*) filter (where event_name = 'heatmap_toggle' and target_id = 'off'),
    'heatmap_on_count', count(*) filter (where event_name = 'heatmap_toggle' and target_id = 'on'),
    'active_devices', count(distinct device_hash)
  ) into v_summary
  from public.ubzamch_beta_events where ub_date >= v_from;

  select coalesce(jsonb_agg(jsonb_build_object('filter_id', f.target_id, 'clicks', f.clicks, 'unique_devices', f.devices)
                            order by f.clicks desc, f.target_id), '[]'::jsonb) into v_filters
  from (
    select target_id, count(*) as clicks, count(distinct device_hash) as devices
      from public.ubzamch_beta_events
     where ub_date >= v_from and event_name = 'filter_click' and target_id is not null
     group by target_id
  ) f;

  select coalesce(jsonb_agg(jsonb_build_object('target_id', p.target_id, 'target_category', p.target_category,
                                               'opens', p.opens, 'navigate_clicks', p.navs)
                            order by p.opens desc, p.navs desc, p.target_id), '[]'::jsonb) into v_pins
  from (
    select target_id, max(target_category) as target_category,
           count(*) filter (where event_name = 'pin_open') as opens,
           count(*) filter (where event_name = 'navigate_click') as navs
      from public.ubzamch_beta_events
     where ub_date >= v_from and event_name in ('pin_open', 'navigate_click') and target_id is not null
     group by target_id
     order by count(*) filter (where event_name = 'pin_open') desc, count(*) filter (where event_name = 'navigate_click') desc, target_id
     limit 15
  ) p;

  select coalesce(jsonb_object_agg(t.target_id, t.views), '{}'::jsonb) into v_tabs
  from (
    select target_id, count(*) as views
      from public.ubzamch_beta_events
     where ub_date >= v_from and event_name = 'tab_view' and target_id is not null
     group by target_id
  ) t;

  select coalesce(jsonb_agg(jsonb_build_object(
           'device_suffix', right(d.device_hash, 4), 'user_label', d.user_label, 'active_days', d.active_days,
           'sessions', d.sessions, 'avg_session_sec', d.avg_session_sec, 'navigate_clicks', d.navs,
           'pin_opens', d.pin_opens, 'reports_submitted', d.reports, 'top_filter', d.top_filter, 'last_seen_at', d.last_seen_at)
           order by d.sessions desc, d.last_seen_at desc), '[]'::jsonb) into v_testers
  from (
    select device_hash,
           (array_agg(user_label order by created_at desc) filter (where user_label is not null))[1] as user_label,
           count(distinct ub_date) as active_days,
           count(*) filter (where event_name = 'session_start') as sessions,
           coalesce(round(avg(duration_sec) filter (where event_name = 'session_end')), 0) as avg_session_sec,
           count(*) filter (where event_name = 'navigate_click') as navs,
           count(*) filter (where event_name = 'pin_open') as pin_opens,
           count(*) filter (where event_name = 'report_submit') as reports,
           mode() within group (order by target_id) filter (where event_name = 'filter_click' and target_id is not null) as top_filter,
           max(created_at) as last_seen_at
      from public.ubzamch_beta_events
     where ub_date >= v_from
     group by device_hash
  ) d;

  select coalesce(jsonb_agg(jsonb_build_object(
           'device_suffix', right(r.device_hash, 4), 'user_label', r.user_label, 'event_name', r.event_name,
           'target_id', r.target_id, 'target_category', r.target_category, 'duration_sec', r.duration_sec,
           'created_at', r.created_at) order by r.created_at desc, r.id desc), '[]'::jsonb) into v_feed
  from (
    select * from public.ubzamch_beta_events where ub_date >= v_from order by created_at desc, id desc limit 40
  ) r;

  return jsonb_build_object('ok', true, 'days', v_days, 'summary', v_summary, 'top_filters', v_filters, 'top_pins', v_pins,
                            'tab_usage', v_tabs, 'tester_scorecards', v_testers, 'recent_feed', v_feed);
end;
$$;

revoke all on function
  public.ubzamch_track_events(text, text, jsonb),
  public.ubzamch_admin_behavior_stats(text, integer)
from public, anon, authenticated;
grant execute on function
  public.ubzamch_track_events(text, text, jsonb),
  public.ubzamch_admin_behavior_stats(text, integer)
to anon, authenticated;

-- Data API surface (the project exposes only the ubzamch_api schema).
create function ubzamch_api.ubzamch_track_events(p_device_hash text, p_user_label text, p_events jsonb)
returns jsonb language sql set search_path = ''
as $$ select public.ubzamch_track_events(p_device_hash, p_user_label, p_events); $$;

create function ubzamch_api.ubzamch_admin_behavior_stats(p_pin text, p_days integer default 7)
returns jsonb language sql set search_path = ''
as $$ select public.ubzamch_admin_behavior_stats(p_pin, p_days); $$;

revoke all on function
  ubzamch_api.ubzamch_track_events(text, text, jsonb),
  ubzamch_api.ubzamch_admin_behavior_stats(text, integer)
from public, anon, authenticated;
grant execute on function
  ubzamch_api.ubzamch_track_events(text, text, jsonb),
  ubzamch_api.ubzamch_admin_behavior_stats(text, integer)
to anon, authenticated;

notify pgrst, 'reload schema';
