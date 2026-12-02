import { Redis } from '@upstash/redis';
import { RACE_LIVE_WINDOW_MS, raceStartMs, type CalendarRace } from '@/lib/f1Calendar';
import type { ReplayIndex } from '@/lib/replay/pack';

/**
 * Replay pack freshness watchdog and cron due-marker helpers (Faz 32 / Contract S11.5).
 *
 * - After a race finishes + 12h with no pack in `replay/index.json` -> `late`.
 * - After + 48h with no pack -> `down`.
 * - `sync-f1` writes Redis due markers (`apex:replay:due:<season>-<round>`) after
 *   final results land; `notify-sessions` enforces at most 1 build attempt per hour
 *   per round (`apex:replay:attempt:<season>-<round>`).
 */

export const REPLAY_BUILD_DELAY_MS = 3 * 60 * 60 * 1000;
export const REPLAY_LATE_AFTER_MS = 12 * 60 * 60 * 1000;
export const REPLAY_DOWN_AFTER_MS = 48 * 60 * 60 * 1000;
export const REPLAY_ATTEMPT_COOLDOWN_S = 3_600;

export type ReplayHealthStatus = 'ok' | 'late' | 'down';

export interface ReplayHealthReport {
  status: ReplayHealthStatus;
  missingRounds: number[];
  latestCompletedRound: number | null;
}

/** Pure watchdog evaluator for `/system` (Faz 33) and `notify-sessions`. */
export function evaluateReplayHealth(opts: {
  races: readonly CalendarRace[];
  index: ReplayIndex | null;
  nowMs: number;
}): ReplayHealthReport {
  const { races, index, nowMs } = opts;
  const presentRounds = new Set((index?.packs ?? []).map((p) => p.round));

  let latestCompletedRound: number | null = null;
  let worstStatus: ReplayHealthStatus = 'ok';
  const missingRounds: number[] = [];

  for (const race of races) {
    const round = Number(race.round);
    const start = raceStartMs(race);
    if (!Number.isInteger(round) || round <= 0 || start === null) continue;
    const finishMs = start + RACE_LIVE_WINDOW_MS;
    if (nowMs < finishMs) continue;

    if (latestCompletedRound === null || round > latestCompletedRound) {
      latestCompletedRound = round;
    }

    if (!presentRounds.has(round)) {
      const elapsedAfterFinish = nowMs - finishMs;
      if (elapsedAfterFinish >= REPLAY_DOWN_AFTER_MS) {
        missingRounds.push(round);
        worstStatus = 'down';
      } else if (elapsedAfterFinish >= REPLAY_LATE_AFTER_MS) {
        missingRounds.push(round);
        if (worstStatus === 'ok') worstStatus = 'late';
      }
    }
  }

  return {
    status: worstStatus,
    missingRounds: missingRounds.sort((a, b) => a - b),
    latestCompletedRound,
  };
}

function getOptionalRedis(): Redis | null {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return null;
  try {
    return new Redis({ url, token });
  } catch {
    return null;
  }
}

/** Marks a completed race as due for replay pack generation after `finish + 3h`. */
export async function markReplayDue(opts: {
  season: number;
  round: number;
  raceFinishMs: number;
}): Promise<boolean> {
  const redis = getOptionalRedis();
  if (!redis) return false;
  const key = `apex:replay:due:${String(opts.season)}-${String(opts.round)}`;
  const readyAt = opts.raceFinishMs + REPLAY_BUILD_DELAY_MS;
  try {
    await redis.set(key, JSON.stringify({ readyAt }), { nx: true, ex: 14 * 24 * 3_600 });
    return true;
  } catch (err) {
    console.warn('[watch/replay] due marker write failed:', err instanceof Error ? err.message : String(err));
    return false;
  }
}

const memoryAttemptCooldown = new Map<string, number>();

/** Claims the once-per-hour build attempt lock for a `(season, round)`. */
export async function claimReplayBuildAttempt(
  season: number,
  round: number,
  nowMs: number = Date.now(),
): Promise<boolean> {
  const key = `apex:replay:attempt:${String(season)}-${String(round)}`;
  const redis = getOptionalRedis();
  if (redis) {
    try {
      const res = await redis.set(key, String(nowMs), { nx: true, ex: REPLAY_ATTEMPT_COOLDOWN_S });
      return res === 'OK';
    } catch (err) {
      console.warn('[watch/replay] redis lock failed, falling back to memory:', err instanceof Error ? err.message : String(err));
    }
  }
  const expiresAt = memoryAttemptCooldown.get(key) ?? 0;
  if (expiresAt > nowMs) return false;
  memoryAttemptCooldown.set(key, nowMs + REPLAY_ATTEMPT_COOLDOWN_S * 1000);
  return true;
}

export function resetReplayAttemptCooldownForTests(): void {
  memoryAttemptCooldown.clear();
}
