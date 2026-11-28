# UBZamch — Явцын тэмдэглэл

## 2026-11-27
- Репо хоосон байсан. PLAN.md, PROGRESS.md үүсгэв.
- Суурь: Vite 8, React 19, TypeScript 7, Tailwind 4 (`@tailwindcss/vite`), leaflet 1.9, react-leaflet 5, lucide-react.
- PWA: `manifest.json`, 192/512/maskable icon (SVG-ээс Playwright-аар PNG болгов), theme-color, viewport lock, network-first `sw.js`.
- `src/services/dataService.ts`: seed (13 цэг, 6 эвент, 6 нислэг, 4 галт тэрэг) + localStorage (мэдээлэл, баталгаажуулалт, ээлж). Бүх функц async — Supabase руу шилжихэд UI өөрчлөгдөхгүй.
- 4 таб + FAB-ийн 2 алхамт мэдээлэл оруулах цонх бэлэн. Газрын зураг үргэлж mount хэвээр (таб солиход төлөв/хэмжээ алдагдахгүй).
- Бүсийн жагсаалт: даалгаврын текст «Сан…» дээр тасарсан тул `Сансар`, `Баянзүрх`, `Яармаг`-аар гүйцээв.
- `npm run build` — алдаагүй (tsc + vite).
- Playwright-аар 390×780 дэлгэцэд шалгав: 19 цэг, шүүлтүүр, bottom sheet, 👍 (localStorage), GPS fallback, мэдээлэл оруулах, эвентийн countdown (одоо / 20м / 45м / 1ц30м / 3ц / 4ц30м), «Газрын зурагт харах», нислэг/галт тэрэг, ээлжийн тооцоо (reload-ийн дараа хадгалагдсан). Console алдаа 0.
  - Засвар: toast доод sheet-ийн текстийг дарж байсан → дэлгэцийн дээд хэсэгт шилжүүлэв.
  - Тэмдэглэл: sandbox-ийн proxy CartoDB tile-ийг хаадаг тул tile зураг локал шалгалтад ачаалагдаагүй; production дээр шалгана.
- Commit → `main` руу push хийв (ажлын салбар `claude/ubzamch-mvp-build-b0lbfj` мөн адил агуулгатай).
- Vercel: `ubzamch` төсөл үүсгэж GitHub репотой холбов (production branch: `main`, env var байхгүй). Эхний production deploy READY — https://ubzamch.vercel.app (`/` болон `/manifest.json` 200 буцаав).

## Газрын зургийн tile засвар
- Алдаа: CartoDB tile «API KEY REQUIRED» буцаадаг болсон. Засвар: OpenStreetMap стандарт tile (`tile.openstreetmap.org`) + `.leaflet-tile-pane` дээр dark CSS filter.
- Marker 44px → 34px, эрэлтийн тойргийн радиус багасгав, анхны zoom 13 → 14.
- «Демо дата» pill: Радар, Эвент, Нислэг & Галт тэрэг табуудын header-т (Ээлж таб хэрэглэгчийн өөрийн өгөгдөл тул тавиагүй).
- `npm run build` алдаагүй. Sandbox-ийн proxy OSM tile-ийг мөн хаадаг тул tile зургийг локал шалгаж чадаагүй.

## Supabase холболт
- Supabase дансанд 5 төсөл байв (2 идэвхтэй, 3 зогссон). Хэрэглэгчийн сонголтоор `s-project-prod` (ref `phxpprrtmjdhhsfggeob`) ашиглав — public schema хоосон байсан тул өөр ямар ч объектод хүрээгүй.
- Migration `supabase/migrations/0001_ubzamch_schema.sql`: 3 хүснэгт, RLS, RPC, Realtime publication. `0002_ubzamch_seed_reports.sql`: 13 цэг (30 хоногийн хугацаатай).
- Аюулгүй байдал (anon role-оор SQL дээр шалгав): идэвхтэй мөр унших ✔, мэдээлэл нэмэх ✔ (зөвхөн category/title/note/lat/lng багана), `confirmations` өөрөө тавих ✘, шууд UPDATE/DELETE ✘, events/arrivals руу бичих ✘, УБ-аас гадуурх координат ✘. RPC +1 ажиллав. pitstop 24 цаг, бусад 2 цаг. Security advisor: 0 анхааруулга.
- Frontend: env байхгүй эсвэл Supabase хүрэхгүй бол локал жишээ өгөгдөл рүү автоматаар шилжинэ («Демо дата»). Ээлж localStorage-д хэвээр.
- Ангиллын буулгалт: апп `drivers` ↔ DB `crowded`, апп `late` ↔ DB `pitstop`.
- Шалгалт: sandbox-ийн proxy `supabase.co`-г хаадаг тул шууд горимыг Playwright дээр REST хариуг дуурайлгаж шалгав (badge «🟢 Шууд», RPC баталгаажуулалт, insert payload, 60с cooldown, 48px товших талбай, fallback). Жинхэнэ Realtime websocket-ийг эндээс шалгах боломжгүй — production дээр хоёр утсаар шалгах шаардлагатай.
- Vercel: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (publishable key) production/preview/development-д нэмэв.
- Production deploy (commit bcffaee) READY, https://ubzamch.vercel.app руу alias хийгдсэн. Env vars push-ээс өмнө нэмэгдсэн тул build-д орсон.

## Хүргэлт, баг, чат, жолоочийн баталгаажуулалт
- Тусгаарлалт: зөвхөн `ubzamch_*` объект үүсгэв. `auth.*`, Auth тохиргоо, бусад хүснэгтэд хүрээгүй. `pgcrypto` аль хэдийн `extensions` schema-д суусан байсан (`create extension if not exists` юу ч өөрчлөөгүй).
- Migration `0003_ubzamch_pickups_teams_chat.sql`: 6 хүснэгт, 15 нийтийн RPC + 6 дотоод туслах функц, Realtime (`ubzamch_pickups`, `ubzamch_messages`).
- Хандалтын загвар: profiles / teams / team_members / admin_secrets — anon-д бүрэн хаалттай (policy 0). pickups / messages — зөвхөн `scope='public'` мөрийг шууд уншина; багийн дуудлага, багийн чат зөвхөн token шалгадаг RPC-ээр. `ubzamch_public_profiles` view үүсгээгүй — утасны дугаар зөвхөн хүлээн авсан дуудлагын хоёр талд RPC-ээр харагдана.
- Даалгавраас нэмсэн зүйл: `ubzamch_my_state`, `ubzamch_list_pickups`, `ubzamch_list_messages` RPC (унших зориулалттай); PIN 5 удаа буруу бол 15 минут түгжих (хэрэглэгч, админ аль аль нь); нэг хүн нэг дор нэг идэвхтэй дуудлага; минутад 12 мессежийн хязгаар; нэг хүн ≤5 баг.
- Админ PIN-г migration файлд бичээгүй (git-д орохгүй), SQL-ээр тусад нь тохируулав.
- Серверийн тест (anon role, rollback): 39/39 — бүртгэл/нэвтрэлт, буруу PIN, түгжээ, шууд хүснэгтийн хандалт хаалттай, багийн нууцлал, баталгаажаагүй жолооч авах боломжгүй, давхар авах боломжгүй, 7К/10К ганцаар, 5К ≤3, буцааж өгөх, цуцлах, нийтэд нээх, чат.
- Frontend: `src/services/social.ts`, `src/lib/social-context.tsx`, шинэ компонентууд (PickupTab, PickupCard, ChatTab, ScheduleTab, ProfileCard, AuthCard, TeamManager, AdminPage). Багийн өөрчлөлтийг Realtime broadcast «ping» + 15–20 секундын polling-оор шинэчилнэ (ping агуулга зөөхгүй).
- Даалгаврын 3-р хэсэг («Хүргэлт» UX) текст тасарсан тул үлдсэнийг өөрөө зохион бүтээв: 3 алхамт хүсэлтийн маягт (ангилал → хаанаас хаашаа → хэнд), жолоочийн талд миний авсан / багийн / нийтийн жагсаалт.
- UI тест (Playwright, 390×780, RPC-г дуурайлгасан): бүртгэл → жолоочийн хүсэлт → /admin батлах → баг үүсгэх → дуудлага авах → Ирлээ → Дууслаа → унаа дуудах → багийн чат дахь карт → нийтэд нээх → радар дээрх цэг. Алдаа 0.
- Шалгаагүй: sandbox-оос `supabase.co` хүрэхгүй тул бодит сүлжээгээр (ялангуяа Realtime websocket, broadcast) шалгаагүй.
- Production deploy (commit ee89f3d) READY; `/admin` 200 буцааж, шинэ bundle үйлчилж байна.

## Ticket.mn эвентийн синк
- Migration `0004_ubzamch_ticketmn_events.sql`: `ubzamch_events`-д `external_id` (partial unique), `starts_at`, `duration_minutes`, `category`, `ticket_url`, `is_active` + нэмэлтээр `needs_review`, `admin_edited`, `updated_at`. RLS policy-г `alter policy`-оор шинэчлэв (`is_active` ба `ends_at > now() - 2 цаг`). Шинэ `ubzamch_sync_logs`.
- **Даалгавраас зөрсөн шийдвэр — `SUPABASE_SERVICE_ROLE_KEY` нэмээгүй.** Supabase connector service role key буцаадаггүй тул би авч чадахгүй; мөн энэ key нь хуваалцсан prod DB-ийн *бүх* хүснэгтэд RLS-гүй хандах эрх өгнө. Оронд нь `ubzamch_sync_events` RPC: зөвхөн `ubzamch_events` / `ubzamch_sync_logs`-д бичнэ, `CRON_SECRET`-ийн SHA-256 hash-аар хамгаалагдсан (hash нь `ubzamch_admin_secrets.sync_secret_hash`-д). anon шууд бичих эрхгүй хэвээр.
- Синкийн дүрэм: `external_id`-аар idempotent upsert; админ зассан мөрийг (`admin_edited`) дахин дарж бичихгүй; нуусан мөр нуугдсан хэвээр.
- DB тест (anon role, rollback): 15/15 — буруу secret татгалзах, давтан синк давхардуулахгүй, 13:00 + 8 цаг = 21:00 (УБ), админ засвар хадгалагдах, нуух, алдааны лог.
- Scraper: robots.txt-ийг шалгана (`/event` хориглосон бол зогсоно), нүүр хуудаснаас ≤40 эвент, зэрэг 4 хүсэлт, хүсэлт бүр 9с timeout. 0 эвент олдвол HTTP код / HTML урт / JS апп эсэхийг логт бичнэ.
- Parser нь class нэрд бус монгол шошгонд («Хаана», «Хэзээ», «Үргэлжлэх хугацаа», «Үзвэрийн төрөл», «Өдөр, цагаа сонгоно уу») тулгуурладаг.
  - Засвар: слотын хэсгийн доорх тайлбар доторх огноог («борлуулалт 2026.11.01 10:00-аас») үзвэр гэж андуурч байсан → эхний урт мөр дээр зогсдог болгов.
- **Шалгаж чадаагүй:** sandbox-оос `ticket.mn` хүрэхгүй (proxy), орчны сүлжээний зөвшөөрөл хүсэх цонх гар утасны апп дээр гарч ирээгүй. Тиймээс fixture нь даалгаварт өгсөн бүтцээс зохиосон бөгөөд бодит HTML-тэй тулгаагүй. Анхны бодит синкийн үр дүн `/admin → Эвент` дээр харагдана.
- Frontend: `getEvents()` хүснэгтэд мөр байвал түүнийг, хоосон бол жишээ өгөгдлийг буцаана. Бодит мөр байвал badge «🟢 Шууд (Ticket.mn)». Радар дээр зөвхөн 18 цагийн дотор тарах эвент цэгээр гарна. Countdown-ы үг «дуусна» → «тарна».
- Тест: `npm test` 26/26; `npm run build` алдаагүй; Playwright (mock) — Эвент таб, бүлэглэл, fallback, админы синк товч / гараар нэмэх (УБ цаг `+08:00`) / нуух.
- Vercel: `CRON_SECRET` (sensitive, production + preview) нэмэв. `vercel.json`: cron, `maxDuration: 60`; rewrite зөвхөн `/admin` тул `/api/*`-д нөлөөлөхгүй.
- Production deploy (commit ab0177a) READY. `/api/sync-ticketmn` руу эрхгүй хүсэлт 401 буцаасан (хүлээгдсэн). Бодит синк хараахан ажиллаагүй — `/admin → Эвент` дээрх товчоор эсвэл маргаашийн 09:00-ийн cron-оор анх ажиллана.

## /admin «Сүлжээнд холбогдож чадсангүй» — оношилгоо
- Vercel env: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` цэвэр (зай/мөр таслалтгүй, production/preview/development бүгдэд). Түлхүүр, RPC-ийн нэр/параметр, GRANT зөв.
- **Жинхэнэ шалтгаан:** Supabase-ийн API лог дээр `/rest/v1/*` руу очсон БҮХ хүсэлт (анхных нь 14:50 UTC-ээс) HTTP 503 `PGRST002` буцаасан. PostgREST лог: `Failed to load the schema cache using db-schemas=pg_pgrst_no_exposed_schemas` — өөрөөр хэлбэл `s-project-prod` төслийн Data API-д нэг ч schema нээгээгүй (exposed schemas хоосон). Realtime websocket (101) хэвийн.
- Үр дагавар: Радар, Хүргэлт, Чат, Эвент, /admin production дээр хэзээ ч Supabase-тэй холбогдож байгаагүй; Радар чимээгүйхэн жишээ өгөгдөл рүү шилжиж байсан. Өмнөх «шууд» шалгалтууд mock болон SQL түвшнийх байсан тул үүнийг барьж чадаагүй.
- Кодын засвар: env утгыг `.trim()`; RPC алдаанд техникийн дэлгэрэнгүйг (`[функц · HTTP код · PostgREST код · мессеж]`) хавсаргадаг болсон; Радарын «Демо дата ⓘ» badge дээр дарахад яагаад демо байгааг харуулна.
- Үлдсэн: Data API-д schema нээх нь төслийн глобал тохиргоо тул хэрэглэгчийн шийдвэр хүлээж байна.
- Хэрэглэгчийн сонголт: `public`-ийг нээхгүй, тусдаа `ubzamch_api` schema ашиглана.
- Migration `0005_ubzamch_api_schema.sql`: `ubzamch_api` schema — `security_invoker` view 4 (reports, events, pickups, messages) + RPC wrapper 21. Өгөгдөл, дүрэм `public.ubzamch_*`-д хэвээр; wrapper зөвхөн дамжуулна.
- anon тест (rollback) 15/15: view-ээр унших, мэдээлэл нэмэх (pitstop 24 цаг), `confirmations` өөрөө тавих / update / events руу бичих хаалттай, админ ба хэрэглэгчийн RPC wrapper-ууд, алдааны hint (`ubz_auth`) дамжиж байгаа.
- Апп: `createClient(..., { db: { schema: 'ubzamch_api' } })`; sync function `Content-Profile: ubzamch_api`. Realtime `public` хүснэгтүүдийг сонссон хэвээр (Data API-аас хамааралгүй).
- Mock шалгалт: хүсэлт бүр `Accept-Profile/Content-Profile: ubzamch_api` илгээж байна; 503 үед /admin доор `[ubzamch_admin_list_drivers · HTTP 503 · PGRST002 · …]` гэж харагдана.
- **Үлдсэн ганц алхам (хэрэглэгч):** dashboard дээр Exposed schemas-д `ubzamch_api` нэмэх. Үүнээс өмнө production 503 хэвээр.

## Ticket.mn — SPA оношилгоо
- Data API засвар батлагдсан: хэрэглэгч `ubzamch_api`-г нээсний дараа `/admin` нэвтрэлт, синк лог production дээр ажиллав.
- Анхны бодит синк: ticket.mn нүүр хуудас 3,388 тэмдэгтийн JS shell — `/event/{id}` холбоос HTML-д байхгүй. Одоогийн HTML parser тэнд хэрэглэгдэхгүй; эвентүүд JSON API-аас ирдэг.
- Нэмэлт: `api/_discover.ts` — холбоос олдоогүй үед `sitemap.xml` (HTTP код + эхний URL-ууд), `<script src>` жагсаалт, үндсэн 2 хүртэл bundle (тус бүр ≤2MB)-аас API-ийн суурь хаяг / тохиргоо / эвентийн endpoint-уудыг regex-ээр хайж, ≤1500 тэмдэгтийн тайлан гаргана. Тайлан хариу болон `ubzamch_sync_logs.error_message`-д орно.
- `/admin → Эвент`: оношилгоо гүйлгэдэг monospace блокт, «Оношилгоог хуулах» товчтой.
- Тест 33/33 (discover 6, handler-д SPA тохиолдол 1 нэмэгдсэн). Build алдаагүй.
- Дараагийн алхам: хэрэглэгч оношилгоог буцааж илгээсний дараа JSON API-аас шууд уншдаг синк бичих.

## Ticket.mn — JSON API-аас унших
- Оношилгоо: backend `https://tapi0.ticket.mn/`; `index-*.js`-д `baseUrl` тохиргоо ба `/event/`, `/event/date/`, `/v1/client_event/` зэрэг endpoint; `home-shared-*`, `home-route-*` chunk-ууд урьд нь уншигдаагүй.
- Шинэ `api/_ticketapi.ts`: minify хийсэн хувьсагчийг URL болгох (`${Fe}v1` → `https://tapi0.ticket.mn/v1`), bundle бүрээс API зам цуглуулах, жагсаалтын URL-уудыг магадлалаар эрэмбэлэх, JSON-оос эвентийн массив олох, талбарын уян буулгалт (id/title/venue/координат/огноо/sessions/duration/category), `+08:00` хөрвүүлэлт.
- `api/sync-ticketmn.ts`: HTML-д `/event/{id}` байвал хуучин зам; SPA бол → бүх homepage script (index, home-*, ≤5, тус бүр ≤2MB) → baseUrl + замууд → ≤18 жагсаалтын GET (зэрэг 4) → огноогүй эвентүүдийг `…/event/{id}/` дэлгэрэнгүйгээр нөхөх → sitemap-ийн ID-ууд нөөц. Нийт 45с хугацааны хязгаартай.
- Аюулгүй байдал: зөвхөн `*.ticket.mn` хост, зөвхөн GET; login / auth / order / payment / user / seat зэрэг үгтэй замд огт хүрэхгүй.
- 0 эвент гарвал `[API оношилгоо]` (≤2500 тэмдэгт): baseUrl-ууд, олдсон замууд, оролдсон URL бүрийн HTTP код, JSON-ийн түлхүүрүүд, эхний item-ийн ~600 тэмдэгтийн хэсэг, мөр гараагүй шалтгаан (`no-dates` гэх мэт).
- Migration `0006`: `ubzamch_sync_events` логийн уртын хязгаар 2000 → 4000 (бусад нь өөрчлөгдөөгүй).
- Тест 55/55 (JSON API 20 орчим шинэ, handler-д SPA-ийн 2 тохиолдол). Build алдаагүй.
- **Шалгаагүй:** ticket.mn-ийн бодит JSON-ийн талбарын нэрсийг хараагүй — буулгалт нь түгээмэл нэрс дээрх таамаг. Бодит хариуг эхний синкийн үр дүн / оношилгооноос харна.

## Ticket.mn — CDN script ба sitemap-ийн засвар
- Алдаа: ticket.mn bundle-уудаа `cdna.germedia.uk` CDN-ээс түгээдэг; өмнөх хувилбар зөвхөн `*.ticket.mn` хостын script-ийг зөвшөөрч байсан тул бүгдийг хаяж, `scripts / baseUrl / paths: олдсонгүй` болсон. (Миний нэмсэн хязгаарлалтын алдаа.)
- Засвар: script татах хостууд = `ticket.mn`, `*.ticket.mn`, `*.germedia.uk`. API дуудлага `*.ticket.mn`-д хэвээр хязгаарлагдана.
- Fallback: `https://tapi0.ticket.mn`, `https://tapi0.ticket.mn/v1`-ийг үргэлж нэмнэ; bundle-аас зам олдохгүй бол `/v1/client_event/`, `/event/`, `/event/date/`, `/event/{id}/`-г оролдоно (оношилгоонд `(fallback)` гэж тэмдэглэнэ).
- Sitemap: `https://https://www.ticket.mn/...` эвдэрсэн URL-ыг засаж, `/event/{id}`-г бүхэлд нь уншаад тоон ID-аар буурахаар эрэмбэлнэ (шинэ эвент түрүүнд, ≤40).
- Тест 59/59 (CDN script, fallback base, эвдэрсэн sitemap, «bundle унасан → sitemap-ийн шинэ ID-аар дэлгэрэнгүй» тохиолдол). Build алдаагүй.

## Ticket.mn — байршил тогтоох
- Бодит синк амжилттай: `ticket.mn/v1/event/{id}/` дэлгэрэнгүй endpoint-оор 40 хуудас, 42 үзвэр; Радар «🟢 Шууд». Гэвч 42 бүгд «Тодорхойгүй газар» (хотын төв дээр давхарласан) — байршлын талбарын нэр миний таамагласан жагсаалтад байгаагүй.
- Бодит JSON ирээгүй тул ерөнхий шийдэл: `walkForVenue` эвентийн JSON-ийг (үндэс + sessions/dates дотор, 5 түвшин) гүйж venue / hall / location / place / address / stage / танхим / байршил түлхүүрүүдээс нэр, `lat/lng` объект, координатын хос ("106.93, 47.90", `[lat, lng]`), Google Maps холбоос/iframe-ийг цуглуулна. Дараалал: лавлах таарах → JSON координат → тайлбар доторх «Хаана:» → тайлбар/зохион байгуулагч доторх урт (≥8 тэмдэгт) alias.
- `matchVenue(text, minAliasLength)`: чөлөөт текстэд «цирк», «стө» мэт богино alias санамсаргүй таарахгүй.
- Байршил тогтоогдоогүй эвент үлдвэл синк амжилттай байсан ч `[Байршлын схем]` (≤800 тэмдэгт: түлхүүрүүд, байршилтай холбоотой талбарууд, `*_id`, эхний session) оношилгоонд орно.
- Дахин синк хийхэд өмнөх «Тодорхойгүй газар» мөрүүд шинэчлэгдэнэ (`external_id`-аар upsert; админ зассан мөр хэвээр).
- `api/_venues.ts`-д шинэ газар нэмээгүй — бодит JSON / схемээс газрын нэрс харагдсаны дараа нэмнэ.
- Тест 67/67, build алдаагүй. Бодит ticket.mn JSON-той тулгаагүй хэвээр.

## Ticket.mn — байршлын хоёрдогч endpoint
- Бодит схем (хэрэглэгчээс): `/v1/event/{id}/` → `id, name, slug, seatmap_type, is_free, poster_w, poster_s, description, eventdates, author_name, author_type, duration, duration_by, category, category_en, age_arrangement`; `eventdates[0]` → `id, date, ready, is_upcoming, seatmap_type, poster, description, seatmap_background`. Байршлын талбар огт байхгүй — 42-оос 39 нь «Тодорхойгүй газар» (3 нь тайлбарын текстээр таарсан).
- Шинэ: `index-*.js` доторх lazy chunk-уудыг (dynamic import, `__vite__mapDeps`) CDN хаягаар нь тооцож, `event`-тэй нэртэйг түрүүлж ≤4-ийг татна. Замын хайлтад `date / datx / hall / venue / location / place / w3w` болон `…?event=${id}` маягийн query загвар нэмэгдсэн.
- Байршил нөхөх дараалал: (1) жагсаалт/дэлгэрэнгүй хариу бүрээс байршлын зураглал (`e:{eventId}`, `d:{eventdateId}`) цуглуулах → (2) үлдсэнд нь хоёрдогч загваруудыг (`/event/date/{id}/`, `/event/datx/{id}/`, chunk-аас олдсон бусад) эвентийн ID болон үзвэрийн өдрийн ID-аар туршиж (≤14 оролдлого), байршил буцаасныг нь бүх эвентэд хэрэглэх.
- `duration` + `duration_by`: нэгжийг (цаг/ц/hour/h, минут/мин/min/m, өдөр/day) шууд уншина. Нэгж тодорхой ч утга боломжгүй (30 цаг) бол таамаглахгүй, ангиллын default.
  - Засвар (тестээр илэрсэн): «30 цаг»-ийг 30 минут гэж уншиж байсан.
- Байршил олдохгүй хэвээр бол `[Байршлын схем — байршлын endpoint олдсонгүй]` (≤2500): татсан lazy chunk-ууд + бусад chunk-ийн нэрс, бүх зам, туршсан endpoint бүрийн HTTP код / түлхүүрүүд / эхний 300 тэмдэгт.
- Тест 84/84, build алдаагүй. Хоёрдогч endpoint-ийн бодит нэр, хариуны бүтцийг хараагүй хэвээр — дараагийн синк харуулна.

## Ticket.mn — `/v1/v1/` алдаа ба high-signal endpoint-ууд
- Алдаа (миний код): `ticket.mn/v1` суурь + `/v1/eventdates/…` зам → `ticket.mn/v1/v1/…` (404). 14 оролдлого бүгд үүнд үрэгдэж, жинхэнэ нийтийн замд хүрээгүй.
- Засвар: `joinUrl` — суурь `/vN`-ээр төгсөж зам `/vN/`-ээр эхэлбэл давхардуулахгүй; өөр хувилбар бол замынхыг авна; `…/api` + `api/halls/` мөн адил. Sync-ийн үүсгэдэг бүх URL-д `/vN/vN/` байхгүйг тестээр шалгадаг.
- Хориглосон замд нэмсэн: staff, report, client, giftcard, ticketpdf (admin, order, auth өмнө нь байсан). `/v1/client_event/` fallback-ийг `/v1/ub_event/`-ээр сольсон.
- High-signal endpoint-уудыг ЭХЭНД туршина (`ticket.mn` + `tapi0.ticket.mn`):
  - Жагсаалт: `/v1/ub_event/`, `/v1/event/datx/`, `/v1/event/date/`, `/meta/events/`, `/v1/meta/events/`, `/meta/eventdates/`, `/v1/meta/eventdates/`. Эвент + байршил хоёуланг буцаавал шууд ашиглана (эвент тус бүрийн дуудлагагүй).
  - Per-event / per-date: `/v1/event/date/{id}/`, `/v1/event/datx/{id}/`, `/v1/edtd/{id}/` (эвентийн ба үзвэрийн өдрийн ID-аар), `/v1/event/ula/{event_id}/`, `/event/ula/{event_id}/`. Зэрэг туршиж, дарааллаар эхний байршил буцаасныг бүх эвентэд хэрэглэнэ.
  - Хариу зөвхөн байршлын ID (`hall: 12`) агуулвал `api/halls/{id}/`-аар нэр, координатыг авна (кэштэй).
- Оношилгоо (байршилгүй эвент үлдсэн үед): `paths(…)`, `lazy chunks` давтахгүй. Оролдлого бүр нэг мөр `GET URL → статус | keys | 200 тэмдэгт` (хязгаарт багтахгүй бол snippet-ийг жигд богиносгоно, мөр хасахгүй) + `event-*`, `eventdate-*`, `home-shared-*` chunk-ийн RTK `url:` / `query:` мөрүүд. Нийт ≤3800 тэмдэгт (DB 4000 хадгална).
- Тест 101/101, build алдаагүй. Эдгээр endpoint-ийн бодит хариуг хараагүй хэвээр.

## Ticket.mn — таамаглахаа зогсоож, эх кодыг унших
- Үр дүн (хэрэглэгчээс): `/v1/ub_event`, `/v1/event/date`, `/v1/event/datx`, `/meta/events` (хоёр хост дээр) бүгд 404; `/v1/edtd`, `/v1/event/ula` 401; `url/query: олдсонгүй` (RTK тодорхойлолтууд `index-*.js`-д байсан ч би зөвхөн event/home chunk-аас хайж байсан); `baseUrl` тайлагдаагүй.
- Хассан: дээрх бүх таамаг (404 / 401 буцаасан тул дахин асуухгүй), fallback зам дахь `ub_event`, `event/date`.
- Шинээр туршина (`paths(44)`-д байсан ч `/v1`-гүйгээр `https://ticket.mn` дээр туршигдаагүй): жагсаалт `api/show/`, `api/halls/`; дэлгэрэнгүй `api/show/{id}/`, `event/date/{id}/`, `event/datx/{id}/` — эвентийн болон үзвэрийн өдрийн ID-аар. Байршил буцаавал бүх эвентэд шууд хэрэглэнэ. `api/halls/` жагсаалт ирвэл танхимын ID → нэр/координатыг урьдчилан санана.
- `baseUrl` тайлалт: хувьсагч харьцангуй утгатай (`"/"`, `"/api/"`, `"/v1/"`) байвал сайтын origin-д харгалзуулна (өмнө нь зөвхөн бүтэн `https://…` literal-ийг таньдаг байсан).
- Оношилгоо `[Байршлын схем — эх код]` (≤3800): шинэ оролдлогуудын мөрүүд (хуучин 404-үүд байхгүй) + ticket.mn-ийн bundle-ийн яг түүхий код:
  - `index-*.js`: `baseUrl` / `fetchBaseQuery` орчмын ~250 тэмдэгт; эвент/show/hall/venue/place/map/home дурдсан `endpoints:` / `build.query` / `query:` орчим.
  - `event-*`, `eventdate-*`, `home-*`: «Хаана», «Байршил» (мөн `Х…` escape хэлбэр), `what3words`, `w3w`, `google.com/maps`, `…Query(` орчмын ~220 тэмдэгт.
  - Хэсэг бүрээс ээлжлэн нэмж хязгаарыг дүүргэнэ.
- Тест 109/109, build алдаагүй.

## Ticket.mn — `palace` / `map_url` ба `upcoming_v3`
- Эх кодын оношилгооноос (хэрэглэгч): home chunk эвентийг `{...iE(g), eds: w, prices: P, palace: b?.palace, palace_en: b?.palace_en, w3w: b?.w3w, map_url: b?.map_url}` гэж угсардаг; `index-*.js`-д `getMaplessDrf: query: t => \`upcoming_v3/d/${t}/\``.
- Хассан (404 байсан): `api/show/`, `api/halls/` жагсаалт, `event/date/`, `event/datx/`. Мөн ID шаарддаг загварыг ID-гүйгээр «жагсаалт» болгон асуудаг байсныг зогсоов; эвентийн өөрийнх нь дэлгэрэнгүй замыг байршлын эх сурвалж гэж дахин асуухгүй.
- Эх сурвалжийн дараалал:
  1. `https://ticket.mn/v1/upcoming_v3/` + тайлагдсан baseUrl бүр дээрх `upcoming_v3/`.
  2. home-shared / home-route chunk-ийн кодоос уншсан өгөгдлийн URL-ууд (`fetch(…)`, `.json`, `upcoming`, `files/`, `media/`; `${Var}`-г хувьсагчийн утгаар орлуулна) — зөвхөн `*.ticket.mn` / `*.germedia.uk`, хувийн замгүй, ≤8.
  3. Эдгээр нь ≥20 огноотой эвент өгвөл sitemap + эвент тус бүрийн дуудлага хийхгүй (анхдагч эх сурвалж). Үгүй бол өмнөх шиг sitemap-ийн шинэ ID-уудаар нөхнө.
  4. Байршилгүй үлдсэн эвентэд `upcoming_v3/d/{eventdate_id}/`, дараа нь `{event_id}`.
- Mapper: `palace`, `palace_en` → лавлахтай тулгана; `map_url` (Google Maps / My Maps `ll=`, `q=`, `@`, `!3d!4d`) → координат; `eds` → үзвэрийн өдрүүд. Тусдаа `{ "14052": {palace…} }` маягийн ID-аар түлхүүрлэсэн map-ийг эвент / үзвэрийн өдрийн ID-аар нэгтгэнэ. `w3w`-г координат болгохгүй (what3words API шаардана).
- Оношилгоо `[Байршлын схем — palace эх сурвалж]` (зөвхөн байршилгүй эвент үлдвэл): `palace:b==null…`-ийн ӨМНӨХ 600 тэмдэгт (хувьсагч бүрээр), home chunk-ийн өгөгдлийн бүх string, зөвхөн шинэ URL + `upcoming_v3` оролдлогуудын мөр.
- Тест 117/117, build алдаагүй. `upcoming_v3` болон home dataset-ийн бодит хариуг хараагүй хэвээр.

## Ticket.mn — нэг хүсэлттэй, цэвэр синк
- Нээлт (хэрэглэгчээс): `GET https://ticket.mn/v1/upcoming_v3/` 200, нэг хариунд `events`, `eventdates`, `hall`, `categories`, `museums`, `museums_eds`. `eventdate.event_id → event.id`, `eventdate.hall_id → hall.id`; `palace`, `palace_en`, `w3w`, `map_url` нь `eventdate` дээр. 33/90 таарсан; үлдсэн 57 нь лавлахад байхгүй 7 газар + Дарханы 2 газар.
- `api/sync-ticketmn.ts`-г бүхэлд нь дахин бичив: ticket.mn руу яг 1 GET. Sitemap, JS bundle/chunk, эвент тус бүрийн хүсэлт, probe, оношилгооны код бүгд хасагдсан (`api/_discover.ts`, `_ticketapi.ts`, `_ticketmn.ts` болон тэдгээрийн тест устсан; ~1900 мөр → ~480).
  - robots.txt-ийн тусдаа шалгалтыг мөн хассан («нэг хүсэлт» шаардлагын дагуу).
- `api/_upcoming.ts` (цэвэр функц): events × eventdates × hall × categories нийлүүлэлт; байршил ҮЗВЭРИЙН ӨДӨР БҮРЭЭР (олон газартай эвент зөв); `duration` + `duration_by`; +08:00; музейг уншихгүй; массив эсвэл ID-аар түлхүүрлэсэн map аль алиныг хүлээн авна.
- `api/_venues.ts`: Латин a b c e h k m o p t x y → Кирилл хэвшүүлэлт (alias-ууд ч мөн адил хэвшдэг тул `UB Palace` хэвээр таарна); 7 шинэ газар; `provinceInVenue` / `provinceInTitle` / `inUbBounds` (47.70–48.10, 106.50–107.30).
  - Шүүлтийн дүрэм: лавлахад байгаа УБ-ын газар бол хэзээ ч шүүхгүй → координат байвал хүрээгээр шийднэ → үгүй бол газрын нэр дэх аймаг/хотын үг, эсвэл гарчгийн хоёрдмол утгагүй хэлбэр («Дархан хот», «Дарханд», `Darkhan`).
  - Гарчгаас дан нэрээр шүүхгүй: «Дархан аварга» (бөхийн цол), «Булган» (хүний нэр), «Туул мөрөн» зэрэг УБ-ын эвентэд элбэг. «Сүхбаатар» жагсаалтад ороогүй.
- Migration `0007_ubzamch_sync_replace.sql`: `sync_hidden` багана + `ubzamch_sync_events_v2(…, p_replace)` (public + `ubzamch_api` wrapper). Эрүүл синкийн дараа (≥5 хүчинтэй мөр) одоогийн жагсаалтад байхгүй, `source = 'ticket.mn'`, админ засаагүй мөрүүдийг `is_active = false, sync_hidden = true` болгоно. Дахин гарч ирвэл автоматаар сэргээнэ; админы нуусан мөр нуугдсан хэвээр; гараар нэмсэн / зассан мөрд хүрэхгүй. Хуучин `ubzamch_sync_events` (v1) үлдсэн ч ашиглагдахгүй.
  - DB тест (anon, rollback): буруу secret татгалзах; 8 → 6 болоход 2 мөр нуугдах; админ зассан гарчиг хадгалагдах; гар эвент идэвхтэй хэвээр; дахин гарч ирэхэд сэргэх, админы нуусан нь сэргэхгүй; 3 мөртэй жижиг жагсаалт юу ч нуухгүй; бодит 90 мөр хөндөгдөөгүй.
- Муу хариу (HTTP алдаа, JSON биш, бүтэц өөрчлөгдсөн, 0 үзвэр) ирвэл `p_replace = false` — байгаа мөрүүдийг нуухгүй, шалтгааныг лог-д бичнэ.
- `/admin`: серверийн нэг мөр тайлан — «Дууслаа: X удахгүй болох УБ үзвэр хадгаллаа (Y орон нутаг алгассан, Z хуучирсан мөр нуусан)»; доор нь «Байршил шалгах …», «Орон нутаг гэж алгассан …».
- Тест 40/40 (upcoming 26, venues 7, handler 7), build алдаагүй. Хуучин 117 тестийн ихэнх нь устгасан кодынх байсан.
- **Шалгаагүй:** `upcoming_v3`-ийн бодит хариуг өөрөө хараагүй; талбарын нэрс хэрэглэгчийн мэдээлэл болон өмнөх `/v1/event/{id}/` схемд тулгуурласан (`eventdate.date`, `event.name`, `event.category`).

## Ticket.mn — сүүлийн өнгөлгөө
- Бодит синк (хэрэглэгчээс): нэг хүсэлттэй синк цэвэр ажилласан; Дархан 2 алгассан; «Байршил шалгах» 8 болсон (УБ-ын 4 газар + гадаадын 4: `SINGAPORE`, `Tokyo-Japan`, `HONGKONG-MACAO`, `HONGKONG`).
- `api/_venues.ts`: Улсын цирк-д `asa arena` / `аса арена` alias; шинээр Тэнгис кино театр, Улаанбаатар театр (чуулга), ITC таур / Ballroom ZU.
- Гадаадын шүүлт `overseasInVenue`: ЗӨВХӨН газрын нэрэнд (palace, palace_en, hall), гарчигт хэзээ ч биш. Лавлахад таарсан УБ-ын газар бол шүүхгүй. `usa` зэрэг богино товчлол хоёр талын заагтай.
  - Нэмэлт хамгаалалт (миний нэмсэн): нэрэнд гудамж / ресторан / паб / клуб / караоке / lounge / bar / кафе / бургер гэсэн үг байвал гадаад гэж үзэхгүй — «Сөүлийн гудамж», «Tokyo ресторан» мэт УБ-ын газар хасагдахаас сэргийлнэ. Эдгээр үг үгийн эхнээс таарах ёстой («Republic» доторх `pub` тооцохгүй).
- Тайлангийн үг: «орон нутаг / гадаад алгассан».
- Тест 47/47, build алдаагүй.

## Өнөөдрийн эвентийн суудлын дүүргэлт
- Бодит синк (хэрэглэгчээс): «Байршил шалгах» 0, `upcoming_v3` синк ажиллаж байна.
- Ёс зүйн хязгаарууд (кодод хатуу тогтоосон): зөвхөн ойрын 24 цагт эхлэх / үргэлжилж буй, суудлын зураглалтай үзвэр; нэг синкт ≤15 үзвэр, ≤18 хүсэлт; зөвхөн нэвтрэлтгүй GET; 401 / 403 буцаасан endpoint-ийг тэр дор нь орхино; яг зарагдсан тоог хадгалахгүй, буцаахгүй, харуулахгүй.
- `api/_seats.ts` (цэвэр): `scanSeatJson` — бүсийн нийт/үлдсэн тоо болон тус тусын суудлын төлөвийг тоолно; `occupancyFromStats` / `occupancyFromPct`; `roundPct` (5%), `roundCrowd` (500-аас дээш 50-аар, доош 10-аар); `demandLevel` (өндөр ≥65% эсвэл ≥800; дунд 30–64% эсвэл 250–799; бага бусад); `isMapless`.
  - Төлөв нь тоон код зэрэг тайлагдахгүй бол ТААМАГЛАХГҮЙ: `fill_pct` хоосон үлдээж, төлөвийн тархалт + нэг суудлын жишээг `[Суудлын оношилгоо]`-д гаргана.
- Синк: эхлээд `upcoming_v3`-ийн eventdate дээр суудлын тоо / хувь шууд байгаа эсэхийг үзнэ (нэмэлт хүсэлтгүй). Үгүй бол `…/v1/eventdates/{id}/mixed-seatmap/`, дараа нь `…/v1/upcoming_v3/d/{id}/`-г эхний ≤3 үзвэр дээр туршиж, ажилласныг нь үлдсэнд нь нэг нэг хүсэлтээр хэрэглэнэ. JS bundle задлахгүй (өмнөх алхамд хассан хэвээр).
- Mapless (`no_seatmap`, `no_scheme`) эсвэл суудлын мэдээлэл аваагүй үзвэр: `api/_venues.ts`-ийн анхдагч тоо (эсвэл танхимын `capacity`) хэвээр.
- Migration `0008_ubzamch_fill_pct.sql`: `fill_pct int (0–100)`, `fill_checked_at`; `ubzamch_sync_events_v2` (ижил signature) `fill_pct` бичнэ — суудлын мэдээлэлгүй дараагийн синк өмнөх утга болон түүнд харгалзах хүний тоог хадгална; `ubzamch_api.ubzamch_events` view-д `fill_pct` нэмэгдсэн. DB тест (anon, rollback) 5/5.
- UI: Эвент карт «Дүүргэлт: ~75% · ~1,600 хүн» + «Эрэлт өндөр / дунд / бага»; Радарын эвентийн цэгийн «Түвшин» дүүргэлтээс (мэдэгдэхгүй бол урьдын адил «Өндөр»).
- Тест 76/76 (seats 22, handler-д суудлын 4 тохиолдол, upcoming-д 3), build алдаагүй.
- **Шалгаагүй:** суудлын endpoint-ийн бодит хариуг хараагүй — аль URL нийтэд нээлттэй, төлөв нь ямар хэлбэртэйг эхний бодит синк харуулна.
- **Анхаарах:** cron өдөрт нэг удаа (09:00 УБ) ажилладаг тул автомат дүүргэлт нь өглөөний зураг; оройн тоглолтын дүүргэлт түүнээс хойш өснө. `/admin`-ийн синк товч дарахад шинэчлэгдэнэ.
