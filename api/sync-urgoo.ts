/**
 * /api/sync-urgoo — new.urgoo.mn (Өргөө кино театр)-ийн НИЙТИЙН хуваариас салбар тус бүрийн «тарах
 * давалгаа»-г `ubzamch_events`-д (source = 'urgoo.mn') бичнэ. /schedule ба /cinemas нь Next.js App Router
 * хуудас тул өгөгдөл `self.__next_f.push(...)` flight дотор ирдэг. Дэлгэрэнгүй: api/_cinemaSync.ts.
 */
import { cinemaSyncHandler } from './_cinemaSync.js';
import { URGOO } from './_cinemaSite.js';

export default cinemaSyncHandler(URGOO);
