/**
 * Аль орчинд ажиллаж байгааг build-ийн үед тодорхойлно.
 * Vercel-ийн Preview орчинд `VITE_APP_ENV=staging` гэж тохируулсан; production-д хоосон.
 */
export const IS_STAGING = (import.meta.env.VITE_APP_ENV as string | undefined)?.trim() === 'staging';

/** Staging дээр хайлтын системд индекслэгдэхгүй болгож, tab-ийн гарчгийг ялгана. */
export function markStagingDocument(): void {
  if (!IS_STAGING) return;
  const meta = document.createElement('meta');
  meta.name = 'robots';
  meta.content = 'noindex, nofollow';
  document.head.appendChild(meta);
  if (!document.title.startsWith('[STAGING]')) document.title = `[STAGING] ${document.title}`;
}
