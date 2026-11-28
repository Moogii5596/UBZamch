/**
 * «Хэрэглээний статистик илгээх» тохиргоо (анхдагч: асаалттай). Унтраавал: товчны бүртгэл (beta events) болон
 * heartbeat-ийн ерөнхий бүс илгээгдэхгүй. Heartbeat өөрөө явсаар — өдөр тутмын идэвхтэй төхөөрөмжийн тоо зөв үлдэнэ.
 */
export const USAGE_STATS_KEY = 'ubz.usageStats.v1';

/** Хадгалсан утгаас: зөвхөн 'off' бол унтраалттай; бусад бүх тохиолдолд (хоосон, буруу) асаалттай. */
export function parseUsageStats(raw: string | null | undefined): boolean {
  return raw !== 'off';
}

export function serializeUsageStats(on: boolean): string {
  return on ? 'on' : 'off';
}
