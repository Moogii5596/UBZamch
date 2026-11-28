/**
 * /api/sync-urgoo — new.urgoo.mn/schedule (Өргөө кино театр)-ийн НИЙТИЙН хуваариас салбар тус бүрийн «тарах
 * давалгаа»-г `ubzamch_events`-д (source = 'urgoo.mn') бичнэ. robots.txt + /schedule гэсэн хоёрхон GET:
 * бүх үзвэр хуудасны RSC flight (`self.__next_f.push`) дотор ирдэг. Дэлгэрэнгүй: api/_cinemaSync.ts.
 */
import { cinemaSyncHandler } from './_cinemaSync.js';
import { URGOO } from './_cinemaSite.js';

export default cinemaSyncHandler(URGOO);
