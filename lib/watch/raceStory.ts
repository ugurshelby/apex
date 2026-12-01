/**
 * Race story watchdog (Faz 21.10).
 *
 * Called on each `notify-sessions` cron tick: for any race that finished at
 * least 2 hours ago (within the past 7 days) and still has no `race_stories`
 * row, tries `buildRaceStory` at most once per hour (Upstash Redis cooldown
 * with in-memory fallback). If the row is still missing afterwards, logs
 * `[watch] race story missing` and reports to Sentry when SENTRY_DSN is set.
 */

import * as Sentry from '@sentry/nextjs';
import { Redis } from '@upstash/redis';
import { RACE_LIVE_WINDOW_MS, raceStartMs, type CalendarRace } from '@/lib/f1Calendar';
import { buildRaceStory, type BuildStoryStatus } from '@/lib/pulse/buildStory';
import { getSupabaseAdmin } from '@/lib/supabase';

/** Wait this long after race finish before treating a missing story as late. */
export const WATCH_AFTER_FINISH_MS = 2 * 60 * 60 * 1000;
/** Stop watching a race once this much time has elapsed since lights-out. */
export const WATCH_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
/** Cooldown between watchdog build attempts for the same round (seconds). */
export const WATCH_COOLDOWN_S = 3_600;

const memoryCooldown = new Map<string, number>();

export interface WatchDeps {
  hasStory(season: number, round: number): Promise<boolean>;
  claimAttempt(season: number, round: number, nowMs: number): Promise<boolean>;
  build(season: number, round: number): Promise<BuildStoryStatus>;
  reportMissing(season: number, round: number): void;
}

export interface WatchResult {
  checked: number;
  retried: number[];
  missing: number[];
}

async function defaultHasStory(season: number, round: number): Promise<boolean> {
  const { data, error } = await getSupabaseAdmin()
    .from('race_stories')
    .select('round')
    .eq('season', season)
    .eq('round', round)
    .eq('session', 'race')
    .maybeSingle();
  if (error) {
    console.warn(`[watch] race_stories read failed (${String(season)}/${String(round)}): ${error.message}`);
    // Fail quiet on DB outage rather than firing a storm of builds.
    return true;
  }
  return data !== null;
}

async function defaultClaimAttempt(season: number, round: number, nowMs: number): Promise<boolean> {
  const key = `apex:watch:race-story:${String(season)}:${String(round)}`;
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (url && token) {
    try {
      const redis = new Redis({ url, token });
      const res = await redis.set(key, String(nowMs), { nx: true, ex: WATCH_COOLDOWN_S });
      return res === 'OK';
    } catch (err) {
      console.warn('[watch] redis cooldown failed, using memory fallback:', err instanceof Error ? err.message : err);
    }
  }
  const expiresAt = memoryCooldown.get(key) ?? 0;
  if (expiresAt > nowMs) return false;
  memoryCooldown.set(key, nowMs + WATCH_COOLDOWN_S * 1000);
  return true;
}

function defaultReportMissing(season: number, round: number): void {
  console.error('[watch] race story missing', { season, round });
  if (process.env.SENTRY_DSN?.trim()) {
    Sentry.captureMessage('[watch] race story missing', {
      level: 'error',
      extra: { season, round },
    });
  }
}

const defaultDeps: WatchDeps = {
  hasStory: defaultHasStory,
  claimAttempt: defaultClaimAttempt,
  build: (season, round) => buildRaceStory({ season, round, session: 'race' }),
  reportMissing: defaultReportMissing,
};

/** Pure candidate selector: races finished ≥ 2h ago and started ≤ 7 days ago. */
export function racesDueForStoryWatch(races: readonly CalendarRace[], nowMs: number): number[] {
  const due: number[] = [];
  for (const race of races) {
    const round = Number(race.round);
    const start = raceStartMs(race);
    if (!Number.isInteger(round) || round <= 0 || start === null) continue;
    const finish = start + RACE_LIVE_WINDOW_MS;
    if (nowMs >= finish + WATCH_AFTER_FINISH_MS && nowMs - start <= WATCH_MAX_AGE_MS) {
      due.push(round);
    }
  }
  return due;
}

/**
 * Checks recently finished races for a missing `race_stories` row, retries
 * once per hour per round, and alerts via error log + Sentry if still absent.
 * Never throws.
 */
export async function watchMissingRaceStories(
  opts: { season: number; races: readonly CalendarRace[]; now: number },
  deps: WatchDeps = defaultDeps,
): Promise<WatchResult> {
  const dueRounds = racesDueForStoryWatch(opts.races, opts.now);
  const retried: number[] = [];
  const missing: number[] = [];

  for (const round of dueRounds) {
    try {
      if (await deps.hasStory(opts.season, round)) continue;
      if (!(await deps.claimAttempt(opts.season, round, opts.now))) continue;

      retried.push(round);
      const status = await deps.build(opts.season, round);
      const presentNow =
        status === 'written' || status === 'final-marked'
          ? true
          : await deps.hasStory(opts.season, round);
      if (!presentNow) {
        missing.push(round);
        deps.reportMissing(opts.season, round);
      }
    } catch (err) {
      console.error('[watch] race story check error:', {
        season: opts.season,
        round,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return { checked: dueRounds.length, retried, missing };
}
