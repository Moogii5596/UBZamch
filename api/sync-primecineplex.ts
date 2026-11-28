/**
 * /api/sync-primecineplex — www.primecineplex.mn-ийн нүүр хуудасны SSR HTML-ээс салбар тус бүрийн «тарах
 * давалгаа»-г `ubzamch_events`-д (source = 'primecineplex.mn', id угтвар `prime:`) бичнэ.
 * robots.txt + нүүр хуудас (+ маргаашийн нийтийн хуудас байвал 1). Дэлгэрэнгүй: api/_cinemaSync.ts.
 */
import { cinemaSyncHandler } from './_cinemaSync.js';
import { PRIME } from './_cinemaSite.js';

export default cinemaSyncHandler(PRIME);
