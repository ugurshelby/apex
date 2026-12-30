/**
 * Read-tier fallback counter (Faz 33 §2).
 *
 * Counts only Tier 2 (static JSON) and Tier 3 (live proxy) fallback reads in
 * two hashes updated atomically in one Lua `EVAL` command (increment + TTL
 * together so no key can ever persist without expiry):
 * - Daily hash:  `apex:obs:tier:<yyyy-mm-dd>` (fields `t2`, `t3`; EX 45 days)
 * - Hourly hash: `apex:obs:tier:h:<yyyy-mm-ddThh>` (fields `t2`, `t3`; EX 27 hours)
 *
 * Tier 1 (Supabase) never writes. Scheduling goes through `after()` from
 * `next/server` (not a Request-time API, so static/ISR pages remain static)
 * and is a no-op during `next build` or outside a request scope.
 */

import { after } from 'next/server';
import { getObserveRedis, utcDateKey, utcHourKey, type ObserveRedisClient } from './redis';

export type ReadTier = 1 | 2 | 3;

/** 45 days in seconds (`apex:obs:tier:<yyyy-mm-dd>` TTL). */
export const READ_TIER_TTL_S = 45 * 24 * 3_600;
/** 27 hours in seconds (`apex:obs:tier:h:<yyyy-mm-ddThh>` TTL for 24h rolling window). */
export const READ_TIER_HOUR_TTL_S = 27 * 3_600;

/**
 * Atomic Lua script: increments the daily and hourly fallback hashes and sets
 * their TTLs in a single command so neither key can ever live forever.
 *
 * KEYS[1]: `apex:obs:tier:<yyyy-mm-dd>`
 * KEYS[2]: `apex:obs:tier:h:<yyyy-mm-ddThh>`
 * ARGV[1]: `'t2'` | `'t3'`
 * ARGV[2]: daily TTL in seconds (`READ_TIER_TTL_S`)
 * ARGV[3]: hourly TTL in seconds (`READ_TIER_HOUR_TTL_S`)
 */
export const RECORD_READ_TIER_LUA = `
local dayCount = redis.call('HINCRBY', KEYS[1], ARGV[1], 1)
redis.call('EXPIRE', KEYS[1], tonumber(ARGV[2]))
local hourCount = redis.call('HINCRBY', KEYS[2], ARGV[1], 1)
redis.call('EXPIRE', KEYS[2], tonumber(ARGV[3]))
return {dayCount, hourCount}
`.trim();

export function readTierDayKey(dateKey: string): string {
  return `apex:obs:tier:${dateKey}`;
}

export function readTierHourKey(hourKey: string): string {
  return `apex:obs:tier:h:${hourKey}`;
}

export interface RecordReadTierOptions {
  now?: Date;
  redis?: ObserveRedisClient | null;
}

/**
 * Atomically increments the daily and hourly fallback counters for tier 2 or 3
 * with their TTLs in a single `EVAL` command. Tier 1 is a no-op. Never throws.
 */
export async function recordReadTier(
  tier: ReadTier,
  opts?: RecordReadTierOptions,
): Promise<boolean> {
  if (tier === 1) return false;

  const redis = opts && 'redis' in opts ? opts.redis : getObserveRedis();
  if (!redis) return false;

  const now = opts?.now ?? new Date();
  const dayKey = readTierDayKey(utcDateKey(now));
  const hourKey = readTierHourKey(utcHourKey(now));
  const field = tier === 2 ? 't2' : 't3';

  try {
    await redis.eval(
      RECORD_READ_TIER_LUA,
      [dayKey, hourKey],
      [field, READ_TIER_TTL_S, READ_TIER_HOUR_TTL_S],
    );
    return true;
  } catch {
    return false;
  }
}

export interface ScheduleReadTierOptions extends RecordReadTierOptions {
  /** Override for unit tests; defaults to `after` from `next/server`. */
  schedule?: (cb: () => void | Promise<void>) => void;
}

/**
 * Schedules a Tier 2 or Tier 3 fallback counter write after the response via
 * Next.js `after()`. Never writes for Tier 1, during `next build`, or when
 * called outside a request scope (where `after()` throws).
 */
export function scheduleReadTier(tier: ReadTier, opts?: ScheduleReadTierOptions): boolean {
  if (tier === 1) return false;
  if (process.env.NEXT_PHASE === 'phase-production-build') return false;

  const scheduleFn = opts?.schedule ?? after;
  try {
    scheduleFn(() =>
      recordReadTier(tier, opts).then(() => undefined),
    );
    return true;
  } catch {
    // Outside a request scope (scripts, direct calls, tests): never write.
    return false;
  }
}
