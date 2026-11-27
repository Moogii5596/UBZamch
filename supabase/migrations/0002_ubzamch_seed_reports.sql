-- Starter pins so the radar isn't empty on launch. They expire after 30 days;
-- by then real driver reports should have taken over.
insert into public.ubzamch_reports (category, title, note, lat, lng, confirmations, created_at, expires_at)
values
  ('hot', 'Улсын их дэлгүүр', 'Урд хаалганы зогсоол дээр дуудлага тасрахгүй. Цүнхтэй худалдан авагч олон.', 47.917, 106.906, 14, now() - interval '6 minutes', now() + interval '30 days'),
  ('hot', 'Шангри-Ла молл', 'Кино тарах цагаар зорчигч бөөнөөрөө гарна. Хойд хаалга руу ойрт.', 47.9128, 106.9218, 9, now() - interval '11 minutes', now() + interval '30 days'),
  ('hot', '3,4-р хороолол — Гранд плаза', 'Орой ажил тарсны дараа хороолол дотор богино дуудлага их.', 47.923, 106.879, 6, now() - interval '18 minutes', now() + interval '30 days'),
  ('hot', 'Зайсан — Хилл цогцолбор', 'Ресторан, кофе шопоос төв рүү буцах дуудлага. Буцахдаа хоосон явахгүй.', 47.888, 106.915, 5, now() - interval '24 minutes', now() + interval '30 days'),
  ('hot', 'Нарантуул зах', 'Ачаатай зорчигч олон — тээшээ чөлөөлж очоорой. 18 цагаас өмнө.', 47.909, 106.948, 7, now() - interval '33 minutes', now() + interval '30 days'),
  ('hot', 'Драгон төв — авто вокзал', 'Орон нутгийн автобус ирэх бүрд хот руу холын дуудлага гарна.', 47.913, 106.828, 11, now() - interval '9 minutes', now() + interval '30 days'),
  ('hot', 'Сөүлийн гудамж — паб, клубууд', 'Шөнө 00:00–04:00 цагт хамгийн их дуудлагатай бүс. Хос, бүлгээрээ гарна.', 47.9152, 106.9105, 21, now() - interval '4 minutes', now() + interval '30 days'),
  ('traffic', 'Баруун 4 зам', 'Уулзвар бөглөрсөн. Гандангийн дэнж эсвэл Нарны замаар тойрвол хурдан.', 47.915, 106.893, 17, now() - interval '7 minutes', now() + interval '30 days'),
  ('traffic', 'Зүүн 4 зам', 'Энхтайваны өргөн чөлөө зүүн тийш удаан. Их тойруугаар явсан нь дээр.', 47.918, 106.933, 12, now() - interval '13 minutes', now() + interval '30 days'),
  ('traffic', 'Энхтайваны гүүр', 'Гүүрэн дээр урд тийш урсгал удаашралтай. Нарны гүүрээр гарч болно.', 47.908, 106.913, 8, now() - interval '21 minutes', now() + interval '30 days'),
  ('pitstop', '24ц цайны газар — Баянбүрд', 'Шөнөжин халуун цай, бууз, хуушуур. Гадаа зогсоол чөлөөтэй, 00-той.', 47.9225, 106.901, 10, now() - interval '42 minutes', now() + interval '30 days'),
  ('pitstop', '24ц хоол, 00 — 10-р хороолол', 'Жолооч нарын уулздаг цэг. Цэвэр 00, хямд цайны цэстэй.', 47.9135, 106.871, 13, now() - interval '55 minutes', now() + interval '30 days'),
  ('pitstop', 'ШТС + 00 — Яармаг', 'Нисэх буудал руу явах замд. 24 цагийн дэлгүүр, кофе, 00.', 47.872, 106.835, 6, now() - interval '68 minutes', now() + interval '30 days');
