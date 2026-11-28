-- UBZamch: admin-editable transport hub arrival schedules (train station, intercity bus terminals).
-- No scraping and no cron: the app turns these rows into radar pulses from Ulaanbaatar (+08:00) clock time.
-- Only ubzamch_-prefixed objects are created; nothing else in the shared project is touched.

create table public.ubzamch_transport_schedules (
  id uuid primary key default gen_random_uuid(),
  hub_id text not null check (hub_id in ('vokzal', 'dragon_bus', 'tenger_bus')),
  transport_type text not null check (transport_type in ('train', 'bus')),
  label text not null check (char_length(btrim(label)) between 2 and 120),
  -- HH:MM in Ulaanbaatar time
  start_time text not null check (start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  -- null = an exact arrival (a train); set = a peak arrival window (buses, "06:00"–"09:00")
  end_time text check (end_time is null or end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  -- 1 = Monday … 7 = Sunday
  days_of_week smallint[] not null default '{1,2,3,4,5,6,7}'
    check (days_of_week <@ '{1,2,3,4,5,6,7}'::smallint[] and cardinality(days_of_week) between 1 and 7),
  crowd_estimate integer not null default 300 check (crowd_estimate between 0 and 20000),
  demand_level text not null default 'high' check (demand_level in ('high', 'medium')),
  is_estimated boolean not null default true,
  is_active boolean not null default true,
  notes text check (notes is null or char_length(notes) <= 300),
  updated_at timestamptz not null default now()
);
create index ubzamch_transport_schedules_hub_idx on public.ubzamch_transport_schedules (hub_id, start_time);

alter table public.ubzamch_transport_schedules enable row level security;
revoke all on public.ubzamch_transport_schedules from anon, authenticated;
grant select on public.ubzamch_transport_schedules to anon, authenticated;
create policy "ubzamch_transport_schedules: public read active"
  on public.ubzamch_transport_schedules for select to anon, authenticated
  using (is_active);
-- No insert / update / delete policies: every write goes through the admin-PIN RPCs below.

create function public.ubzamch_transport_json(s public.ubzamch_transport_schedules)
returns jsonb language sql immutable set search_path = ''
as $$
  select jsonb_build_object(
    'id', s.id, 'hub_id', s.hub_id, 'transport_type', s.transport_type, 'label', s.label,
    'start_time', s.start_time, 'end_time', s.end_time, 'days_of_week', s.days_of_week,
    'crowd_estimate', s.crowd_estimate, 'demand_level', s.demand_level,
    'is_estimated', s.is_estimated, 'is_active', s.is_active, 'notes', s.notes, 'updated_at', s.updated_at
  );
$$;

-- Admin: every row, hidden ones included.
create function public.ubzamch_admin_list_transport(p_admin_pin text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_err text := public.ubzamch_admin_check(p_admin_pin);
begin
  if v_err is not null then
    return jsonb_build_object('ok', false, 'error', v_err);
  end if;
  return jsonb_build_object('ok', true, 'schedules', coalesce((
    select jsonb_agg(public.ubzamch_transport_json(s) order by s.hub_id, s.start_time, s.label)
      from public.ubzamch_transport_schedules s), '[]'::jsonb));
end;
$$;

-- Admin: create (p_id null) or update one row.
create function public.ubzamch_admin_upsert_transport(
  p_admin_pin text, p_id uuid, p_hub_id text, p_transport_type text, p_label text,
  p_start_time text, p_end_time text, p_days_of_week smallint[], p_crowd_estimate int,
  p_demand_level text, p_is_estimated boolean, p_notes text
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_err text := public.ubzamch_admin_check(p_admin_pin);
  v_row public.ubzamch_transport_schedules;
  v_end text := nullif(btrim(coalesce(p_end_time, '')), '');
  v_days smallint[] := coalesce((select array_agg(distinct d order by d) from unnest(p_days_of_week) d), '{}');
  v_time constant text := '^([01][0-9]|2[0-3]):[0-5][0-9]$';
begin
  if v_err is not null then
    return jsonb_build_object('ok', false, 'error', v_err);
  end if;
  if p_hub_id is null or p_hub_id not in ('vokzal', 'dragon_bus', 'tenger_bus') then
    return jsonb_build_object('ok', false, 'error', 'Буудлыг сонгоно уу');
  end if;
  if p_transport_type is null or p_transport_type not in ('train', 'bus') then
    return jsonb_build_object('ok', false, 'error', 'Тээврийн төрлийг сонгоно уу');
  end if;
  if char_length(btrim(coalesce(p_label, ''))) not between 2 and 120 then
    return jsonb_build_object('ok', false, 'error', 'Нэр 2–120 тэмдэгт байх ёстой');
  end if;
  if coalesce(p_start_time, '') !~ v_time or (v_end is not null and v_end !~ v_time) then
    return jsonb_build_object('ok', false, 'error', 'Цагийг ЦЦ:ММ хэлбэрээр оруулна уу');
  end if;
  if cardinality(v_days) = 0 or not (v_days <@ '{1,2,3,4,5,6,7}'::smallint[]) then
    return jsonb_build_object('ok', false, 'error', 'Дор хаяж нэг гарагийг сонгоно уу');
  end if;
  if coalesce(p_crowd_estimate, 300) not between 0 and 20000 then
    return jsonb_build_object('ok', false, 'error', 'Хүний тоо 0–20000 байх ёстой');
  end if;
  if coalesce(p_demand_level, 'high') not in ('high', 'medium') then
    return jsonb_build_object('ok', false, 'error', 'Эрэлтийн түвшин буруу байна');
  end if;

  if p_id is null then
    insert into public.ubzamch_transport_schedules
      (hub_id, transport_type, label, start_time, end_time, days_of_week, crowd_estimate, demand_level, is_estimated, notes)
    values
      (p_hub_id, p_transport_type, btrim(p_label), p_start_time, v_end, v_days, coalesce(p_crowd_estimate, 300),
       coalesce(p_demand_level, 'high'), coalesce(p_is_estimated, false), nullif(left(btrim(coalesce(p_notes, '')), 300), ''))
    returning * into v_row;
  else
    update public.ubzamch_transport_schedules
       set hub_id = p_hub_id, transport_type = p_transport_type, label = btrim(p_label),
           start_time = p_start_time, end_time = v_end, days_of_week = v_days,
           crowd_estimate = coalesce(p_crowd_estimate, 300), demand_level = coalesce(p_demand_level, 'high'),
           is_estimated = coalesce(p_is_estimated, false),
           notes = nullif(left(btrim(coalesce(p_notes, '')), 300), ''), updated_at = now()
     where id = p_id
    returning * into v_row;
    if not found then
      return jsonb_build_object('ok', false, 'error', 'Хуваарь олдсонгүй');
    end if;
  end if;
  return jsonb_build_object('ok', true, 'schedule', public.ubzamch_transport_json(v_row));
end;
$$;

create function public.ubzamch_admin_toggle_transport(p_admin_pin text, p_id uuid, p_is_active boolean)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_err text := public.ubzamch_admin_check(p_admin_pin);
begin
  if v_err is not null then
    return jsonb_build_object('ok', false, 'error', v_err);
  end if;
  update public.ubzamch_transport_schedules
     set is_active = coalesce(p_is_active, false), updated_at = now()
   where id = p_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Хуваарь олдсонгүй');
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function
  public.ubzamch_transport_json(public.ubzamch_transport_schedules),
  public.ubzamch_admin_list_transport(text),
  public.ubzamch_admin_upsert_transport(text, uuid, text, text, text, text, text, smallint[], int, text, boolean, text),
  public.ubzamch_admin_toggle_transport(text, uuid, boolean)
from public, anon, authenticated;
grant execute on function
  public.ubzamch_admin_list_transport(text),
  public.ubzamch_admin_upsert_transport(text, uuid, text, text, text, text, text, smallint[], int, text, boolean, text),
  public.ubzamch_admin_toggle_transport(text, uuid, boolean)
to anon, authenticated;

-- Data API surface (the project exposes only the ubzamch_api schema).
create view ubzamch_api.ubzamch_transport_schedules with (security_invoker = true) as
  select id, hub_id, transport_type, label, start_time, end_time, days_of_week, crowd_estimate,
         demand_level, is_estimated, is_active, notes, updated_at
    from public.ubzamch_transport_schedules;
revoke all on ubzamch_api.ubzamch_transport_schedules from anon, authenticated;
grant select on ubzamch_api.ubzamch_transport_schedules to anon, authenticated;

create function ubzamch_api.ubzamch_admin_list_transport(p_admin_pin text)
returns jsonb language sql set search_path = ''
as $$ select public.ubzamch_admin_list_transport(p_admin_pin); $$;

create function ubzamch_api.ubzamch_admin_upsert_transport(p_admin_pin text, p_id uuid, p_hub_id text, p_transport_type text, p_label text, p_start_time text, p_end_time text, p_days_of_week smallint[], p_crowd_estimate int, p_demand_level text, p_is_estimated boolean, p_notes text)
returns jsonb language sql set search_path = ''
as $$ select public.ubzamch_admin_upsert_transport(p_admin_pin, p_id, p_hub_id, p_transport_type, p_label, p_start_time, p_end_time, p_days_of_week, p_crowd_estimate, p_demand_level, p_is_estimated, p_notes); $$;

create function ubzamch_api.ubzamch_admin_toggle_transport(p_admin_pin text, p_id uuid, p_is_active boolean)
returns jsonb language sql set search_path = ''
as $$ select public.ubzamch_admin_toggle_transport(p_admin_pin, p_id, p_is_active); $$;

revoke all on function
  ubzamch_api.ubzamch_admin_list_transport(text),
  ubzamch_api.ubzamch_admin_upsert_transport(text, uuid, text, text, text, text, text, smallint[], int, text, boolean, text),
  ubzamch_api.ubzamch_admin_toggle_transport(text, uuid, boolean)
from public, anon, authenticated;
grant execute on function
  ubzamch_api.ubzamch_admin_list_transport(text),
  ubzamch_api.ubzamch_admin_upsert_transport(text, uuid, text, text, text, text, text, smallint[], int, text, boolean, text),
  ubzamch_api.ubzamch_admin_toggle_transport(text, uuid, boolean)
to anon, authenticated;

-- Default estimated peak arrivals. Idempotent per hub: a hub that already has rows (seeded earlier, or
-- edited / emptied and refilled by an admin) is left alone.
insert into public.ubzamch_transport_schedules (hub_id, transport_type, label, start_time, end_time, crowd_estimate, demand_level, notes)
select v.* from (values
  ('vokzal', 'train', 'Хойд чиглэл (Сүхбаатар, Дархан, Эрдэнэт)', '06:15', null::text, 400, 'high', null::text),
  ('vokzal', 'train', 'Өмнөд чиглэл (Замын-Үүд, Сайншанд)', '07:25', null, 500, 'high', null),
  ('vokzal', 'train', 'Өглөөний нэмэлт буулт', '08:30', null, 350, 'medium', null),
  ('vokzal', 'train', 'Оройн галт тэрэгний буулт', '19:40', null, 350, 'high', null)
) as v(hub_id, transport_type, label, start_time, end_time, crowd_estimate, demand_level, notes)
where not exists (select 1 from public.ubzamch_transport_schedules where hub_id = 'vokzal');

insert into public.ubzamch_transport_schedules (hub_id, transport_type, label, start_time, end_time, crowd_estimate, demand_level, notes)
select v.* from (values
  ('dragon_bus', 'bus', 'Баруун аймгуудын шөнийн автобус', '06:00', '09:00', 300, 'high', 'Даваа өглөө ачаалал өндөр'),
  ('dragon_bus', 'bus', 'Ойрын аймгуудын өдрийн буулт', '13:00', '16:00', 200, 'medium', null::text),
  -- The note for this row and the Тэнгэр плаза defaults were cut off in the request; they follow in a later migration.
  ('dragon_bus', 'bus', 'Дархан, Эрдэнэт, Булган оройн буулт', '18:30', '22:00', 350, 'high', null)
) as v(hub_id, transport_type, label, start_time, end_time, crowd_estimate, demand_level, notes)
where not exists (select 1 from public.ubzamch_transport_schedules where hub_id = 'dragon_bus');

notify pgrst, 'reload schema';
