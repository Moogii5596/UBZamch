# UBZamch MVP — Төлөвлөгөө

"Дуудлага руу хөтөлнө" — Улаанбаатарын таксины жолооч нарт зориулсан mobile-first, dark-mode PWA.

## Стек
Vite + React + TypeScript · Tailwind CSS · leaflet / react-leaflet (OpenStreetMap tile + dark CSS filter, API key-гүй) · lucide-react · localStorage (дараа нь Supabase-ээр солих боломжтой `dataService`)

## Checklist
- [x] 1. PLAN.md, PROGRESS.md үүсгэх
- [x] 2. Vite + React + TS + Tailwind төслийн суурь (zero env vars)
- [x] 3. PWA: `manifest.json`, icon-ууд, theme-color, viewport lock, service worker
- [x] 4. `src/services/dataService.ts` — UB seed data + localStorage, async API
- [x] 5. App shell: брэнд header (`UB` + `Zamch`), доод navigation (4 таб)
- [x] 6. Таб 1 «Радар»: газрын зураг, filter pills, цагийн insight banner, pulse marker, bottom sheet, 👍 баталгаажуулах, Google Maps чиглэл, «Миний байршил»
- [x] 7. FAB «Мэдээлэл оруулах» — 2 товшилттой Waze маягийн мэдээлэл
- [x] 8. Таб 2 «Эвент»: дуусах цагийн countdown, «Газрын зурагт харах», «Очих»
- [x] 9. Таб 3 «Нислэг & Галт тэрэг»: UBN нислэг, Вокзалын галт тэрэг, хурдан чиглүүлэх
- [x] 10. Таб 4 «Ээлж»: таймер, орлого/шатахуун, цэвэр ашиг, ₮/цаг
- [x] 11. `npm run build` — TypeScript/bundler алдаагүй
- [x] 12. Браузерт (mobile viewport) гараар шалгах
- [x] 13. Commit, `main` руу push
- [x] 14. Vercel deploy үүсгэх / шалгах
