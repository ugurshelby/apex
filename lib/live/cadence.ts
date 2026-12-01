/**
 * Polling cadence and upstream budget contract for Phase 25 (S6).
 *
 * OpenF1 Sponsor hard cap: 60 req/min (6 req/s).
 * Target steady state: <= 40 req/min.
 * Soft ceiling: 54 req/min (reserves 6 req/min for sync-f1 inside live windows).
 * Hard ceiling: 60 req/min (no upstream calls; response adds 'budget' to degraded).
 */

import type { LiveGroup } from './source';

export const CADENCE_MS: Readonly<Record<LiveGroup, number>> = Object.freeze({
  fast: 5_000, // position + intervals: 24 req/min in race/sprint, 12 in practice/quali
  control: 10_000, // race_control (incremental date>): 6 req/min
  laps: 15_000, // laps (incremental date_start>): 4 req/min
  tyres: 30_000, // stints + pit: 4 req/min
  weather: 60_000, // weather: 1 req/min
  session: 60_000, // sessions?session_key=latest: 1 req/min
  drivers: 30 * 60_000, // once per session, then every 30 min
});

export const BUDGET_WINDOW_MS = 60_000;
export const BUDGET_SOFT_CAP = 54;
export const BUDGET_HARD_CAP = 60;

export const L1_FRESH_MS = 2_000;
export const REDIS_STATE_TTL_S = 120;
export const REDIS_LOCK_TTL_MS = 3_500;
export const REDIS_FALLBACK_MULTIPLIER = 2;

export const STALE_MULTIPLIER = 3;
export const MAX_BACKOFF_MS = 60_000;
export const BACKOFF_RECOVERY_MS = 120_000;
export const POST_SESSION_GRACE_MS = 10 * 60_000;

export interface GroupBackoffState {
  intervalMs: number;
  last429AtMs: number;
}

export function baseCadenceFor(group: LiveGroup): number {
  switch (group) {
    case 'fast':
      return CADENCE_MS.fast;
    case 'control':
      return CADENCE_MS.control;
    case 'laps':
      return CADENCE_MS.laps;
    case 'tyres':
      return CADENCE_MS.tyres;
    case 'weather':
      return CADENCE_MS.weather;
    case 'session':
      return CADENCE_MS.session;
    case 'drivers':
      return CADENCE_MS.drivers;
  }
}

/**
 * Effective poll interval for a group given Redis health and any active 429 backoff.
 */
export function effectiveIntervalMs(
  group: LiveGroup,
  redisDegraded: boolean,
  backoff: GroupBackoffState | undefined,
  nowMs: number,
): number {
  const base = baseCadenceFor(group);
  let interval = redisDegraded ? base * REDIS_FALLBACK_MULTIPLIER : base;
  if (backoff && nowMs - backoff.last429AtMs < BACKOFF_RECOVERY_MS) {
    interval = Math.max(interval, Math.min(backoff.intervalMs, MAX_BACKOFF_MS));
  }
  return interval;
}

/**
 * Compute next backoff state when an upstream group receives HTTP 429.
 */
export function nextBackoffOn429(
  group: LiveGroup,
  current: GroupBackoffState | undefined,
  nowMs: number,
): GroupBackoffState {
  const base = baseCadenceFor(group);
  const prev = current && nowMs - current.last429AtMs < BACKOFF_RECOVERY_MS ? current.intervalMs : base;
  return {
    intervalMs: Math.min(prev * 2, MAX_BACKOFF_MS),
    last429AtMs: nowMs,
  };
}

/**
 * Prune rolling call timestamps older than 60s and return the remaining count.
 */
export function pruneCallLog(callTimestamps: readonly number[], nowMs: number): number[] {
  const cutoff = nowMs - BUDGET_WINDOW_MS;
  return callTimestamps.filter((ts) => ts > cutoff);
}

/**
 * Expected steady-state upstream calls per minute for race vs non-race sessions.
 * Exported so unit tests verify the cadence table stays <= 40 req/min.
 */
export function steadyStateCallsPerMinute(includeIntervals: boolean): number {
  const fastCallsPerPoll = includeIntervals ? 2 : 1;
  return (
    (60_000 / CADENCE_MS.fast) * fastCallsPerPoll +
    60_000 / CADENCE_MS.control +
    60_000 / CADENCE_MS.laps +
    (60_000 / CADENCE_MS.tyres) * 2 +
    60_000 / CADENCE_MS.weather +
    60_000 / CADENCE_MS.session
  );
}
