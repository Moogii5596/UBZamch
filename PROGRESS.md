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
