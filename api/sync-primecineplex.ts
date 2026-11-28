/**
 * /api/sync-primecineplex — www.primecineplex.mn-ийн НИЙТИЙН хуваариас салбар тус бүрийн «тарах давалгаа»-г
 * `ubzamch_events`-д (source = 'primecineplex.mn', id угтвар `prime:`) бичнэ. Дэлгэрэнгүй: api/_cinemaSync.ts.
 */
import { cinemaSyncHandler } from './_cinemaSync.js';
import { PRIME } from './_cinemaSite.js';

export default cinemaSyncHandler(PRIME);
