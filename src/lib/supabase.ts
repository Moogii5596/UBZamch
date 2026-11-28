import { createClient } from '@supabase/supabase-js';

// .trim(): env утгад санамсаргүй орсон мөр таслалт / зай нь хүсэлтийг чимээгүй эвддэг.
const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim().replace(/\/+$/, '');
const key = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();

/** Аль env хувьсагч дутуу байгааг хэлнэ (оношилгоонд). */
export const supabaseConfigError: string | null =
  url && key
    ? null
    : `Тохиргоо дутуу: ${[!url && 'VITE_SUPABASE_URL', !key && 'VITE_SUPABASE_ANON_KEY'].filter(Boolean).join(', ')}`;

/**
 * Supabase төслийн Data API-д зөвхөн энэ schema нээлттэй (public хаалттай).
 * Дотор нь ubzamch_* хүснэгтүүдийн view болон RPC-ийн нимгэн wrapper-ууд бий.
 */
export const API_SCHEMA = 'ubzamch_api';

function makeClient(u: string, k: string) {
  return createClient(u, k, { auth: { persistSession: false }, db: { schema: API_SCHEMA } });
}

/**
 * Supabase client. Env хувьсагч тохируулаагүй бол `null` — энэ үед апп
 * локал жишээ өгөгдөл (seed + localStorage) дээр ажиллана.
 */
export const supabase: ReturnType<typeof makeClient> | null = url && key ? makeClient(url, key) : null;

/** Түүхий fetch-д (хуудас хаагдах үеийн keepalive хүсэлт) хэрэгтэй холболтын мэдээлэл; тохируулаагүй бол null. */
export const supabaseRest: { url: string; key: string } | null = url && key ? { url, key } : null;
