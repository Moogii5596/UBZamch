import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// .trim(): env утгад санамсаргүй орсон мөр таслалт / зай нь хүсэлтийг чимээгүй эвддэг.
const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim().replace(/\/+$/, '');
const key = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();

/** Аль env хувьсагч дутуу байгааг хэлнэ (оношилгоонд). */
export const supabaseConfigError: string | null =
  url && key
    ? null
    : `Тохиргоо дутуу: ${[!url && 'VITE_SUPABASE_URL', !key && 'VITE_SUPABASE_ANON_KEY'].filter(Boolean).join(', ')}`;

/**
 * Supabase client. Env хувьсагч тохируулаагүй бол `null` — энэ үед апп
 * локал жишээ өгөгдөл (seed + localStorage) дээр ажиллана.
 */
export const supabase: SupabaseClient | null =
  url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
