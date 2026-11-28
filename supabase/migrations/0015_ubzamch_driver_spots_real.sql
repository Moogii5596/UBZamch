-- UBZamch: the 24ц driver utilities layer now keeps only tire repair and food / coffee.
-- UPDATE + INSERT only (no DELETE): fuel / restroom rows and the provisional placeholders are soft-hidden,
-- and 18 real 24-hour spots are added (2 tire shops, 10 Шөлөндө branches, 6 coffee / food spots).
-- The table's category check still accepts the old values so hidden rows stay valid; the RPC input check
-- is narrowed so new spots can only be 'tire' or 'food_coffee'.

update public.ubzamch_driver_spots
   set is_active = false, updated_at = now()
 where category in ('fuel_gas', 'restroom')
    or (is_verified = false and note ilike '%Урьдчилсан байршил%');

create or replace function public.ubzamch_driver_spot_check(p_category text, p_name text, p_note text, p_lat float8, p_lng float8)
returns text language sql immutable set search_path = ''
as $$
  select case
    when p_category is null or p_category not in ('tire', 'food_coffee') then 'Төрлийг сонгоно уу'
    when char_length(btrim(coalesce(p_name, ''))) not between 2 and 80 then 'Нэр 2–80 тэмдэгт байх ёстой'
    when char_length(btrim(coalesce(p_note, ''))) > 140 then 'Тайлбар 140 тэмдэгтээс хэтрэхгүй'
    when p_lat is null or p_lng is null or p_lat not between 47.60 and 48.10 or p_lng not between 106.50 and 107.30
      then 'Байршил Улаанбаатарын хүрээнээс гадуур байна'
    else null
  end;
$$;

-- Idempotent: a spot whose name already exists is skipped.
insert into public.ubzamch_driver_spots (category, name, note, lat, lng, is_24h, is_verified)
select v.* from (values
  ('tire', '24 цагийн дугуй засвар — Нарны зам (СБД 1)', '24 цаг нээлттэй · Утас: 9898-7117 (СБД 1-р хороо)', 47.9088, 106.9126, true, true),
  ('tire', 'Дугуй засвар 24 — Хасбаатарын гудамж (Хороолол)', '24 цаг нээлттэй · Утас: 9488-5785 (БГД 10-р хороо)', 47.9250, 106.8705, true, true),
  ('food_coffee', 'Шөлөндө — Саппоро (СХД 12)', '24ц халуун шөл/хоол · Энхтайвны өргөн чөлөө · Утас: 7533-3004', 47.9131, 106.8533, true, true),
  ('food_coffee', 'Шөлөндө 7 — ТБД Андууд (БГД 2)', '24ц халуун шөл/хоол · ТБД Андууд · Утас: 7533-3007', 47.9151, 106.8861, true, true),
  ('food_coffee', 'Шөлөндө — СБД 8 (Хөгжим бүжиг орчим)', '24ц халуун шөл/хоол · СБД 8-р хороо · Утас: 7533-3011', 47.9293, 106.9226, true, true),
  ('food_coffee', 'Шөлөндө — 4-р хороолол (БГД 14)', '24ц халуун шөл/хоол · 4-р хороолол-7 · Утас: 7533-3001', 47.9235, 106.8768, true, true),
  ('food_coffee', 'Шөлөндө — Энхтайвны өргөн чөлөө 17 (ЧД 3)', '24ц халуун шөл/хоол · УИД орчим · Утас: 7533-3002', 47.9173, 106.9056, true, true),
  ('food_coffee', 'Шөлөндө 3 — Их тойруу (БЗД 7 / Сансар)', '24ц халуун шөл/хоол · Их тойруу, БЗД 7 · Утас: 7533-3003', 47.9278, 106.9355, true, true),
  ('food_coffee', 'Шөлөндө — Ж.Самбуугийн гудамж (СБД 8)', '24ц халуун шөл/хоол · Бээжингийн гудамж орчим · Утас: 7533-3005', 47.9230, 106.9225, true, true),
  ('food_coffee', 'Шөлөндө — Их тойруу (БЗД 3)', '24ц халуун шөл/хоол · Их тойруу, БЗД 3 · Утас: 7533-3006', 47.9242, 106.9385, true, true),
  ('food_coffee', 'Шөлөндө — 1-р хороолол (СХД 16)', '24ц халуун шөл/хоол · СХД 16-р хороо · Утас: 7533-3009', 47.9152, 106.8390, true, true),
  ('food_coffee', 'Шөлөндө — ХУД 3-р хороо', '24ц халуун шөл/хоол · ХУД 3-р хороо · Утас: 7533-3010', 47.9012, 106.8925, true, true),
  ('food_coffee', 'CU — СБД 1-р хороо (Төв)', '24 цагийн халуун кофе, бэлэн хоол', 47.9160, 106.9164, true, true),
  ('food_coffee', 'CU — Тэнгис орчим (ЧД 5)', '24 цагийн халуун кофе, бэлэн хоол (ЧД 5-р хороо)', 47.9223, 106.9048, true, true),
  ('food_coffee', 'CU — Натур / Шангри-Ла орчим (СБД 1)', '24 цагийн халуун кофе, бэлэн хоол', 47.9125, 106.9295, true, true),
  ('food_coffee', 'CU Mongol 35 — Баянмонгол', '24 цагийн халуун кофе, бэлэн хоол (Хүннү гудамж, БЗД 36)', 47.9057, 106.9345, true, true),
  ('food_coffee', 'CU — Вокзал орчим (БГД 1)', '24 цагийн халуун кофе, бэлэн хоол (Төмөр зам чиглэл)', 47.9131, 106.8844, true, true),
  ('food_coffee', 'Manhattan Lounge (24ц хоол) — Энканто', '24 цагийн халуун хоол, кофе · Энканто спорт цогцолбор (БЗД 26)', 47.9019, 106.9311, true, true)
) as v(category, name, note, lat, lng, is_24h, is_verified)
where not exists (select 1 from public.ubzamch_driver_spots s where s.name = v.name);

notify pgrst, 'reload schema';
