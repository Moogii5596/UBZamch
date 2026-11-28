-- UBZamch phase 2: shared driver confirmations and short-lived live signals.
--   venue_confirm  — "Үнэн байна" on an existing pin (venue / transport hub / demand zone), one row per device per 30 min
--   surge / parking — a driver-reported live pin, 30 min
--   traffic        — a driver-reported warning, 45 min
-- Every write goes through the SECURITY DEFINER RPCs below (no INSERT / UPDATE / DELETE policies). Nothing is ever
-- deleted: expired rows simply stop being readable. device_hash and voter_hashes are never readable by clients.
-- Also seeds the two default Тэнгэр плаза bus arrival windows. Only ubzamch_ objects are touched.

create table public.ubzamch_live_signals (
  id uuid primary key default gen_random_uuid(),
  signal_type text not null check (signal_type in ('surge', 'traffic', 'parking', 'venue_confirm')),
  -- venue / hub / demand-zone pin id when confirming an existing pin
  target_id text check (target_id is null or char_length(target_id) between 3 and 200),
  title text not null check (char_length(btrim(title)) between 2 and 120),
  note text check (note is null or char_length(note) <= 120),
  lat double precision not null check (lat between 47.4 and 48.3),
  lng double precision not null check (lng between 106.3 and 107.5),
  -- anonymous per-browser id (localStorage); only used to stop double votes and spam
  device_hash text not null check (device_hash ~ '^[A-Za-z0-9_-]{16,64}$'),
  -- devices that tapped "Үнэн байна" on this signal (the author included)
  voter_hashes text[] not null default '{}',
  confirmations integer not null default 1 check (confirmations >= 1),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 minutes'
);
create index ubzamch_live_signals_expires_idx on public.ubzamch_live_signals (expires_at);
create index ubzamch_live_signals_target_idx on public.ubzamch_live_signals (target_id, created_at) where target_id is not null;
create index ubzamch_live_signals_device_idx on public.ubzamch_live_signals (device_hash, created_at);

alter table public.ubzamch_live_signals enable row level security;
revoke all on public.ubzamch_live_signals from anon, authenticated;
-- Column-level grant: device_hash / voter_hashes stay private.
grant select (id, signal_type, target_id, title, note, lat, lng, confirmations, created_at, expires_at)
  on public.ubzamch_live_signals to anon, authenticated;
create policy "ubzamch_live_signals: public read non-expired"
  on public.ubzamch_live_signals for select to anon, authenticated
  using (expires_at > now());

create function public.ubzamch_live_signal_json(s public.ubzamch_live_signals)
returns jsonb language sql immutable set search_path = ''
as $$
  select jsonb_build_object(
    'id', s.id, 'signal_type', s.signal_type, 'target_id', s.target_id, 'title', s.title, 'note', s.note,
    'lat', s.lat, 'lng', s.lng, 'confirmations', s.confirmations, 'created_at', s.created_at, 'expires_at', s.expires_at
  );
$$;

-- Shared input checks. Returns an error message, or null when everything is fine.
create function public.ubzamch_live_signal_check(p_title text, p_lat float8, p_lng float8, p_device_hash text)
returns text language sql immutable set search_path = ''
as $$
  select case
    when coalesce(p_device_hash, '') !~ '^[A-Za-z0-9_-]{16,64}$' then 'Төхөөрөмжийн дугаар буруу байна'
    when char_length(btrim(coalesce(p_title, ''))) not between 2 and 120 then 'Нэр 2–120 тэмдэгт байх ёстой'
    when p_lat is null or p_lng is null or p_lat not between 47.4 and 48.3 or p_lng not between 106.3 and 107.5
      then 'Байршил Улаанбаатарын хүрээнээс гадуур байна'
    else null
  end;
$$;

-- a) "Үнэн байна" on an existing pin. One vote per (target, device) per 30 min; returns the live 30-min count.
create function public.ubzamch_confirm_target(p_target_id text, p_title text, p_lat float8, p_lng float8, p_device_hash text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_err text := public.ubzamch_live_signal_check(p_title, p_lat, p_lng, p_device_hash);
  v_since timestamptz := now() - interval '30 minutes';
  v_already boolean;
  v_count int;
begin
  if v_err is not null then
    return jsonb_build_object('ok', false, 'error', v_err);
  end if;
  if char_length(coalesce(p_target_id, '')) not between 3 and 200 then
    return jsonb_build_object('ok', false, 'error', 'Цэг тодорхойгүй байна');
  end if;

  select exists (
    select 1 from public.ubzamch_live_signals
     where signal_type = 'venue_confirm' and target_id = p_target_id
       and device_hash = p_device_hash and created_at > v_since
  ) into v_already;

  if not v_already then
    if (select count(*) from public.ubzamch_live_signals
         where signal_type = 'venue_confirm' and device_hash = p_device_hash and created_at > v_since) >= 20 then
      return jsonb_build_object('ok', false, 'error', 'Хэт олон баталгаажуулалт. Түр хүлээгээд дахин оролдоно уу.');
    end if;
    insert into public.ubzamch_live_signals (signal_type, target_id, title, lat, lng, device_hash, voter_hashes, expires_at)
    values ('venue_confirm', p_target_id, btrim(p_title), p_lat, p_lng, p_device_hash, array[p_device_hash], now() + interval '30 minutes');
  end if;

  select count(*) into v_count from public.ubzamch_live_signals
   where signal_type = 'venue_confirm' and target_id = p_target_id and created_at > v_since;
  return jsonb_build_object('ok', true, 'count', v_count, 'already', v_already);
end;
$$;

-- b) A new live pin. At most 3 submissions per device per 30 min. surge / parking live 30 min, traffic 45 min.
create function public.ubzamch_submit_live_signal(p_signal_type text, p_title text, p_note text, p_lat float8, p_lng float8, p_device_hash text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_err text := public.ubzamch_live_signal_check(p_title, p_lat, p_lng, p_device_hash);
  v_note text := nullif(left(btrim(coalesce(p_note, '')), 120), '');
  v_row public.ubzamch_live_signals;
begin
  if v_err is not null then
    return jsonb_build_object('ok', false, 'error', v_err);
  end if;
  if p_signal_type is null or p_signal_type not in ('surge', 'traffic', 'parking') then
    return jsonb_build_object('ok', false, 'error', 'Мэдээллийн төрөл буруу байна');
  end if;
  if (select count(*) from public.ubzamch_live_signals
       where signal_type in ('surge', 'traffic', 'parking') and device_hash = p_device_hash
         and created_at > now() - interval '30 minutes') >= 3 then
    return jsonb_build_object('ok', false, 'throttled', true,
      'error', '30 минутад 3 хүртэл мэдээлэл оруулах боломжтой. Түр хүлээгээд дахин оролдоно уу.');
  end if;

  insert into public.ubzamch_live_signals (signal_type, title, note, lat, lng, device_hash, voter_hashes, expires_at)
  values (p_signal_type, btrim(p_title), v_note, p_lat, p_lng, p_device_hash, array[p_device_hash],
          now() + case when p_signal_type = 'traffic' then interval '45 minutes' else interval '30 minutes' end)
  returning * into v_row;
  return jsonb_build_object('ok', true, 'signal', public.ubzamch_live_signal_json(v_row));
end;
$$;

-- c) Another driver taps "Үнэн байна" on a live signal: +1 (once per device) and +10 min of life,
--    never beyond 60 min after the signal was created.
create function public.ubzamch_upvote_signal(p_signal_id uuid, p_device_hash text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_row public.ubzamch_live_signals;
begin
  if coalesce(p_device_hash, '') !~ '^[A-Za-z0-9_-]{16,64}$' then
    return jsonb_build_object('ok', false, 'error', 'Төхөөрөмжийн дугаар буруу байна');
  end if;
  select * into v_row from public.ubzamch_live_signals
   where id = p_signal_id and expires_at > now() and signal_type <> 'venue_confirm'
   for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Мэдээллийн хугацаа дууссан байна');
  end if;
  if v_row.device_hash = p_device_hash or p_device_hash = any (v_row.voter_hashes) then
    return jsonb_build_object('ok', true, 'already', true, 'signal', public.ubzamch_live_signal_json(v_row));
  end if;
  update public.ubzamch_live_signals
     set confirmations = confirmations + 1,
         voter_hashes = voter_hashes || p_device_hash,
         expires_at = greatest(expires_at, least(expires_at + interval '10 minutes', created_at + interval '60 minutes'))
   where id = p_signal_id
  returning * into v_row;
  return jsonb_build_object('ok', true, 'already', false, 'signal', public.ubzamch_live_signal_json(v_row));
end;
$$;

revoke all on function
  public.ubzamch_live_signal_json(public.ubzamch_live_signals),
  public.ubzamch_live_signal_check(text, float8, float8, text),
  public.ubzamch_confirm_target(text, text, float8, float8, text),
  public.ubzamch_submit_live_signal(text, text, text, float8, float8, text),
  public.ubzamch_upvote_signal(uuid, text)
from public, anon, authenticated;
grant execute on function
  public.ubzamch_confirm_target(text, text, float8, float8, text),
  public.ubzamch_submit_live_signal(text, text, text, float8, float8, text),
  public.ubzamch_upvote_signal(uuid, text)
to anon, authenticated;

-- Data API surface (the project exposes only the ubzamch_api schema).
create view ubzamch_api.ubzamch_live_signals with (security_invoker = true) as
  select id, signal_type, target_id, title, note, lat, lng, confirmations, created_at, expires_at
    from public.ubzamch_live_signals;
revoke all on ubzamch_api.ubzamch_live_signals from anon, authenticated;
grant select on ubzamch_api.ubzamch_live_signals to anon, authenticated;

create function ubzamch_api.ubzamch_confirm_target(p_target_id text, p_title text, p_lat float8, p_lng float8, p_device_hash text)
returns jsonb language sql set search_path = ''
as $$ select public.ubzamch_confirm_target(p_target_id, p_title, p_lat, p_lng, p_device_hash); $$;

create function ubzamch_api.ubzamch_submit_live_signal(p_signal_type text, p_title text, p_note text, p_lat float8, p_lng float8, p_device_hash text)
returns jsonb language sql set search_path = ''
as $$ select public.ubzamch_submit_live_signal(p_signal_type, p_title, p_note, p_lat, p_lng, p_device_hash); $$;

create function ubzamch_api.ubzamch_upvote_signal(p_signal_id uuid, p_device_hash text)
returns jsonb language sql set search_path = ''
as $$ select public.ubzamch_upvote_signal(p_signal_id, p_device_hash); $$;

revoke all on function
  ubzamch_api.ubzamch_confirm_target(text, text, float8, float8, text),
  ubzamch_api.ubzamch_submit_live_signal(text, text, text, float8, float8, text),
  ubzamch_api.ubzamch_upvote_signal(uuid, text)
from public, anon, authenticated;
grant execute on function
  ubzamch_api.ubzamch_confirm_target(text, text, float8, float8, text),
  ubzamch_api.ubzamch_submit_live_signal(text, text, text, float8, float8, text),
  ubzamch_api.ubzamch_upvote_signal(uuid, text)
to anon, authenticated;

-- Default estimated Тэнгэр плаза bus arrival windows. Idempotent: skipped when the hub already has rows.
insert into public.ubzamch_transport_schedules (hub_id, transport_type, label, start_time, end_time, crowd_estimate, demand_level, is_estimated)
select v.* from (values
  ('tenger_bus', 'bus', 'Зүүн ба говийн шөнийн автобус', '06:00', '09:00', 250, 'high', true),
  ('tenger_bus', 'bus', 'Хэнтий, Дорнод, говийн оройн буулт', '18:00', '21:30', 250, 'high', true)
) as v(hub_id, transport_type, label, start_time, end_time, crowd_estimate, demand_level, is_estimated)
where not exists (select 1 from public.ubzamch_transport_schedules where hub_id = 'tenger_bus');

notify pgrst, 'reload schema';
