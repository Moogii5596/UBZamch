-- TaxiUrtuu phase 4: one-tap confirmation "Хүн байна уу?" — Байна / Байхгүй (+ "Нислэг саатсан" at UBN).
-- The app asks a driver with an active "Очих" intent who comes within ~300 m of the target. Each answer stores the
-- target, answer, time and device_hash, plus a snapshot of what the app predicted at that moment (crowd, state)
-- so the admin view can compare predictions with what drivers saw and correct the estimates over time.
--   * One answer per device per target per rolling hour (enforced here).
--   * Байна / Байхгүй count for 30 minutes; "Нислэг саатсан" counts for 60 minutes, per flight number.
--   * RLS on, NO policies, NO grants: clients never read rows or device hashes. Aggregates only, through
--     SECURITY DEFINER RPCs. No location is sent or stored.
-- Only CREATE / ALTER / INSERT / UPDATE; no DELETE.

create table public.ubzamch_crowd_reports (
  id uuid primary key default gen_random_uuid(),
  target_id text not null check (char_length(target_id) between 3 and 200),
  -- Snapshot for the admin view (the radar id alone is not readable)
  target_name text not null check (char_length(btrim(target_name)) between 1 and 120),
  target_kind text not null check (target_kind in ('venue', 'hub', 'zone', 'signal')),
  answer text not null check (answer in ('yes', 'no', 'delayed')),
  flight_no text check (flight_no is null or flight_no ~ '^[A-Z0-9]{2,3}[0-9]{1,4}[A-Z]?$'),
  predicted_crowd integer check (predicted_crowd is null or predicted_crowd between 0 and 100000),
  predicted_state text check (predicted_state is null or predicted_state in ('peak', 'surge', 'idle')),
  device_hash text not null check (device_hash ~ '^[A-Za-z0-9_-]{16,64}$'),
  created_at timestamptz not null default now(),
  -- "Нислэг саатсан" only at the airport and always about a specific flight
  check (answer <> 'delayed' or (target_id = 'hub:airport' and flight_no is not null))
);
create index ubzamch_crowd_reports_target_idx on public.ubzamch_crowd_reports (target_id, created_at desc);
create index ubzamch_crowd_reports_device_idx on public.ubzamch_crowd_reports (device_hash, target_id, created_at desc);
create index ubzamch_crowd_reports_flight_idx on public.ubzamch_crowd_reports (flight_no, created_at desc) where answer = 'delayed';

alter table public.ubzamch_crowd_reports enable row level security;
revoke all on public.ubzamch_crowd_reports from public, anon, authenticated;

-- Submit one answer. Returns the target's live aggregate (never device hashes).
create function public.ubzamch_submit_crowd_report(
  p_target_id text, p_target_name text, p_target_kind text, p_answer text, p_flight_no text,
  p_predicted_crowd int, p_predicted_state text, p_device_hash text
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_target text := btrim(coalesce(p_target_id, ''));
  v_flight text := nullif(upper(btrim(coalesce(p_flight_no, ''))), '');
  v_yes int;
  v_no int;
begin
  if coalesce(p_device_hash, '') !~ '^[A-Za-z0-9_-]{16,64}$' then
    return jsonb_build_object('ok', false, 'error', 'Төхөөрөмжийн дугаар буруу байна');
  end if;
  if char_length(v_target) not between 3 and 200 then
    return jsonb_build_object('ok', false, 'error', 'Цэг тодорхойгүй байна');
  end if;
  if char_length(btrim(coalesce(p_target_name, ''))) not between 1 and 120 then
    return jsonb_build_object('ok', false, 'error', 'Цэгийн нэр буруу байна');
  end if;
  if p_target_kind is null or p_target_kind not in ('venue', 'hub', 'zone', 'signal') then
    return jsonb_build_object('ok', false, 'error', 'Цэгийн төрөл буруу байна');
  end if;
  if p_answer is null or p_answer not in ('yes', 'no', 'delayed') then
    return jsonb_build_object('ok', false, 'error', 'Хариулт буруу байна');
  end if;
  if p_answer = 'delayed' and (v_target <> 'hub:airport' or v_flight is null or v_flight !~ '^[A-Z0-9]{2,3}[0-9]{1,4}[A-Z]?$') then
    return jsonb_build_object('ok', false, 'error', 'Нислэгийн саатлыг зөвхөн нисэх буудал дээр, нислэгийн дугаартай мэдээлнэ');
  end if;
  if exists (
    select 1 from public.ubzamch_crowd_reports
     where device_hash = p_device_hash and target_id = v_target and created_at > now() - interval '1 hour'
  ) then
    return jsonb_build_object('ok', false, 'already', true, 'error', 'Энэ цэгт цагт нэг л удаа хариулна');
  end if;

  insert into public.ubzamch_crowd_reports
    (target_id, target_name, target_kind, answer, flight_no, predicted_crowd, predicted_state, device_hash)
  values (
    v_target, btrim(p_target_name), p_target_kind, p_answer,
    case when p_answer = 'delayed' then v_flight else null end,
    case when p_predicted_crowd between 0 and 100000 then p_predicted_crowd else null end,
    case when p_predicted_state in ('peak', 'surge', 'idle') then p_predicted_state else null end,
    p_device_hash
  );

  select count(*) filter (where answer = 'yes'), count(*) filter (where answer = 'no') into v_yes, v_no
    from public.ubzamch_crowd_reports
   where target_id = v_target and created_at > now() - interval '30 minutes';
  return jsonb_build_object('ok', true, 'target_id', v_target, 'yes', v_yes, 'no', v_no);
end;
$$;

-- Live aggregates for the radar:
--   {"targets": {"<target_id>": {"yes": n, "no": n, "last_at": ts}}, "delays": {"<flight_no>": {"n": n, "last_at": ts}}}
create function public.ubzamch_crowd_report_summary(p_target_ids text[] default null)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'ok', true,
    'targets', coalesce((
      select jsonb_object_agg(t.target_id, jsonb_build_object('yes', t.yes, 'no', t.no, 'last_at', t.last_at))
        from (
          select target_id,
                 count(*) filter (where answer = 'yes')::int as yes,
                 count(*) filter (where answer = 'no')::int as no,
                 max(created_at) as last_at
            from public.ubzamch_crowd_reports
           where answer in ('yes', 'no') and created_at > now() - interval '30 minutes'
             and (p_target_ids is null or target_id = any (p_target_ids))
           group by target_id
           limit 500
        ) t), '{}'::jsonb),
    'delays', coalesce((
      select jsonb_object_agg(d.flight_no, jsonb_build_object('n', d.n, 'last_at', d.last_at))
        from (
          select flight_no, count(*)::int as n, max(created_at) as last_at
            from public.ubzamch_crowd_reports
           where answer = 'delayed' and created_at > now() - interval '60 minutes'
           group by flight_no
           limit 200
        ) d), '{}'::jsonb)
  );
$$;

-- Admin (PIN): predictions vs driver confirmations per target over the last p_days days.
create function public.ubzamch_admin_crowd_accuracy(p_pin text, p_days int)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  v_err text := public.ubzamch_admin_check(p_pin);
  v_days int := least(greatest(coalesce(p_days, 7), 1), 90);
begin
  if v_err is not null then
    return jsonb_build_object('ok', false, 'error', v_err);
  end if;
  return jsonb_build_object('ok', true, 'days', v_days, 'rows', coalesce((
    select jsonb_agg(r order by r.total desc, r.target_id)
      from (
        select target_id,
               (array_agg(target_name order by created_at desc))[1] as target_name,
               (array_agg(target_kind order by created_at desc))[1] as target_kind,
               count(*)::int as total,
               count(*) filter (where answer = 'yes')::int as yes,
               count(*) filter (where answer = 'no')::int as no,
               count(*) filter (where answer = 'delayed')::int as delayed,
               round(avg(predicted_crowd))::int as avg_predicted_crowd,
               count(*) filter (where answer = 'yes' and predicted_state = 'peak')::int as peak_yes,
               count(*) filter (where answer = 'no' and predicted_state = 'peak')::int as peak_no,
               count(distinct device_hash)::int as drivers,
               max(created_at) as last_at
          from public.ubzamch_crowd_reports
         where created_at > now() - make_interval(days => v_days)
         group by target_id
         limit 300
      ) r), '[]'::jsonb));
end;
$$;

revoke all on function
  public.ubzamch_submit_crowd_report(text, text, text, text, text, int, text, text),
  public.ubzamch_crowd_report_summary(text[]),
  public.ubzamch_admin_crowd_accuracy(text, int)
from public, anon, authenticated;
grant execute on function
  public.ubzamch_submit_crowd_report(text, text, text, text, text, int, text, text),
  public.ubzamch_crowd_report_summary(text[]),
  public.ubzamch_admin_crowd_accuracy(text, int)
to anon, authenticated;

-- Data API surface (the project exposes only the ubzamch_api schema). No view: the table is not readable.
create function ubzamch_api.ubzamch_submit_crowd_report(
  p_target_id text, p_target_name text, p_target_kind text, p_answer text, p_flight_no text,
  p_predicted_crowd int, p_predicted_state text, p_device_hash text
)
returns jsonb language sql set search_path = ''
as $$ select public.ubzamch_submit_crowd_report(p_target_id, p_target_name, p_target_kind, p_answer, p_flight_no,
                                                p_predicted_crowd, p_predicted_state, p_device_hash); $$;

create function ubzamch_api.ubzamch_crowd_report_summary(p_target_ids text[] default null)
returns jsonb language sql stable set search_path = ''
as $$ select public.ubzamch_crowd_report_summary(p_target_ids); $$;

create function ubzamch_api.ubzamch_admin_crowd_accuracy(p_pin text, p_days int)
returns jsonb language sql stable set search_path = ''
as $$ select public.ubzamch_admin_crowd_accuracy(p_pin, p_days); $$;

revoke all on function
  ubzamch_api.ubzamch_submit_crowd_report(text, text, text, text, text, int, text, text),
  ubzamch_api.ubzamch_crowd_report_summary(text[]),
  ubzamch_api.ubzamch_admin_crowd_accuracy(text, int)
from public, anon, authenticated;
grant execute on function
  ubzamch_api.ubzamch_submit_crowd_report(text, text, text, text, text, int, text, text),
  ubzamch_api.ubzamch_crowd_report_summary(text[]),
  ubzamch_api.ubzamch_admin_crowd_accuracy(text, int)
to anon, authenticated;

notify pgrst, 'reload schema';
