-- UBZamch: Khushig Valley airport (Чингис хаан ОУНБ) as a transport hub.
-- Adds hub_id 'airport' and transport_type 'flight' to ubzamch_transport_schedules and seeds three
-- estimated international arrival waves. The app applies the +35 min customs & baggage buffer itself
-- (shared/transportHubs.ts); rows only hold the landing time. Only ubzamch_ objects are touched.

alter table public.ubzamch_transport_schedules
  drop constraint ubzamch_transport_schedules_hub_id_check,
  drop constraint ubzamch_transport_schedules_transport_type_check;
alter table public.ubzamch_transport_schedules
  add constraint ubzamch_transport_schedules_hub_id_check
    check (hub_id in ('vokzal', 'dragon_bus', 'tenger_bus', 'airport')),
  add constraint ubzamch_transport_schedules_transport_type_check
    check (transport_type in ('train', 'bus', 'flight'));

-- Admin: create (p_id null) or update one row.
create or replace function public.ubzamch_admin_upsert_transport(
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
  if p_hub_id is null or p_hub_id not in ('vokzal', 'dragon_bus', 'tenger_bus', 'airport') then
    return jsonb_build_object('ok', false, 'error', 'Буудлыг сонгоно уу');
  end if;
  if p_transport_type is null or p_transport_type not in ('train', 'bus', 'flight') then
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

-- Default estimated international arrival waves (landing times, Ulaanbaatar clock). Idempotent: skipped
-- when the airport already has rows (seeded earlier, or edited by an admin).
insert into public.ubzamch_transport_schedules (hub_id, transport_type, label, start_time, end_time, crowd_estimate, demand_level, is_estimated)
select v.* from (values
  ('airport', 'flight', 'Оройн олон улсын нислэгүүд (Сөүл / Токио)', '17:45', null::text, 350, 'high', true),
  ('airport', 'flight', 'Шөнийн олон улсын буулт (Сөүл / Бээжин)', '22:30', null, 400, 'high', true),
  ('airport', 'flight', 'Шөнө дундын олон улсын буулт', '01:15', null, 300, 'high', true)
) as v(hub_id, transport_type, label, start_time, end_time, crowd_estimate, demand_level, is_estimated)
where not exists (select 1 from public.ubzamch_transport_schedules where hub_id = 'airport');

notify pgrst, 'reload schema';
