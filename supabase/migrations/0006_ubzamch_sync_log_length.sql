-- Sync diagnostics can be up to ~2500 characters; store up to 4000 instead of 2000.
-- Only the length limit changes; signature, grants and logic are identical to 0004.

create or replace function public.ubzamch_sync_events(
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
            case when v_skipped > 0 then format('%s мөр алгассан', v_skipped) end), ''), 4000));

  return jsonb_build_object('ok', true, 'status', v_status, 'upserted', v_n, 'skipped', v_skipped);
end;
$$;
