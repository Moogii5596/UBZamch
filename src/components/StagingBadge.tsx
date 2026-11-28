import { IS_STAGING } from '../lib/appEnv';

/** Дэлгэцийн дээд ирмэг дэх жижиг тэмдэг: production-той андуурахгүйн тулд зөвхөн staging дээр гарна. */
export function StagingBadge() {
  if (!IS_STAGING) return null;
  return (
    <div
      data-testid="staging-badge"
      aria-label="Staging орчин"
      className="pointer-events-none fixed left-1/2 z-[2000] -translate-x-1/2 rounded-b-md bg-amber-400 px-2 py-px text-[10px] font-bold leading-4 tracking-widest text-black shadow"
      style={{ top: 'env(safe-area-inset-top, 0px)' }}
    >
      STAGING
    </div>
  );
}
