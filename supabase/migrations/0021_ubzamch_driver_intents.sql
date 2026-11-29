-- TaxiUrtuu phase 3: "Хэдэн жолооч явж байна" — drivers heading to a place.
-- When a driver taps "Очих" the app records an intent: device_hash, target_id, created_at, expires_at (+30 min).
-- ONE ROW PER DEVICE (device_hash is the primary key): a new "Очих" upserts over the previous one, so tapping
-- another target replaces the earlier intent and the table never grows beyond the number of devices.
-- Only rows with expires_at > now() count. RLS is on with NO policies and NO grants: clients cannot read the
-- table at all. Counts come only from a SECURITY DEFINER RPC that returns aggregate numbers per target —
-- never device hashes, never locations. Only CREATE / ALTER / INSERT / UPDATE; no DELETE.

create table public.ubzamch_driver_intents (
  device_hash text primary key check (device_hash ~ '^[A-Za-z0-9_-]{16,64}$'),
  -- Radar target id: venue landmark, 'hub:…', 'zone:…' or 'sig:<uuid>' (flights use 'hub:airport')
  target_id text not null check (char_length(target_id) between 3 and 200),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 minutes',
  check (expires_at > created_at)
);
create index ubzamch_driver_intents_target_idx on public.ubzamch_driver_intents (target_id, expires_at);

alter table public.ubzamch_driver_intents enable row level security;
revoke all on public.ubzamch_driver_intents from public, anon, authenticated;

-- "Очих": record / replace this device's intent. Returns the live count for that target (aggregate only).
create function public.ubzamch_set_intent(p_target_id text, p_device_hash text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_target text := btrim(coalesce(p_target_id, ''));
  v_count int;
begin
  if coalesce(p_device_hash, '') !~ '^[A-Za-z0-9_-]{16,64}$' then
    return jsonb_build_object('ok', false, 'error', 'Төхөөрөмжийн дугаар буруу байна');
  end if;
  if char_length(v_target) not between 3 and 200 then
    return jsonb_build_object('ok', false, 'error', 'Цэг тодорхойгүй байна');
  end if;

  insert into public.ubzamch_driver_intents (device_hash, target_id, created_at, expires_at)
  values (p_device_hash, v_target, now(), now() + interval '30 minutes')
  on conflict (device_hash) do update
    set target_id = excluded.target_id, created_at = excluded.created_at, expires_at = excluded.expires_at;

  select count(*) into v_count from public.ubzamch_driver_intents
   where target_id = v_target and expires_at > now();
  return jsonb_build_object('ok', true, 'target_id', v_target, 'count', v_count);
end;
$$;

-- Aggregate counts of drivers heading to each target right now: {"counts": {"<target_id>": n, …}}.
-- Optional p_target_ids narrows the result; null = every target with at least one active intent.
create function public.ubzamch_intent_counts(p_target_ids text[] default null)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('ok', true, 'counts', coalesce(jsonb_object_agg(t.target_id, t.n), '{}'::jsonb))
    from (
      select target_id, count(*)::int as n
        from public.ubzamch_driver_intents
       where expires_at > now()
         and (p_target_ids is null or target_id = any (p_target_ids))
       group by target_id
       order by count(*) desc, target_id
       limit 500
    ) t;
$$;

revoke all on function
  public.ubzamch_set_intent(text, text),
  public.ubzamch_intent_counts(text[])
from public, anon, authenticated;
grant execute on function
  public.ubzamch_set_intent(text, text),
  public.ubzamch_intent_counts(text[])
to anon, authenticated;

-- Data API surface (the project exposes only the ubzamch_api schema). No view: the table is not readable.
create function ubzamch_api.ubzamch_set_intent(p_target_id text, p_device_hash text)
returns jsonb language sql set search_path = ''
as $$ select public.ubzamch_set_intent(p_target_id, p_device_hash); $$;

create function ubzamch_api.ubzamch_intent_counts(p_target_ids text[] default null)
returns jsonb language sql stable set search_path = ''
as $$ select public.ubzamch_intent_counts(p_target_ids); $$;

revoke all on function
  ubzamch_api.ubzamch_set_intent(text, text),
  ubzamch_api.ubzamch_intent_counts(text[])
from public, anon, authenticated;
grant execute on function
  ubzamch_api.ubzamch_set_intent(text, text),
  ubzamch_api.ubzamch_intent_counts(text[])
to anon, authenticated;

notify pgrst, 'reload schema';
