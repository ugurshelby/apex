import { revalidateTag } from 'next/cache';

/**
 * Drops the cached pages that carry one of `tags` (lib/cache/pageCache.ts) after a cron wrote new data.
 * Nothing is rebuilt here: each page renders again on its next request. Never drop the whole site: every
 * page a crawler then touches is a new render and a new ISR write. Outside a Next request (unit tests)
 * `revalidateTag` throws; that is logged and reported as false, never fatal for the cron.
 */
export function revalidatePages(source: string, tags: readonly string[]): boolean {
  if (tags.length === 0) return false;
  try {
    for (const tag of tags) revalidateTag(tag, { expire: 0 });
    return true;
  } catch (err) {
    console.warn(`[${source}] page revalidation skipped:`, err instanceof Error ? err.message : String(err));
    return false;
  }
}
