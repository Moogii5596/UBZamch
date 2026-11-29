/**
 * «Хэрэглээний статистик илгээх» — энэ төхөөрөмжийн тохиргоо (localStorage). Telemetry, heartbeat хоёулаа
 * илгээх мөчдөө `getUsageStats()`-ийг уншина; UI `useUsageStats()`-ээр сонсоно.
 */
import { useSyncExternalStore } from 'react';
import { USAGE_STATS_KEY, parseUsageStats, serializeUsageStats } from '../../shared/usageStats';

function read(): boolean {
  try {
    return parseUsageStats(localStorage.getItem(USAGE_STATS_KEY));
  } catch {
    return true;
  }
}

let current = read();
const listeners = new Set<() => void>();

export function getUsageStats(): boolean {
  return current;
}

export function setUsageStats(on: boolean): void {
  current = on;
  try {
    localStorage.setItem(USAGE_STATS_KEY, serializeUsageStats(on));
  } catch {
    /* хадгалах боломжгүй — энэ удаад л хүчинтэй */
  }
  for (const l of listeners) l();
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useUsageStats(): boolean {
  return useSyncExternalStore(subscribe, getUsageStats, () => true);
}
