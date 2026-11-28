-- UBZamch: sync v2 — after a good run, hide auto-synced rows that are no longer in the source.
-- Rows an admin edited or created are never touched. Rows the sync hid come back automatically
-- if they reappear; rows an admin hid stay hidden.

alter table public.ubzamch_events
  add column if not exists sync_hidden boolean not null default false;

create function public.ubzamch_sync_events_v2(
  p_secret text, p_source text, p_events jsonb, p_fetched int, p_error text, p_replace boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hash text;
  v_source text := coalesce(p_source, 'ticket.mn');
  ev jsonb;
  v_ids text[] := '{}';
  v_n int := 0;
  v_skipped int := 0;
  v_hidden int := 0;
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
    for ev in select * from jsonb_array_elements(p_events) limit 600 loop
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
           v_source, false, coalesce((ev->>'needs_review')::boolean, false))
        on conflict (external_id) where external_id is not null do update
          set title = excluded.title, venue = excluded.venue, lat = excluded.lat, lng = excluded.lng,
              crowd_estimate = excluded.crowd_estimate, starts_at = excluded.starts_at,
              duration_minutes = excluded.duration_minutes, ends_at = excluded.ends_at,
              category = excluded.category, ticket_url = excluded.ticket_url,
              needs_review = excluded.needs_review, updated_at = now(),
              -- back in the source: undo a hide the sync itself did (an admin's hide stays)
              is_active = public.ubzamch_events.is_active or public.ubzamch_events.sync_hidden,
              sync_hidden = false
          where not public.ubzamch_events.admin_edited;
        get diagnostics v_rc = row_count;
        v_n := v_n + v_rc;
        -- still listed in the source, even if an admin edit meant nothing was written
        v_ids := v_ids || (ev->>'external_id');
      exception when others then
        v_skipped := v_skipped + 1;
      end;
    end loop;
  end if;

  -- Only replace when the run looks healthy; a broken or near-empty response must not wipe the list.
  if coalesce(p_replace, false) and coalesce(array_length(v_ids, 1), 0) >= 5 then
    update public.ubzamch_events
       set is_active = false, sync_hidden = true, updated_at = now()
     where source = v_source
       and not admin_edited
       and is_active
       and external_id is not null
       and not (external_id = any (v_ids));
    get diagnostics v_hidden = row_count;
  end if;

  v_status := case
    when coalesce(array_length(v_ids, 1), 0) > 0 then 'ok'
    when p_error is not null then 'error'
    else 'empty'
  end;

  insert into public.ubzamch_sync_logs (source, status, fetched_count, upserted_count, error_message)
  values (v_source, v_status, coalesce(p_fetched, 0), v_n,
          left(nullif(concat_ws(' | ', p_error,
            case when v_hidden > 0 then format('%s хуучирсан мөр нуусан', v_hidden) end,
            case when v_skipped > 0 then format('%s мөр алгассан', v_skipped) end), ''), 4000));

  return jsonb_build_object('ok', true, 'status', v_status, 'upserted', v_n,
                            'skipped', v_skipped, 'deactivated', v_hidden);
end;
$$;

create function ubzamch_api.ubzamch_sync_events_v2(
  p_secret text, p_source text, p_events jsonb, p_fetched int, p_error text, p_replace boolean
)
returns jsonb language sql set search_path = ''
as $$ select public.ubzamch_sync_events_v2(p_secret, p_source, p_events, p_fetched, p_error, p_replace); $$;

revoke all on function
  public.ubzamch_sync_events_v2(text, text, jsonb, int, text, boolean),
  ubzamch_api.ubzamch_sync_events_v2(text, text, jsonb, int, text, boolean)
from public, anon, authenticated;

grant execute on function
  public.ubzamch_sync_events_v2(text, text, jsonb, int, text, boolean),
  ubzamch_api.ubzamch_sync_events_v2(text, text, jsonb, int, text, boolean)
to anon, authenticated;

notify pgrst, 'reload schema';
