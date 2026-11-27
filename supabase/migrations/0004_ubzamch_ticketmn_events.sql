-- UBZamch: live events synced from ticket.mn (plus manual admin events).
-- Only ubzamch_* objects are touched.

alter table public.ubzamch_events
  add column if not exists external_id text,
  add column if not exists starts_at timestamptz,
  add column if not exists duration_minutes int,
  add column if not exists category text,
  add column if not exists ticket_url text,
  add column if not exists is_active boolean not null default true,
  -- true when the venue could not be mapped and the pin sits on the city centre
  add column if not exists needs_review boolean not null default false,
  -- true once an admin has edited the row; the sync then stops overwriting it
  add column if not exists admin_edited boolean not null default false,
  add column if not exists updated_at timestamptz not null default now();

create unique index if not exists ubzamch_events_external_id_key
  on public.ubzamch_events (external_id) where external_id is not null;

alter policy "ubzamch_events: public read" on public.ubzamch_events
  using (is_active = true and ends_at > now() - interval '2 hours');

create table public.ubzamch_sync_logs (
  id uuid primary key default gen_random_uuid(),
  source text not null,
  status text not null check (status in ('ok', 'empty', 'error')),
  fetched_count int not null default 0,
  upserted_count int not null default 0,
  error_message text,
  ran_at timestamptz not null default now()
);
create index ubzamch_sync_logs_ran_at_idx on public.ubzamch_sync_logs (ran_at desc);
alter table public.ubzamch_sync_logs enable row level security;
revoke all on public.ubzamch_sync_logs from anon, authenticated;

-- SHA-256 (hex) of the sync secret the Vercel function sends. The secret itself
-- lives only in Vercel (CRON_SECRET); it is long and random, so a plain hash is enough.
alter table public.ubzamch_admin_secrets add column if not exists sync_secret_hash text;

create function public.ubzamch_event_json(e public.ubzamch_events)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', e.id, 'title', e.title, 'venue', e.venue, 'lat', e.lat, 'lng', e.lng,
    'crowd_estimate', e.crowd_estimate, 'starts_at', e.starts_at, 'ends_at', e.ends_at,
    'duration_minutes', e.duration_minutes, 'category', e.category, 'ticket_url', e.ticket_url,
    'source', e.source, 'is_demo', e.is_demo, 'is_active', e.is_active,
    'needs_review', e.needs_review, 'admin_edited', e.admin_edited, 'external_id', e.external_id
  );
$$;

create function public.ubzamch_admin_ping(p_admin_pin text)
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
  return jsonb_build_object('ok', true);
end;
$$;

create function public.ubzamch_admin_list_events(p_admin_pin text)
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
  return jsonb_build_object(
    'ok', true,
    'events', coalesce((
      select jsonb_agg(public.ubzamch_event_json(x) order by x.ends_at)
        from (select * from public.ubzamch_events
               where ends_at > now() - interval '6 hours'
               order by ends_at limit 300) x
    ), '[]'::jsonb),
    'logs', coalesce((
      select jsonb_agg(to_jsonb(l) order by l.ran_at desc)
        from (select * from public.ubzamch_sync_logs order by ran_at desc limit 5) l
    ), '[]'::jsonb)
  );
end;
$$;

create function public.ubzamch_admin_upsert_event(
  p_admin_pin text, p_event_id uuid, p_title text, p_venue text, p_lat float8, p_lng float8,
  p_starts_at timestamptz, p_duration_minutes int, p_crowd_estimate int,
  p_category text, p_ticket_url text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_err text := public.ubzamch_admin_check(p_admin_pin);
  v_title text := btrim(coalesce(p_title, ''));
  v_venue text := btrim(coalesce(p_venue, ''));
  v_row public.ubzamch_events;
begin
  if v_err is not null then
    return jsonb_build_object('ok', false, 'error', v_err);
  end if;
  if char_length(v_title) not between 2 and 160 then
    return jsonb_build_object('ok', false, 'error', 'Эвентийн нэрээ оруулна уу');
  end if;
  if char_length(v_venue) not between 2 and 120 then
    return jsonb_build_object('ok', false, 'error', 'Болох газраа оруулна уу');
  end if;
  if p_lat is null or p_lng is null
     or p_lat not between 47.4 and 48.3 or p_lng not between 106.2 and 107.7 then
    return jsonb_build_object('ok', false, 'error', 'Координат Улаанбаатарын бүсээс гадна байна');
  end if;
  if p_starts_at is null then
    return jsonb_build_object('ok', false, 'error', 'Эхлэх огноо, цагаа оруулна уу');
  end if;
  if p_duration_minutes is null or p_duration_minutes not between 15 and 1440 then
    return jsonb_build_object('ok', false, 'error', 'Үргэлжлэх хугацаа 15 минутаас 24 цагийн хооронд байна');
  end if;
  if p_crowd_estimate is not null and p_crowd_estimate not between 0 and 200000 then
    return jsonb_build_object('ok', false, 'error', 'Хүний тоо буруу байна');
  end if;

  if p_event_id is null then
    insert into public.ubzamch_events
      (title, venue, lat, lng, crowd_estimate, starts_at, duration_minutes, ends_at,
       category, ticket_url, source, is_demo, admin_edited)
    values
      (v_title, v_venue, p_lat, p_lng, p_crowd_estimate, p_starts_at, p_duration_minutes,
       p_starts_at + make_interval(mins => p_duration_minutes),
       nullif(btrim(coalesce(p_category, '')), ''), nullif(btrim(coalesce(p_ticket_url, '')), ''),
       'manual', false, true)
    returning * into v_row;
  else
    update public.ubzamch_events
       set title = v_title, venue = v_venue, lat = p_lat, lng = p_lng,
           crowd_estimate = p_crowd_estimate, starts_at = p_starts_at,
           duration_minutes = p_duration_minutes,
           ends_at = p_starts_at + make_interval(mins => p_duration_minutes),
           category = nullif(btrim(coalesce(p_category, '')), ''),
           ticket_url = coalesce(nullif(btrim(coalesce(p_ticket_url, '')), ''), ticket_url),
           is_demo = false, needs_review = false, admin_edited = true, updated_at = now()
     where id = p_event_id
    returning * into v_row;
    if not found then
      return jsonb_build_object('ok', false, 'error', 'Эвент олдсонгүй');
    end if;
  end if;

  return jsonb_build_object('ok', true, 'event', public.ubzamch_event_json(v_row));
end;
$$;

create function public.ubzamch_admin_toggle_event(p_admin_pin text, p_event_id uuid, p_is_active boolean)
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
  update public.ubzamch_events
     set is_active = coalesce(p_is_active, false), updated_at = now()
   where id = p_event_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Эвент олдсонгүй');
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- Called only by the Vercel sync function. Upserts by external_id and writes a log row.
-- Rows an admin has edited or hidden keep their edits / hidden state.
create function public.ubzamch_sync_events(
  p_secret text, p_source text, p_events jsonb, p_fetched int, p_error text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hash text;
  ev jsonb;
  v_n int := 0;
  v_skipped int := 0;
  v_rc int;
  v_starts timestamptz;
  v_dur int;
  v_status text;
begin
  select sync_secret_hash into v_hash from public.ubzamch_admin_secrets where id = 1;
  if v_hash is null or p_secret is null
     or v_hash <> encode(extensions.digest(p_secret, 'sha256'), 'hex') then
    raise exception 'unauthorized';
  end if;

  if jsonb_typeof(p_events) = 'array' then
    for ev in select * from jsonb_array_elements(p_events) limit 300 loop
      begin
        v_starts := (ev->>'starts_at')::timestamptz;
        v_dur := (ev->>'duration_minutes')::int;
        if coalesce(ev->>'external_id', '') = '' or coalesce(btrim(ev->>'title'), '') = ''
           or v_starts is null or v_dur is null or v_dur not between 15 and 1440 then
          v_skipped := v_skipped + 1;
          continue;
        end if;

        insert into public.ubzamch_events
          (external_id, title, venue, lat, lng, crowd_estimate, starts_at, duration_minutes, ends_at,
           category, ticket_url, source, is_demo, needs_review)
        values
          (ev->>'external_id', left(btrim(ev->>'title'), 160),
           left(coalesce(nullif(btrim(ev->>'venue'), ''), 'Тодорхойгүй'), 120),
           (ev->>'lat')::float8, (ev->>'lng')::float8, (ev->>'crowd_estimate')::int,
           v_starts, v_dur, v_starts + make_interval(mins => v_dur),
           nullif(ev->>'category', ''), nullif(ev->>'ticket_url', ''),
           coalesce(p_source, 'ticket.mn'), false, coalesce((ev->>'needs_review')::boolean, false))
        on conflict (external_id) where external_id is not null do update
          set title = excluded.title, venue = excluded.venue, lat = excluded.lat, lng = excluded.lng,
              crowd_estimate = excluded.crowd_estimate, starts_at = excluded.starts_at,
              duration_minutes = excluded.duration_minutes, ends_at = excluded.ends_at,
              category = excluded.category, ticket_url = excluded.ticket_url,
              needs_review = excluded.needs_review, updated_at = now()
          where not public.ubzamch_events.admin_edited;
        get diagnostics v_rc = row_count;
        v_n := v_n + v_rc;
      exception when others then
        v_skipped := v_skipped + 1;
      end;
    end loop;
  end if;

  v_status := case
    when v_n > 0 then 'ok'
    when p_error is not null then 'error'
    else 'empty'
  end;

  insert into public.ubzamch_sync_logs (source, status, fetched_count, upserted_count, error_message)
  values (coalesce(p_source, 'ticket.mn'), v_status, coalesce(p_fetched, 0), v_n,
          left(nullif(concat_ws(' | ', p_error,
            case when v_skipped > 0 then format('%s мөр алгассан', v_skipped) end), ''), 2000));

  return jsonb_build_object('ok', true, 'status', v_status, 'upserted', v_n, 'skipped', v_skipped);
end;
$$;

revoke all on function
  public.ubzamch_event_json(public.ubzamch_events),
  public.ubzamch_admin_ping(text),
  public.ubzamch_admin_list_events(text),
  public.ubzamch_admin_upsert_event(text, uuid, text, text, float8, float8, timestamptz, int, int, text, text),
  public.ubzamch_admin_toggle_event(text, uuid, boolean),
  public.ubzamch_sync_events(text, text, jsonb, int, text)
from public, anon, authenticated;

grant execute on function
  public.ubzamch_admin_ping(text),
  public.ubzamch_admin_list_events(text),
  public.ubzamch_admin_upsert_event(text, uuid, text, text, float8, float8, timestamptz, int, int, text, text),
  public.ubzamch_admin_toggle_event(text, uuid, boolean),
  public.ubzamch_sync_events(text, text, jsonb, int, text)
to anon, authenticated;

-- The sync secret hash is NOT set here (this file is in git). Set it with:
--   update public.ubzamch_admin_secrets
--      set sync_secret_hash = encode(extensions.digest('<CRON_SECRET>', 'sha256'), 'hex') where id = 1;
