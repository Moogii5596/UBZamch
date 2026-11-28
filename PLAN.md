# TaxiUrtuu (хуучнаар UBZamch) MVP — Төлөвлөгөө

"Хий явахаар Өртөө рүү ор" — Улаанбаатарын таксины жолооч нарт зориулсан mobile-first, dark-mode PWA.

## Стек
Vite + React + TypeScript · Tailwind CSS · leaflet / react-leaflet (OpenStreetMap tile + dark CSS filter, API key-гүй) · lucide-react · localStorage (дараа нь Supabase-ээр солих боломжтой `dataService`)

## Checklist
- [x] 1. PLAN.md, PROGRESS.md үүсгэх
- [x] 2. Vite + React + TS + Tailwind төслийн суурь (zero env vars)
- [x] 3. PWA: `manifest.json`, icon-ууд, theme-color, viewport lock, service worker
- [x] 4. `src/services/dataService.ts` — UB seed data + localStorage, async API
- [x] 5. App shell: брэнд header (`Taxi` + `Urtuu`), доод navigation (4 таб)
- [x] 6. Таб 1 «Радар»: газрын зураг, filter pills, цагийн insight banner, pulse marker, bottom sheet, 👍 баталгаажуулах, Google Maps чиглэл, «Миний байршил»
- [x] 7. FAB «Мэдээлэл оруулах» — 2 товшилттой Waze маягийн мэдээлэл
- [x] 8. Таб 2 «Эвент»: дуусах цагийн countdown, «Газрын зурагт харах», «Очих»
- [x] 9. Таб 3 «Нислэг & Галт тэрэг»: UBN нислэг, Вокзалын галт тэрэг, хурдан чиглүүлэх
- [x] 10. Таб 4 «Ээлж»: таймер, орлого/шатахуун, цэвэр ашиг, ₮/цаг
- [x] 11. `npm run build` — TypeScript/bundler алдаагүй
- [x] 12. Браузерт (mobile viewport) гараар шалгах
- [x] 13. Commit, `main` руу push
- [x] 14. Vercel deploy үүсгэх / шалгах

## Үе шат 2 — Supabase (шууд мэдээлэл)
- [x] 0. Supabase төсөл сонгох — `s-project-prod` (public schema хоосон байсан), зөвхөн `ubzamch_*` объект
- [x] 1. Schema + RLS: `ubzamch_reports`, `ubzamch_events`, `ubzamch_arrivals`, RPC `ubzamch_confirm_report`, Realtime, эхний 13 цэг
- [x] 2. Frontend: `src/lib/supabase.ts`, `dataService` шууд горим + локал fallback, Realtime, 60с cooldown, «🟢 Шууд» badge, 48px hit area
- [x] 3. Vercel env vars (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`), build, push
- [x] 4. Production deploy шалгах (READY; шууд горимыг утсаар баталгаажуулах үлдсэн)
- [ ] Дараа нь: `ubzamch_events` / `ubzamch_arrivals`-д бодит feed холбох (одоогоор хоосон, UI жишээ өгөгдөл харуулна)

## Үе шат 3 — 5К/7К/10К Хүргэлт, баг, чат, жолоочийн баталгаажуулалт
- [x] 1. Migration `0003`: `ubzamch_profiles`, `_teams`, `_team_members`, `_pickups`, `_messages`, `_admin_secrets` + RLS
- [x] 2. SECURITY DEFINER RPC-үүд (нэвтрэлт, жолоочийн хүсэлт, баг, дуудлага үүсгэх/авах/төлөв, чат, админ)
- [x] 3. Сервер талын дүрмийн тест (39 шалгалт, rollback-тэй)
- [x] 4. Навигаци 5 таб: Радар · Хүргэлт · Чат · Хуваарь · Ээлж
- [x] 5. «Хүргэлт»: 🙋 Унаа дуудах / 🚕 Дуудлага авах
- [x] 6. «Чат»: нийтийн + багийн чат, дуудлагын карт, баг үүсгэх/нэгдэх
- [x] 7. «Хуваарь»: Эвент | Нислэг & Галт тэрэг
- [x] 8. «Ээлж»: Профайл & Жолоочийн эрх карт, багийн удирдлага
- [x] 9. Радар дээр нийтийн дуудлагын таксины цэг
- [x] 10. `/admin` — жолооч батлах хуудас
- [x] 11. Build, push
- [x] 12. Production deploy шалгах (READY; бодит сүлжээгээр хоёр утсаар шалгах үлдсэн)
- [ ] Дараа нь: SMS-ээр утас баталгаажуулах, push мэдэгдэл, дуудлагын түүх

## Үе шат 4 — Ticket.mn эвентийн синк
- [x] 1. Migration `0004`: `ubzamch_events` шинэ баганууд, `ubzamch_sync_logs`, админ RPC, `ubzamch_sync_events`
- [x] 2. `api/_venues.ts` — УБ-ын 19 газрын лавлах
- [x] 3. `api/_ticketmn.ts` — HTML parser (шошго, хугацаа, +08:00 цаг, Google Maps координат)
- [x] 4. `api/sync-ticketmn.ts` — Vercel function + өдөр бүрийн cron (`0 1 * * *`)
- [x] 5. Unit тест (vitest): parser 22, handler 4
- [x] 6. «Хуваарь → Эвент» ба Радарын эвентийн цэгийг `ubzamch_events`-тэй холбох, Өнөөдөр / Маргааш / Удахгүй
- [x] 7. `/admin` → «Эвент» таб: синк товч, лог, гараар нэмэх/засах, нуух/харуулах
- [x] 8. `CRON_SECRET` Vercel env, build, push
- [x] 9. Production deploy шалгах (READY)
- [x] 10. Бодит ticket.mn JSON API-тай тулгасан: `GET /v1/upcoming_v3/` нэг хүсэлтээр бүх эвент, үзвэрийн өдөр, байршил

## Үе шат 5 — Data API-ийн засвар (`ubzamch_api` schema)
- [x] 1. Оношилгоо: `/rest/v1/*` бүгд 503 PGRST002 — Data API-д нээлттэй schema байхгүй
- [x] 2. Алдааны техникийн дэлгэрэнгүйг UI-д харуулах, env `.trim()`
- [x] 3. Migration `0005`: `ubzamch_api` schema (4 view + 21 RPC wrapper), anon тест
- [x] 4. Апп болон `/api/sync-ticketmn`-г `ubzamch_api` руу шилжүүлэх, build, push
- [ ] 5. **Хэрэглэгч:** Supabase dashboard → Project Settings → Data API → Exposed schemas-д `ubzamch_api` нэмэх
- [ ] 6. Production дээр /admin, Радар («🟢 Шууд»), Хүргэлт, Чат-ыг бодитоор шалгах

## Үе шат 6 — Ticket.mn синкийг нэг хүсэлттэй болгох
- [x] 1. `api/_upcoming.ts`: `upcoming_v3` (events + eventdates + hall + categories) → мөрүүд; үзвэрийн өдөр бүрийн `palace` / `map_url`
- [x] 2. `api/_venues.ts`: Латин→Кирилл ижил төстэй үсгийн хэвшүүлэлт, 7 шинэ газар, УБ-аас гадуурхыг шүүх
- [x] 3. Migration `0007`: `ubzamch_sync_events_v2` — эх сурвалжаас алга болсон автомат мөрийг нуух (`sync_hidden`)
- [x] 4. Bundle / chunk / sitemap / probe / оношилгооны кодыг устгах (`_discover`, `_ticketapi`, `_ticketmn`)
- [x] 5. Тест (upcoming, venues, handler), build, push
- [ ] 6. Production deploy шалгах, бодит синкээр Дархан ба «Тодорхойгүй газар» мөрүүд алга болсныг батлах

## Үе шат 7 — Өнөөдрийн эвентийн дүүргэлт, эрэлтийн түвшин
- [x] 1. `api/_seats.ts`: суудлын тооноос тоймолсон дүүргэлт (5%), хүний тоо (10 / 50), түвшин (өндөр / дунд / бага)
- [x] 2. Синк: зөвхөн 24 цагийн доторх суудалтай үзвэр, ≤15; 401/403 дээр зогсох; mapless бол газрын анхдагч тоо
- [x] 3. Migration `0008`: `fill_pct`, `fill_checked_at`; `ubzamch_sync_events_v2` ба API view шинэчлэл
- [x] 4. UI: Эвент карт «Дүүргэлт: ~75% · ~1,600 хүн», Радарын цэгийн «Түвшин»
- [x] 5. Тест, build, push
- [x] 6. Цуцлагдсан: суудлын дүүргэлтийн polling-ийг бүрэн хассан (Үе шат 8)

## Үе шат 8 — Газарт суурилсан эрэлтийн радар
- [x] 1. Суудлын polling-ийг хасах — синк дахин яг 1 GET (`upcoming_v3`)
- [x] 2. `shared/venues.ts`: нэгдсэн лавлах (нэр, богино нэр, ангилал, координат, багтаамж) + давхардалгүй `LANDMARKS`
- [x] 3. `shared/venueRadar.ts`: эвентийг газраар бүлэглэх, `registeredCount` / `todayCount` / `nextEndAt` / `minutesToEnd`, 3 төлөв
- [x] 4. Радар: газрын цэгүүд (оргил / радар асах / тайван), «Эвент» ба «Бүгд» шүүлтүүрийн ялгаа
- [x] 5. Газрын bottom sheet (тарах цаг, хуваарь, чиглэл, «Үнэн байна»)
- [x] 6. Тест, build, push
- [x] 7. Production deploy шалгах (READY; синк function-ийг бодит синкээр батлах үлдсэн)

## Үе шат 9 — Tengis.mn киноны цагийн хуваарь
- [x] 1. Migration `0009`: олон эх сурвалжийн синк (цэвэрлэгээ эх сурвалжаар тусгаарлагдсан, жижиг эх сурвалжийн босго, лог эх сурвалж бүрээр)
- [x] 2. `api/_tengis.ts`: үзвэр унших (JSON / суулгасан JSON / SSR гарчиг), +10 мин, 15 минутын тарах давалгаа, орой / олон танхимын шүүлт
- [x] 3. `api/sync-tengis.ts`: robots.txt, ≤6 GET, хувийн замгүй, `[Tengis оношилгоо]`
- [x] 4. `api/_sync.ts`: хуваалцсан эрх шалгалт / RPC; cron-д хоёр дахь мөр; `/admin`-д хоёр дахь карт
- [x] 5. Тест, build, push
- [x] 6. Production deploy шалгах (READY, cron-ийн хоёр мөр хүлээн авагдсан)
- [x] 7. tengis.mn-ийн бодит бүтэцтэй тулгах: Next.js SSR, `/film/{slug}` хуудас (салбар → огноо → цагууд, «Үргэлжлэх хугацаа:»)
- [x] 8. Тэнгис Гэгээнтэн салбар (47.9016, 106.9228, 300) + «Тэнгис 1» alias; давалгааг салбар тус бүрээр
- [x] 9. Нүүрний `__NEXT_DATA__` → үгүй бол ≤15 киноны хуудас (зэрэг ≤4); бүтцийн тестүүд (Zogsool)
- [ ] 10. Бодит синкийн үр дүнг шалгах (нүүрний `__NEXT_DATA__`-ийн схемийг хараагүй)

## Үе шат 10 — Urgoo.mn киноны цагийн хуваарь
- [x] 1. Нийтлэг хөдөлгүүр: `api/_cinemaWaves.ts` (тарах давалгаа), `api/_cinemaRead.ts` (эелдэг унших) — Tengis-ийн тест өөрчлөгдөөгүй
- [x] 2. `api/_urgoo.ts` + `api/sync-urgoo.ts`: robots.txt, ≤8 GET, хувийн замгүй, source = `urgoo.mn`, орон нутгийн салбар хасна
- [x] 3. Координат таахгүй: лавлахад байгаа Өргөөгийн салбартай л тулгана, бусад нь «Байршил шалгах» + `[Urgoo оношилгоо]`
- [x] 4. `/admin → Эвент` гурав дахь карт, `vercel.json` гурав дахь cron
- [x] 5. Тест (cinemaWaves, sync-urgoo), build, deploy
- [x] 6. new.urgoo.mn нь App Router: `/schedule`, `/cinemas`-ийн `__next_f` flight + текстийн нөөц уншигч; Өргөө 1,5 IMAX Хороолол, Өргөө 7 Парк-Од (түр координат)
- [x] 7. Urgoo-г баталгаажсан бүтцээр түгжсэн: robots.txt + `/schedule`, RSC-ийн `$D…Z` огноо, салбар зөвхөн `showtimes[].cinemaName`-ээс; Хороолол 47.9233, 106.8748

## Үе шат 11 — Prime Cineplex, тээврийн шалгалт
- [x] 1. Нийтлэг сайтын синк: `api/_cinemaSite.ts`, `api/_cinemaSync.ts` (Urgoo, Prime хоёулаа)
- [x] 2. `/api/sync-primecineplex` (source `primecineplex.mn`, id `prime:`, ≤10 GET), `/admin` карт; cron-д хараахан ороогүй
- [x] 3. `/api/probe-transport`: УБТЗ + АТҮТ, сайт бүрд ≤4 GET, DB бичилтгүй, cron-гүй; `/admin` товч
- [x] 4. Тест (flight, Urgoo салбар, Prime тусгаарлалт, probe), build, deploy
- [x] 5. Prime-ийг нүүр хуудасны SSR бүтцээр түгжсэн; 4 салбар (түр координат)
- [x] 6. Тээврийн шалгалт зөвхөн eticket.transdep.mn: form, dropdown, AJAX URL (УБТЗ-г хассан)
- [x] 7. Prime-ийн өдрийн табын алдаа зассан; Prime-ийн cron нэмсэн; тээврийн түр шалгалтыг устгасан
- [ ] 8. Prime-ийн 4 салбарын координатыг газрын зургаар баталгаажуулах; галт тэрэг / автобусны ирэх цагийг гараар засдаг хуваариар нэмэх

## Үе шат 12 — Тээврийн зангилааны ирэлтийн радар (вокзал, Драгон, Тэнгэр плаза)
- [x] 1. Migration 0010: `ubzamch_transport_schedules`, RLS (идэвхтэй мөрийг нийтэд унших), админ PIN-тэй RPC (жагсаах, нэмэх / засах, идэвхжүүлэх), `ubzamch_api` view + wrapper, вокзал 4 + Драгон 3 анхны мөр
- [ ] 2. Migration 0011 (устгах RPC) — Supabase SQL editor-т гараар ажиллуулах шаардлагатай
- [ ] 3. Тэнгэр плазагийн анхны 2 мөр, Драгоны 7-р мөрийн тэмдэглэл (хүсэлтийн төгсгөл тасарсан)
- [x] 4. Радарын цэг (`shared/transportHubs.ts`), `/admin → Буудал` засварлагч, тест

## Үе шат 13 — Эрэлтийн радар, 1-р шат: нисэх буудал, давтагддаг бүс, цаг агаар
- [x] 1. Migration 0012: `airport` / `flight`, 3 тооцоолсон буулт (17:45, 22:30, 01:15) — prod-д ажиллуулсан
- [x] 2. `shared/transportHubs.ts`: нислэгийн +35 мин гааль (−5…+34 улбар шар, +35…+75 ногоон); галт тэрэг, автобус
- [x] 3. `shared/demandZones.ts`: шинэ жил / шөнө, зах, эмнэлэг, дамжин суух 6 цэг; venue-тэй давхардалгүй
- [x] 4. `/api/weather` (Open-Meteo, s-maxage=900) + хүйтэн / автобус зогссоны дүрэм; дээд мөрийн badge
- [x] 5. Шүүлтүүр: Бүгд, Дуудлага их, Эвент, Буудал, Шөнө/Зах, Эмнэлэг; «Бүгд»-д бүс зөвхөн идэвхтэй үедээ
- [ ] 6. Migration 0011 (устгах RPC)-ийг Supabase SQL editor-т гараар ажиллуулах — `/admin → Буудал`-ын «Устгах» товч түүнгүйгээр алдаа өгнө
- [x] 7. Координат засвар (OSM / Wikipedia): Steppe Arena, Тэнгэр плаза, River Sounds, Өргөө 7 Парк-Од, Blue Sky Tower
- [x] 8. Драгон авто вокзал 47.9112, 106.8217 (Шинэ Улаанбаатар Драгон Терминал)

## Үе шат 14 — 2-р шат: жолооч нарын амьд дохио, «Ойрхон тарах гэж байна» banner
- [x] 1. Migration 0013: `ubzamch_live_signals` + 3 RPC (confirm_target, submit_live_signal, upvote_signal), Тэнгэр плазагийн 2 мөр — prod-д ажиллуулсан
- [x] 2. «Үнэн байна» = нийтийн 30 минутын тоолуур; ≥ 2 бол тайван цэг ногоон («Жолооч нар баталлаа · Хүн их байна»)
- [x] 3. «+ Мэдээлэл оруулах»: 🔥 / 🚧 / 🅿️ нэг товшилт, GPS эсвэл газрын зургийн төв; «Түгжрэл» шүүлтүүр
- [x] 4. GPS banner (`shared/topBanner.ts`): 5 км доторх нь түрүүнд, яаралтай + ойр + хүний тоо; «Очих →»
- [x] 5. «Буудал» зөвхөн хотын зангилаанд zoom хийнэ, «✈️ Нисэх (30 км)» chip; UG Arena хүлээн авалтын жагсаалтад
- [ ] 6. Хоёр утсаар бодит шалгалт (баталгаажуулалт 2 → ногоон; дохио бусад утсанд 30 с дотор харагдах)

## Үе шат 15 — 3-р шат: 24ц жолоочийн үйлчилгээ (тусдаа давхарга)
- [x] 1. Migration 0014: `ubzamch_driver_spots`, `ubzamch_spot_votes`, жолоочийн 2 RPC + админы 3 RPC, 8 урьдчилсан цэг — prod-д ажиллуулсан
- [x] 2. «🛠️ 24ц / 00» шүүлтүүр + дэд chip; эрэлтийн аль ч шүүлтүүрт харагдахгүй (`driverSpotsForFilter`)
- [x] 3. Үйлчилгээний карт (нээлттэй / хаасан санал, зай), «+ 24ц цэг нэмэх», `/admin → 24ц`
- [x] 4. Migration 0015: 8 урьдчилсан цэг нуугдсан; бодит 18 цэг (дугуй 2, Шөлөндө 10, кофе / хоол 6); АЗС / газ, 00 ангилал хасагдсан

## Үе шат 16 — Идэвхтэй хэрэглэгчийн самбар (/admin → Хэрэглэгчид)
- [x] 1. Migration 0016: `ubzamch_active_sessions` (төхөөрөмж бүрд 1 мөр, UPSERT), `ubzamch_heartbeat`, `ubzamch_admin_user_stats` — prod-д ажиллуулсан
- [x] 2. `usePresenceHeartbeat`: анх нээхэд, таб / нэвтрэлт өөрчлөгдөхөд (2 с), 60 с тутам (зөвхөн харагдаж байхад); /admin дээр хэзээ ч биш
- [x] 3. `/admin → 👥 Хэрэглэгчид`: онлайн, нэвтэрсэн / зочин, өнөөдөр / 7 хоног, дэлгэцийн хуваарилалт, сүүлийн 24 цаг
- [ ] 4. Бодит PIN-ээр самбарыг нээж, утаснаас heartbeat ирж буйг шалгах

## Үе шат 17 — Бүдүүн бүс ба бүсийн цагийн түүх (/admin → Хэрэглэгчид)
- [x] 1. `shared/ubZones.ts`: 15 бүс + «УБ бусад бүс»; ангилал зөвхөн browser дээр
- [x] 2. Migration 0017: `last_zone_id/label`, `ubzamch_zone_presence_seen` (төхөөрөмж × бүс × УБ-ын цаг), heartbeat-ийн 10 аргументтай хувилбар, `ubzamch_admin_zone_history` — prod-д ажиллуулсан
- [x] 3. Heartbeat зөвхөн бүсийн id, нэр илгээнэ; `/admin`: бүсийн badge, «📍 Бүсийн түүх ба тархалт»
- [ ] 4. Бодит PIN-ээр самбарыг нээж, GPS-тэй утаснаас бүс ирж буйг шалгах

## Үе шат 18 — Дулааны давхаргууд (migration-гүй)
- [x] 1. `CanvasHeatLayer`: overlayPane дээрх Canvas, pointer-events none, гадны plugin-гүй
- [x] 2. `shared/ubHeatmap.ts`: цаг / гарагаар жигнэсэн нягтаршлын тойм (61 цэг, 6 төрөл); Радарын «🌡️ Нягтаршил» товч, тайлбар
- [x] 3. `/admin → Хэрэглэгчид`: бүсийн зураг («Түүхэн тархалт» / «Одоо онлайн»), тоотой тэмдэг, popup
- [ ] 4. Ойролцоо координаттай 9 эх үүсвэрийг шалгах (Мишээл Экспо, Хүннү Молл, Central Tower, МУИС, УИД, 1-р хороолол, Сансар)
