/**
 * Minimal Upstash Redis client wrapper for observability (Faz 33).
 *
 * Security & resilience:
 * - Validates UPSTASH_REDIS_REST_URL as https:// (never trims the token).
 * - Returns null when unconfigured; never throws on construction.
 * - Exposes a small interface so unit tests inject an in-memory double.
 */

import { Redis } from '@upstash/redis';

/** Per-request HTTP timeout for observability Redis commands. */
export const OBSERVE_REDIS_TIMEOUT_MS = 1_000;

export interface ObserveRedisPipeline {
  set(key: string, value: unknown, opts?: { ex?: number }): this;
  lpush(key: string, ...elements: unknown[]): this;
  ltrim(key: string, start: number, stop: number): this;
  hincrby(key: string, field: string, increment: number): this;
  expire(key: string, seconds: number): this;
  get(key: string): this;
  hgetall(key: string): this;
  eval(script: string, keys: string[], args: (string | number)[]): this;
  exec(): Promise<unknown[]>;
}

export interface ObserveRedisClient {
  get<T = unknown>(key: string): Promise<T | null>;
  hincrby(key: string, field: string, increment: number): Promise<number>;
  expire(key: string, seconds: number): Promise<number>;
  eval<T = unknown>(script: string, keys: string[], args: (string | number)[]): Promise<T>;
  pipeline(): ObserveRedisPipeline;
}

let cachedPairKey: string | null = null;
let cachedClient: ObserveRedisClient | null = null;

function isValidHttpsUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

/**
 * Returns an Upstash Redis client when both UPSTASH_REDIS_REST_URL and
 * UPSTASH_REDIS_REST_TOKEN are configured, or null otherwise. Never throws.
 */
export function getObserveRedis(
  env: Record<string, string | undefined> = process.env,
): ObserveRedisClient | null {
  const url = env.UPSTASH_REDIS_REST_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token || !isValidHttpsUrl(url)) return null;

  const pairKey = `${url}\0${token}`;
  if (cachedClient && cachedPairKey === pairKey) return cachedClient;

  try {
    const redis = new Redis({
      url,
      token,
      // retries: 0 disables retries (note: `retry: false` in @upstash/redis still runs 1 retry).
      retry: { retries: 0 },
      // Fresh per-request AbortSignal so every Redis HTTP call has a hard timeout.
      signal: () => AbortSignal.timeout(OBSERVE_REDIS_TIMEOUT_MS),
    });

    const client: ObserveRedisClient = {
      get<T = unknown>(key: string): Promise<T | null> {
        return redis.get<T>(key);
      },
      hincrby(key: string, field: string, increment: number): Promise<number> {
        return redis.hincrby(key, field, increment);
      },
      expire(key: string, seconds: number): Promise<number> {
        return redis.expire(key, seconds);
      },
      eval<T = unknown>(script: string, keys: string[], args: (string | number)[]): Promise<T> {
        return redis.eval<(string | number)[], T>(script, keys, args);
      },
      pipeline(): ObserveRedisPipeline {
        const pipe = redis.pipeline();
        const wrapper: ObserveRedisPipeline = {
          set(key: string, value: unknown, opts?: { ex?: number }) {
            if (opts?.ex !== undefined) {
              pipe.set(key, value, { ex: opts.ex });
            } else {
              pipe.set(key, value);
            }
            return wrapper;
          },
          lpush(key: string, ...elements: unknown[]) {
            pipe.lpush(key, ...elements);
            return wrapper;
          },
          ltrim(key: string, start: number, stop: number) {
            pipe.ltrim(key, start, stop);
            return wrapper;
          },
          hincrby(key: string, field: string, increment: number) {
            pipe.hincrby(key, field, increment);
            return wrapper;
          },
          expire(key: string, seconds: number) {
            pipe.expire(key, seconds);
            return wrapper;
          },
          get(key: string) {
            pipe.get(key);
            return wrapper;
          },
          hgetall(key: string) {
            pipe.hgetall(key);
            return wrapper;
          },
          eval(script: string, keys: string[], args: (string | number)[]) {
            pipe.eval(script, keys, args);
            return wrapper;
          },
          exec(): Promise<unknown[]> {
            return pipe.exec();
          },
        };
        return wrapper;
      },
    };

    cachedPairKey = pairKey;
    cachedClient = client;
    return client;
  } catch {
    return null;
  }
}

/** Clear cached Redis instance (for tests). */
export function resetObserveRedisCacheForTests(): void {
  cachedPairKey = null;
  cachedClient = null;
}

/** Formats a Date as UTC `YYYY-MM-DD`. */
export function utcDateKey(date: Date): string {
  const y = String(date.getUTCFullYear()).padStart(4, '0');
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Returns `days` UTC date strings (`YYYY-MM-DD`) ending on `now`, ordered
 * oldest-to-newest.
 */
export function utcDateKeys(now: Date, days: number): string[] {
  const count = Math.max(0, Math.floor(days));
  const out: string[] = [];
  const baseMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  for (let offset = count - 1; offset >= 0; offset -= 1) {
    out.push(utcDateKey(new Date(baseMs - offset * 86_400_000)));
  }
  return out;
}

/** Formats a Date as UTC `YYYY-MM-DDTHH`. */
export function utcHourKey(date: Date): string {
  const hh = String(date.getUTCHours()).padStart(2, '0');
  return `${utcDateKey(date)}T${hh}`;
}

/**
 * Returns `hours` UTC hour strings (`YYYY-MM-DDTHH`) ending on `now`'s UTC
 * hour, ordered oldest-to-newest (1-hour bucket resolution).
 */
export function utcHourKeys(now: Date, hours: number): string[] {
  const count = Math.max(0, Math.floor(hours));
  const out: string[] = [];
  const baseMs = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
    now.getUTCHours(),
  );
  for (let offset = count - 1; offset >= 0; offset -= 1) {
    out.push(utcHourKey(new Date(baseMs - offset * 3_600_000)));
  }
  return out;
}
