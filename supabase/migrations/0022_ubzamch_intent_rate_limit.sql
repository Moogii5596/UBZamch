-- TaxiUrtuu phase 3b: per-device rate limit on "Очих" intents.
-- At most 10 intent CHANGES per device in any rolling hour. A change is: a first intent, a different target,
-- or re-activating an expired intent. Re-tapping the target the device is already heading to only refreshes
-- the 30-minute expiry and is not counted. Over the limit the existing intent is kept unchanged and the RPC
-- returns ok=false, rate_limited=true with a plain message. Limited per device_hash only — never by IP
-- (Mongolian mobile carriers put many users behind one address).
-- The timestamps live on the device's single row (array of at most 10), so the table stays one row per device.
-- Only CREATE / ALTER / INSERT / UPDATE; no DELETE.

alter table public.ubzamch_driver_intents
  add column if not exists recent_changes timestamptz[] not null default '{}'
    check (cardinality(recent_changes) <= 10);

create or replace function public.ubzamch_set_intent(p_target_id text, p_device_hash text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_target text := btrim(coalesce(p_target_id, ''));
  v_limit constant int := 10;
  v_row public.ubzamch_driver_intents;
  v_recent timestamptz[];
  v_change boolean;
  v_count int;
begin
  if coalesce(p_device_hash, '') !~ '^[A-Za-z0-9_-]{16,64}$' then
    return jsonb_build_object('ok', false, 'error', 'Төхөөрөмжийн дугаар буруу байна');
  end if;
  if char_length(v_target) not between 3 and 200 then
    return jsonb_build_object('ok', false, 'error', 'Цэг тодорхойгүй байна');
  end if;

  select * into v_row from public.ubzamch_driver_intents where device_hash = p_device_hash for update;
  -- Changes within the last hour, oldest first.
  v_recent := coalesce(array(
    select t from unnest(v_row.recent_changes) as t where t > now() - interval '1 hour' order by t
  ), '{}');
  v_change := v_row.device_hash is null or v_row.target_id <> v_target or v_row.expires_at <= now();

  if v_change and cardinality(v_recent) >= v_limit then
    return jsonb_build_object(
      'ok', false,
      'rate_limited', true,
      'error', 'Нэг цагт 10-аас олон удаа цэг сольсон тул өмнөх сонголт хэвээр үлдлээ.',
      'retry_after_sec', greatest(1, ceil(extract(epoch from (v_recent[1] + interval '1 hour' - now())))::int)
    );
  end if;
  if v_change then
    v_recent := v_recent || now();
  end if;

  insert into public.ubzamch_driver_intents (device_hash, target_id, created_at, expires_at, recent_changes)
  values (p_device_hash, v_target, now(), now() + interval '30 minutes', v_recent)
  on conflict (device_hash) do update
    set target_id = excluded.target_id, created_at = excluded.created_at, expires_at = excluded.expires_at,
        recent_changes = excluded.recent_changes;

  select count(*) into v_count from public.ubzamch_driver_intents
   where target_id = v_target and expires_at > now();
  return jsonb_build_object('ok', true, 'target_id', v_target, 'count', v_count);
end;
$$;

-- Grants are kept by CREATE OR REPLACE; restated so the file reads on its own.
revoke all on function public.ubzamch_set_intent(text, text) from public, anon, authenticated;
grant execute on function public.ubzamch_set_intent(text, text) to anon, authenticated;

notify pgrst, 'reload schema';
