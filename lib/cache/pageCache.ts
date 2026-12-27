import { unstable_cache } from 'next/cache';
import {
  getSessionDurationMs,
  raceStartMs,
  weekendSessionChips,
  CURRENT_SEASON,
  RACE_LIVE_WINDOW_MS,
  type CalendarRace,
} from '@/lib/f1Calendar';
import { AFTER_RACE_WINDOW_MS } from '@/lib/home/weekendPhase';

/**
 * Cache policy of the ISR pages.
 *
 * Every page render costs function CPU and ISR writes, and the archive has thousands of URLs, so a page is
 * rebuilt because its data changed (cache tag) or because the clock moved it to another state (session start or
 * end), not on a short timer. The `revalidate` constant of a route is only the upper bound.
 */
export const CACHE_TAGS = {
  /** Pages that show the season in progress; dropped by sync-f1 when stored data really changed. */
  currentSeason: 'apex-current-season',
  /** Home wire and news list; dropped by sync-news when a story changed. */
  news: 'apex-news',
  /** Pages outside the season that show archive photos; dropped by sync-media when an image was added. */
  media: 'apex-media',
  /** One story page. */
  story: (id: string) => `apex-story-${id}`,
} as const;

/** Upper bound for a current-season page, in case an invalidation is missed. */
export const CURRENT_SEASON_MAX_AGE_S = 86_400;
/**
 * A page built from a stale row (the background refresh has replaced it by then) or after a failed read is
 * rebuilt soon, so an outage is never kept for the route's full lifetime.
 */
export const STALE_DATA_MAX_AGE_S = 600;
const MIN_AGE_S = 60;

/**
 * Attaches tags and a shorter lifetime to the page being rendered. A page inherits both from the cached
 * functions it calls, which is the only way to set them per URL (route segment config is per file).
 * Never throws: outside a Next request (scripts, unit tests) there is no page to configure.
 */
export async function setPageCache({ tags = [], maxAge }: { tags?: string[]; maxAge: number }): Promise<void> {
  try {
    // maxAge stays out of the key: it is a countdown on some pages and would write a new entry per render.
    await unstable_cache(() => Promise.resolve(true), ['page-cache', ...tags], { tags, revalidate: maxAge })();
  } catch {
    // no Next cache in this context
  }
}

/** For read paths: the page being rendered misses data or shows an old row, so it is rebuilt soon. */
export async function expirePageSoon(): Promise<void> {
  await setPageCache({ maxAge: STALE_DATA_MAX_AGE_S });
}

/** Tags a page that shows `season` when that season can still change; archive seasons keep the route's long lifetime. */
export async function cacheSeasonPage(season: number, maxAge: number = CURRENT_SEASON_MAX_AGE_S): Promise<void> {
  // The previous season counts too: until the new one has standings, pages without a year still show it.
  if (season < CURRENT_SEASON - 1) return;
  await setPageCache({ tags: [CACHE_TAGS.currentSeason], maxAge });
}

/**
 * Seconds until the calendar next changes what a page shows (a session starts or ends, the post-race window
 * closes), clamped to [60, maxAge]. Lets a page live for hours and still switch to "live" on time.
 */
export function secondsToNextPhase(races: readonly CalendarRace[], nowMs: number, maxAge: number): number {
  let next = Infinity;
  const consider = (t: number) => {
    if (t > nowMs && t < next) next = t;
  };
  for (const race of races) {
    for (const chip of weekendSessionChips(race)) {
      consider(chip.startMs);
      consider(chip.startMs + getSessionDurationMs(chip.id));
    }
    const start = raceStartMs(race);
    if (start !== null) consider(start + RACE_LIVE_WINDOW_MS + AFTER_RACE_WINDOW_MS);
  }
  const seconds = Math.ceil((next - nowMs) / 1000);
  return Math.min(maxAge, Math.max(MIN_AGE_S, seconds));
}
