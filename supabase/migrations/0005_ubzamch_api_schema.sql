-- UBZamch: dedicated API schema.
-- The project's Data API exposes no schemas, so nothing in `public` is reachable over REST.
-- Rather than exposing all of `public` (shared with another app), only `ubzamch_api` is meant
-- to be exposed. It holds no data: just views over the four readable ubzamch_* tables and thin
-- wrappers around the ubzamch_* RPCs. All rules still live in the public.* objects.
-- After applying: Supabase dashboard > Project Settings > Data API > Exposed schemas > add `ubzamch_api`.

create schema if not exists ubzamch_api;
grant usage on schema ubzamch_api to anon, authenticated;

-- security_invoker: the caller's own grants and the RLS policies on the public tables apply.
create view ubzamch_api.ubzamch_reports with (security_invoker = true) as
  select id, category, title, note, lat, lng, confirmations, created_at, expires_at from public.ubzamch_reports;
create view ubzamch_api.ubzamch_events with (security_invoker = true) as
  select id, title, venue, lat, lng, crowd_estimate, starts_at, ends_at, duration_minutes, category,
         ticket_url, source, is_demo, is_active
    from public.ubzamch_events;
create view ubzamch_api.ubzamch_pickups with (security_invoker = true) as
  select * from public.ubzamch_pickups;
create view ubzamch_api.ubzamch_messages with (security_invoker = true) as
  select * from public.ubzamch_messages;

revoke all on all tables in schema ubzamch_api from anon, authenticated;
grant select on ubzamch_api.ubzamch_reports, ubzamch_api.ubzamch_events,
                ubzamch_api.ubzamch_pickups, ubzamch_api.ubzamch_messages to anon, authenticated;
grant insert (category, title, note, lat, lng) on ubzamch_api.ubzamch_reports to anon, authenticated;

create function ubzamch_api.ubzamch_confirm_report(report_id uuid)
returns int language sql set search_path = ''
as $$ select public.ubzamch_confirm_report(report_id); $$;

create function ubzamch_api.ubzamch_auth_upsert(p_phone text, p_pin text, p_full_name text)
returns jsonb language sql set search_path = ''
as $$ select public.ubzamch_auth_upsert(p_phone, p_pin, p_full_name); $$;

create function ubzamch_api.ubzamch_my_state(p_token uuid)
returns jsonb language sql set search_path = ''
as $$ select public.ubzamch_my_state(p_token); $$;

create function ubzamch_api.ubzamch_apply_driver(p_token uuid, p_full_name text, p_car_model text, p_car_color text, p_plate text)
returns jsonb language sql set search_path = ''
as $$ select public.ubzamch_apply_driver(p_token, p_full_name, p_car_model, p_car_color, p_plate); $$;

create function ubzamch_api.ubzamch_create_team(p_token uuid, p_name text)
returns jsonb language sql set search_path = ''
as $$ select public.ubzamch_create_team(p_token, p_name); $$;

create function ubzamch_api.ubzamch_join_team(p_token uuid, p_join_code text)
returns jsonb language sql set search_path = ''
as $$ select public.ubzamch_join_team(p_token, p_join_code); $$;

create function ubzamch_api.ubzamch_leave_team(p_token uuid, p_team_id uuid)
returns jsonb language sql set search_path = ''
as $$ select public.ubzamch_leave_team(p_token, p_team_id); $$;

create function ubzamch_api.ubzamch_create_pickup(p_token uuid, p_tier text, p_scope text, p_team_id uuid, p_pickup_label text, p_lat float8, p_lng float8, p_dropoff_label text, p_note text)
returns jsonb language sql set search_path = ''
as $$ select public.ubzamch_create_pickup(p_token, p_tier, p_scope, p_team_id, p_pickup_label, p_lat, p_lng, p_dropoff_label, p_note); $$;

create function ubzamch_api.ubzamch_escalate_pickup_to_public(p_token uuid, p_pickup_id uuid)
returns jsonb language sql set search_path = ''
as $$ select public.ubzamch_escalate_pickup_to_public(p_token, p_pickup_id); $$;

create function ubzamch_api.ubzamch_accept_pickup(p_token uuid, p_pickup_id uuid)
returns jsonb language sql set search_path = ''
as $$ select public.ubzamch_accept_pickup(p_token, p_pickup_id); $$;

create function ubzamch_api.ubzamch_update_pickup_status(p_token uuid, p_pickup_id uuid, p_new_status text)
returns jsonb language sql set search_path = ''
as $$ select public.ubzamch_update_pickup_status(p_token, p_pickup_id, p_new_status); $$;

create function ubzamch_api.ubzamch_list_pickups(p_token uuid default null)
returns jsonb language sql set search_path = ''
as $$ select public.ubzamch_list_pickups(p_token); $$;

create function ubzamch_api.ubzamch_send_message(p_token uuid, p_scope text, p_team_id uuid, p_body text)
returns jsonb language sql set search_path = ''
as $$ select public.ubzamch_send_message(p_token, p_scope, p_team_id, p_body); $$;

create function ubzamch_api.ubzamch_list_messages(p_token uuid, p_scope text, p_team_id uuid)
returns jsonb language sql set search_path = ''
as $$ select public.ubzamch_list_messages(p_token, p_scope, p_team_id); $$;

create function ubzamch_api.ubzamch_admin_list_drivers(p_admin_pin text)
returns jsonb language sql set search_path = ''
as $$ select public.ubzamch_admin_list_drivers(p_admin_pin); $$;

create function ubzamch_api.ubzamch_admin_set_driver_status(p_admin_pin text, p_profile_id uuid, p_status text)
returns jsonb language sql set search_path = ''
as $$ select public.ubzamch_admin_set_driver_status(p_admin_pin, p_profile_id, p_status); $$;

create function ubzamch_api.ubzamch_admin_ping(p_admin_pin text)
returns jsonb language sql set search_path = ''
as $$ select public.ubzamch_admin_ping(p_admin_pin); $$;

create function ubzamch_api.ubzamch_admin_list_events(p_admin_pin text)
returns jsonb language sql set search_path = ''
as $$ select public.ubzamch_admin_list_events(p_admin_pin); $$;

create function ubzamch_api.ubzamch_admin_upsert_event(p_admin_pin text, p_event_id uuid, p_title text, p_venue text, p_lat float8, p_lng float8, p_starts_at timestamptz, p_duration_minutes int, p_crowd_estimate int, p_category text, p_ticket_url text)
returns jsonb language sql set search_path = ''
as $$ select public.ubzamch_admin_upsert_event(p_admin_pin, p_event_id, p_title, p_venue, p_lat, p_lng, p_starts_at, p_duration_minutes, p_crowd_estimate, p_category, p_ticket_url); $$;

create function ubzamch_api.ubzamch_admin_toggle_event(p_admin_pin text, p_event_id uuid, p_is_active boolean)
returns jsonb language sql set search_path = ''
as $$ select public.ubzamch_admin_toggle_event(p_admin_pin, p_event_id, p_is_active); $$;

create function ubzamch_api.ubzamch_sync_events(p_secret text, p_source text, p_events jsonb, p_fetched int, p_error text)
returns jsonb language sql set search_path = ''
as $$ select public.ubzamch_sync_events(p_secret, p_source, p_events, p_fetched, p_error); $$;

revoke all on function
  ubzamch_api.ubzamch_confirm_report(uuid),
  ubzamch_api.ubzamch_auth_upsert(text, text, text),
  ubzamch_api.ubzamch_my_state(uuid),
  ubzamch_api.ubzamch_apply_driver(uuid, text, text, text, text),
  ubzamch_api.ubzamch_create_team(uuid, text),
  ubzamch_api.ubzamch_join_team(uuid, text),
  ubzamch_api.ubzamch_leave_team(uuid, uuid),
  ubzamch_api.ubzamch_create_pickup(uuid, text, text, uuid, text, float8, float8, text, text),
  ubzamch_api.ubzamch_escalate_pickup_to_public(uuid, uuid),
  ubzamch_api.ubzamch_accept_pickup(uuid, uuid),
  ubzamch_api.ubzamch_update_pickup_status(uuid, uuid, text),
  ubzamch_api.ubzamch_list_pickups(uuid),
  ubzamch_api.ubzamch_send_message(uuid, text, uuid, text),
  ubzamch_api.ubzamch_list_messages(uuid, text, uuid),
  ubzamch_api.ubzamch_admin_list_drivers(text),
  ubzamch_api.ubzamch_admin_set_driver_status(text, uuid, text),
  ubzamch_api.ubzamch_admin_ping(text),
  ubzamch_api.ubzamch_admin_list_events(text),
  ubzamch_api.ubzamch_admin_upsert_event(text, uuid, text, text, float8, float8, timestamptz, int, int, text, text),
  ubzamch_api.ubzamch_admin_toggle_event(text, uuid, boolean),
  ubzamch_api.ubzamch_sync_events(text, text, jsonb, int, text)
from public, anon, authenticated;

grant execute on function
  ubzamch_api.ubzamch_confirm_report(uuid),
  ubzamch_api.ubzamch_auth_upsert(text, text, text),
  ubzamch_api.ubzamch_my_state(uuid),
  ubzamch_api.ubzamch_apply_driver(uuid, text, text, text, text),
  ubzamch_api.ubzamch_create_team(uuid, text),
  ubzamch_api.ubzamch_join_team(uuid, text),
  ubzamch_api.ubzamch_leave_team(uuid, uuid),
  ubzamch_api.ubzamch_create_pickup(uuid, text, text, uuid, text, float8, float8, text, text),
  ubzamch_api.ubzamch_escalate_pickup_to_public(uuid, uuid),
  ubzamch_api.ubzamch_accept_pickup(uuid, uuid),
  ubzamch_api.ubzamch_update_pickup_status(uuid, uuid, text),
  ubzamch_api.ubzamch_list_pickups(uuid),
  ubzamch_api.ubzamch_send_message(uuid, text, uuid, text),
  ubzamch_api.ubzamch_list_messages(uuid, text, uuid),
  ubzamch_api.ubzamch_admin_list_drivers(text),
  ubzamch_api.ubzamch_admin_set_driver_status(text, uuid, text),
  ubzamch_api.ubzamch_admin_ping(text),
  ubzamch_api.ubzamch_admin_list_events(text),
  ubzamch_api.ubzamch_admin_upsert_event(text, uuid, text, text, float8, float8, timestamptz, int, int, text, text),
  ubzamch_api.ubzamch_admin_toggle_event(text, uuid, boolean),
  ubzamch_api.ubzamch_sync_events(text, text, jsonb, int, text)
to anon, authenticated;

notify pgrst, 'reload schema';
