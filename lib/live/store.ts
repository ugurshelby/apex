/**
 * Two-tier live timing store: per-instance L1 memory (< 2s) + shared Upstash
 * Redis L2 (`apex:live:state:v2` EX 120, `apex:live:lock` SET NX PX 3500).
 *
 * When Redis is unconfigured or unreachable, degrades transparently to
 * per-instance memory, sets `redisDegraded: true`, and warns at most once/min.
 */

import { Redis } from '@upstash/redis';
import {
  L1_FRESH_MS,
  REDIS_LOCK_TTL_MS,
  REDIS_STATE_TTL_S,
} from './cadence';
import type { LiveInternalState } from './merge';

export const LIVE_STATE_REDIS_KEY = 'apex:live:state:v2';
export const LIVE_LOCK_REDIS_KEY = 'apex:live:lock';

export interface LiveRedisClient {
  get<T>(key: string): Promise<T | null>;
  set(
    key: string,
    value: unknown,
    opts?: { ex?: number; px?: number; nx?: boolean },
  ): Promise<unknown>;
}

export interface LiveStoreReadResult {
  state: LiveInternalState | null;
  fromL1: boolean;
  redisDegraded: boolean;
}

export interface LiveStateStore {
  read(nowMs: number): Promise<LiveStoreReadResult>;
  write(state: LiveInternalState, nowMs: number): Promise<{ redisDegraded: boolean }>;
  acquireLock(nowMs: number): Promise<{ acquired: boolean; redisDegraded: boolean }>;
  resetL1(): void;
}

const WARN_COOLDOWN_MS = 60_000;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isValidStoredLiveState(value: unknown): value is LiveInternalState {
  if (!isPlainRecord(value)) return false;
  const candidate = value as Partial<LiveInternalState>;
  return (
    candidate.v === 2 &&
    typeof candidate.updatedAtMs === 'number' &&
    Number.isFinite(candidate.updatedAtMs) &&
    Array.isArray(candidate.raceControl) &&
    Array.isArray(candidate.callTimestamps) &&
    isPlainRecord(candidate.drivers) &&
    isPlainRecord(candidate.positions) &&
    isPlainRecord(candidate.intervals) &&
    isPlainRecord(candidate.lapsByDriver) &&
    isPlainRecord(candidate.stintsByDriver) &&
    isPlainRecord(candidate.pitCountByDriver) &&
    isPlainRecord(candidate.lastPitDateByDriver) &&
    isPlainRecord(candidate.fetchedAt) &&
    isPlainRecord(candidate.lastErrorAt) &&
    typeof candidate.startedTrackingAtMs === 'number' &&
    Number.isFinite(candidate.startedTrackingAtMs) &&
    isPlainRecord(candidate.backoff)
  );
}

export function createUpstashLiveRedis(
  url?: string,
  token?: string,
): LiveRedisClient | null {
  if (!url || !token) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return null;
  } catch {
    return null;
  }
  let redis: Redis;
  try {
    redis = new Redis({
      url,
      token,
      retry: { retries: 1, backoff: () => 150 },
    });
  } catch {
    return null;
  }
  return {
    get<T>(key: string) {
      return redis.get<T>(key);
    },
    set(key: string, value: unknown, opts?: { ex?: number; px?: number; nx?: boolean }) {
      if (opts?.nx && opts.px !== undefined) {
        return redis.set(key, value, { nx: true, px: opts.px });
      }
      if (opts?.nx && opts.ex !== undefined) {
        return redis.set(key, value, { nx: true, ex: opts.ex });
      }
      if (opts?.px !== undefined) {
        return redis.set(key, value, { px: opts.px });
      }
      if (opts?.ex !== undefined) {
        return redis.set(key, value, { ex: opts.ex });
      }
      return redis.set(key, value);
    },
  };
}

/**
 * In-memory shared mock Redis client for multi-instance unit tests & soak tests.
 * Supports `EX`, `PX`, and `NX` against a caller-supplied virtual clock.
 */
export function createMemorySharedRedis(getNowMs: () => number): LiveRedisClient & {
  commandCount: () => number;
} {
  const data = new Map<string, { value: unknown; expiresAtMs: number | null }>();
  let commands = 0;

  return {
    commandCount: () => commands,
    get<T>(key: string): Promise<T | null> {
      commands += 1;
      const entry = data.get(key);
      if (!entry) return Promise.resolve(null);
      if (entry.expiresAtMs !== null && getNowMs() >= entry.expiresAtMs) {
        data.delete(key);
        return Promise.resolve(null);
      }
      // Deep-clone JSON to mimic Redis wire serialization across instances.
      return Promise.resolve(JSON.parse(JSON.stringify(entry.value)) as T);
    },
    set(
      key: string,
      value: unknown,
      opts?: { ex?: number; px?: number; nx?: boolean },
    ): Promise<unknown> {
      commands += 1;
      const now = getNowMs();
      const existing = data.get(key);
      if (existing && existing.expiresAtMs !== null && now >= existing.expiresAtMs) {
        data.delete(key);
      }
      if (opts?.nx && data.has(key)) {
        return Promise.resolve(null);
      }
      let expiresAtMs: number | null = null;
      if (opts?.px !== undefined) expiresAtMs = now + opts.px;
      else if (opts?.ex !== undefined) expiresAtMs = now + opts.ex * 1_000;
      data.set(key, {
        value: JSON.parse(JSON.stringify(value)) as unknown,
        expiresAtMs,
      });
      return Promise.resolve('OK');
    },
  };
}

export function createLiveStateStore(options: {
  redis: LiveRedisClient | null;
  warn?: (msg: string) => void;
}): LiveStateStore {
  const { redis } = options;
  const warn =
    options.warn ??
    ((msg: string) => {
      console.warn(msg);
    });

  let l1State: LiveInternalState | null = null;
  let l1StoredAtMs = 0;
  let l1RedisDegraded = redis === null;
  let localLockUntilMs = 0;
  let lastWarnAtMs = Number.NEGATIVE_INFINITY;

  function warnRedisOnce(nowMs: number, reason: string) {
    if (nowMs - lastWarnAtMs >= WARN_COOLDOWN_MS) {
      lastWarnAtMs = nowMs;
      warn(`[live] Redis unavailable (${reason}); falling back to instance memory`);
    }
  }

  return {
    async read(nowMs: number): Promise<LiveStoreReadResult> {
      if (l1State && nowMs >= l1StoredAtMs && nowMs - l1StoredAtMs < L1_FRESH_MS) {
        return { state: l1State, fromL1: true, redisDegraded: l1RedisDegraded };
      }

      if (!redis) {
        warnRedisOnce(nowMs, 'not configured');
        l1RedisDegraded = true;
        return { state: l1State, fromL1: false, redisDegraded: true };
      }

      try {
        const remote = await redis.get<unknown>(LIVE_STATE_REDIS_KEY);
        if (remote === null) {
          l1State = null;
          l1StoredAtMs = 0;
          l1RedisDegraded = false;
          return { state: null, fromL1: false, redisDegraded: false };
        }
        if (!isValidStoredLiveState(remote)) {
          warnRedisOnce(nowMs, 'corrupt state payload');
          return { state: null, fromL1: false, redisDegraded: false };
        }
        l1State = remote;
        l1StoredAtMs = nowMs;
        l1RedisDegraded = false;
        return { state: remote, fromL1: false, redisDegraded: false };
      } catch (err) {
        warnRedisOnce(nowMs, err instanceof Error ? err.message : 'read error');
        l1RedisDegraded = true;
        return { state: l1State, fromL1: false, redisDegraded: true };
      }
    },

    async write(state: LiveInternalState, nowMs: number): Promise<{ redisDegraded: boolean }> {
      l1State = state;
      l1StoredAtMs = nowMs;

      if (!redis) {
        warnRedisOnce(nowMs, 'not configured');
        l1RedisDegraded = true;
        return { redisDegraded: true };
      }

      try {
        await redis.set(LIVE_STATE_REDIS_KEY, state, { ex: REDIS_STATE_TTL_S });
        l1RedisDegraded = false;
        return { redisDegraded: false };
      } catch (err) {
        warnRedisOnce(nowMs, err instanceof Error ? err.message : 'write error');
        l1RedisDegraded = true;
        return { redisDegraded: true };
      }
    },

    async acquireLock(nowMs: number): Promise<{ acquired: boolean; redisDegraded: boolean }> {
      if (!redis) {
        warnRedisOnce(nowMs, 'not configured');
        if (nowMs < localLockUntilMs) {
          return { acquired: false, redisDegraded: true };
        }
        localLockUntilMs = nowMs + REDIS_LOCK_TTL_MS;
        return { acquired: true, redisDegraded: true };
      }

      try {
        const res = await redis.set(LIVE_LOCK_REDIS_KEY, String(nowMs), {
          nx: true,
          px: REDIS_LOCK_TTL_MS,
        });
        return { acquired: res !== null && res !== false, redisDegraded: false };
      } catch (err) {
        warnRedisOnce(nowMs, err instanceof Error ? err.message : 'lock error');
        if (nowMs < localLockUntilMs) {
          return { acquired: false, redisDegraded: true };
        }
        localLockUntilMs = nowMs + REDIS_LOCK_TTL_MS;
        return { acquired: true, redisDegraded: true };
      }
    },

    resetL1(): void {
      l1State = null;
      l1StoredAtMs = 0;
      localLockUntilMs = 0;
    },
  };
}
