/**
 * Read-tier fallback counter tests (Faz 33 §6.3).
 *
 * Covers:
 * - Tier 1 (Supabase DB) writes nothing and never calls `after()`.
 * - Tier 2 (static JSON) writes once (`t2`) through `after()`.
 * - Tier 3 (live proxy) writes once (`t3`) through `after()`.
 * - Outside a request scope (where `after()` throws) writes nothing.
 * - During `next build` (`NEXT_PHASE=phase-production-build`) writes nothing.
 * - Redis errors never throw.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CURRENT_SEASON } from '@/lib/f1Calendar';
import type { ObserveRedisClient, ObserveRedisPipeline } from '@/lib/observe/redis';
import {
  READ_TIER_HOUR_TTL_S,
  READ_TIER_TTL_S,
  readTierDayKey,
  readTierHourKey,
  recordReadTier,
  scheduleReadTier,
} from '@/lib/observe/tier';
import type { Json } from '@/types/database';

const mockAfter = vi.fn<(cb: () => void | Promise<void>) => void>();
const mockDbRow = vi.fn<
  (season: unknown, type: unknown, round: unknown) => { data: Json; fetched_at: string } | null
>(() => null);
const mockReadPublicJson = vi.fn<(path: string) => Promise<unknown>>(() => Promise.resolve(null));
const mockFetchSiteJson = vi.fn<(path: string) => Promise<unknown>>(() => Promise.resolve(null));

vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/server')>()),
  after: (cb: () => void | Promise<void>) => {
    mockAfter(cb);
  },
}));

vi.mock('@/lib/supabase', () => ({
  getSupabaseClient: () => ({
    from: () => {
      const filters = new Map<string, unknown>();
      const builder = {
        select: () => builder,
        order: () => builder,
        limit: () => builder,
        eq: (col: string, val: unknown) => {
          filters.set(col, val);
          return builder;
        },
        is: (col: string, val: unknown) => {
          filters.set(col, val);
          return builder;
        },
        returns: () => Promise.resolve({ data: [], error: null }),
        maybeSingle: () =>
          Promise.resolve({
            data: mockDbRow(filters.get('season'), filters.get('type'), filters.get('round') ?? null),
            error: null,
          }),
      };
      return builder;
    },
  }),
}));

vi.mock('@/lib/data/fs', () => ({
  readPublicJson: (path: string) => mockReadPublicJson(path),
}));

vi.mock('@/lib/data/siteUrl', () => ({
  getSiteUrl: () => 'http://test.local',
  fetchSiteJson: (path: string) => mockFetchSiteJson(path),
}));

vi.mock('@/lib/data/logger', () => ({
  logFallback: () => {},
  logSupabaseCall: () => {},
  logSlowQuery: () => {},
  timed: async <T>(fn: () => Promise<T>) => ({ result: await fn(), durationMs: 0 }),
}));

function createTierRedis(opts?: { fail?: boolean }) {
  const counts = new Map<string, number>();
  const expires = new Map<string, number>();
  const hincrbyCalls: Array<{ key: string; field: string; inc: number }> = [];
  const expireCalls: Array<{ key: string; seconds: number }> = [];
  const evalCalls: Array<{ script: string; keys: string[]; args: (string | number)[] }> = [];

  const client: ObserveRedisClient = {
    get: () => Promise.resolve(null),
    hincrby(key, field, increment) {
      if (opts?.fail) return Promise.reject(new Error('Redis down'));
      hincrbyCalls.push({ key, field, inc: increment });
      const composite = `${key}|${field}`;
      const next = (counts.get(composite) ?? 0) + increment;
      counts.set(composite, next);
      return Promise.resolve(next);
    },
    expire(key, seconds) {
      if (opts?.fail) return Promise.reject(new Error('Redis down'));
      expireCalls.push({ key, seconds });
      expires.set(key, seconds);
      return Promise.resolve(1);
    },
    eval<T = unknown>(script: string, keys: string[], args: (string | number)[]): Promise<T> {
      if (opts?.fail) return Promise.reject(new Error('Redis down'));
      evalCalls.push({ script, keys, args });
      const [dayKey, hourKey] = keys;
      const field = String(args[0] ?? '');
      const dayTtl = Number(args[1]);
      const hourTtl = Number(args[2]);

      const dayNext = (counts.get(`${dayKey}|${field}`) ?? 0) + 1;
      counts.set(`${dayKey}|${field}`, dayNext);
      expires.set(dayKey, dayTtl);

      const hourNext = (counts.get(`${hourKey}|${field}`) ?? 0) + 1;
      counts.set(`${hourKey}|${field}`, hourNext);
      expires.set(hourKey, hourTtl);

      return Promise.resolve([dayNext, hourNext] as T);
    },
    pipeline(): ObserveRedisPipeline {
      throw new Error('not used in tier counter');
    },
  };

  return { client, counts, expires, hincrbyCalls, expireCalls, evalCalls };
}

function calendarJson(raceName = 'Test GP'): Json {
  return {
    MRData: {
      RaceTable: {
        Races: [{ round: '1', raceName, date: '2026-03-01', time: '12:00:00Z' }],
      },
    },
  };
}

describe('recordReadTier & scheduleReadTier', () => {
  const prevPhase = process.env.NEXT_PHASE;

  afterEach(() => {
    if (prevPhase === undefined) delete process.env.NEXT_PHASE;
    else process.env.NEXT_PHASE = prevPhase;
  });

  it('never writes for tier 1', async () => {
    const store = createTierRedis();
    const ok = await recordReadTier(1, {
      now: new Date('2026-06-15T12:00:00.000Z'),
      redis: store.client,
    });
    expect(ok).toBe(false);
    expect(store.hincrbyCalls).toHaveLength(0);
    expect(store.evalCalls).toHaveLength(0);
  });

  it('atomically increments daily (45d) and hourly (27h) buckets with TTL in one EVAL command', async () => {
    const store = createTierRedis();
    const now = new Date('2026-06-15T12:34:56.000Z');
    const dayKey = readTierDayKey('2026-06-15');
    const hourKey = readTierHourKey('2026-06-15T12');

    expect(hourKey).toBe('apex:obs:tier:h:2026-06-15T12');
    expect(READ_TIER_HOUR_TTL_S).toBe(27 * 3_600);
    expect(await recordReadTier(2, { now, redis: store.client })).toBe(true);
    expect(await recordReadTier(3, { now, redis: store.client })).toBe(true);
    expect(await recordReadTier(2, { now, redis: store.client })).toBe(true);

    // Never splits HINCRBY and EXPIRE into separate commands.
    expect(store.hincrbyCalls).toHaveLength(0);
    expect(store.expireCalls).toHaveLength(0);
    expect(store.evalCalls).toHaveLength(3);

    expect(store.evalCalls.map((c) => ({ keys: c.keys, args: c.args }))).toEqual([
      { keys: [dayKey, hourKey], args: ['t2', READ_TIER_TTL_S, READ_TIER_HOUR_TTL_S] },
      { keys: [dayKey, hourKey], args: ['t3', READ_TIER_TTL_S, READ_TIER_HOUR_TTL_S] },
      { keys: [dayKey, hourKey], args: ['t2', READ_TIER_TTL_S, READ_TIER_HOUR_TTL_S] },
    ]);

    expect(store.counts.get(`${dayKey}|t2`)).toBe(2);
    expect(store.counts.get(`${dayKey}|t3`)).toBe(1);
    expect(store.counts.get(`${hourKey}|t2`)).toBe(2);
    expect(store.counts.get(`${hourKey}|t3`)).toBe(1);
    expect(store.expires.get(dayKey)).toBe(READ_TIER_TTL_S);
    expect(store.expires.get(hourKey)).toBe(READ_TIER_HOUR_TTL_S);
  });

  it('never writes when called outside a request scope (after throws)', () => {
    const store = createTierRedis();
    const scheduled = scheduleReadTier(2, {
      redis: store.client,
      schedule: () => {
        throw new Error('`after` was called outside a request scope');
      },
    });
    expect(scheduled).toBe(false);
    expect(store.hincrbyCalls).toHaveLength(0);
    expect(store.evalCalls).toHaveLength(0);
  });

  it('never writes during next production build', () => {
    process.env.NEXT_PHASE = 'phase-production-build';
    const spy = vi.fn();
    expect(scheduleReadTier(2, { schedule: spy })).toBe(false);
    expect(spy).not.toHaveBeenCalled();
  });

  it('swallows Redis errors without throwing', async () => {
    const store = createTierRedis({ fail: true });
    await expect(recordReadTier(3, { redis: store.client })).resolves.toBe(false);
  });
});

describe('lib/data/f1.ts — tier wiring', () => {
  const scheduledCallbacks: Array<() => void | Promise<void>> = [];

  beforeEach(() => {
    scheduledCallbacks.length = 0;
    mockAfter.mockReset().mockImplementation((cb) => {
      scheduledCallbacks.push(cb);
    });
    mockDbRow.mockReset().mockReturnValue(null);
    mockReadPublicJson.mockReset().mockResolvedValue(null);
    mockFetchSiteJson.mockReset().mockResolvedValue(null);
  });

  it('does not schedule any tier write on Tier 1 (Supabase) hit', async () => {
    mockDbRow.mockReturnValue({
      data: calendarJson('DB GP'),
      fetched_at: new Date().toISOString(),
    });
    vi.resetModules();
    const { fetchSeasonSnapshotTyped } = await import('@/lib/data/f1');

    const data = await fetchSeasonSnapshotTyped(2019, 'calendar');
    expect(data).not.toBeNull();
    expect(mockAfter).not.toHaveBeenCalled();
  });

  it('schedules exactly one after() write on Tier 2 (static JSON) fallback', async () => {
    const tierSpy = vi.fn<(tier: 1 | 2 | 3) => Promise<boolean>>(() => Promise.resolve(true));
    vi.resetModules();
    vi.doMock('@/lib/observe/tier', async (importOriginal) => {
      const actual = await importOriginal<typeof import('@/lib/observe/tier')>();
      return {
        ...actual,
        scheduleReadTier: (tier: 1 | 2 | 3) => {
          if (tier === 1) return false;
          mockAfter(() => tierSpy(tier).then(() => undefined));
          return true;
        },
      };
    });
    mockReadPublicJson.mockResolvedValue(calendarJson('Static GP'));

    const { fetchSeasonSnapshotTyped } = await import('@/lib/data/f1');
    const data = await fetchSeasonSnapshotTyped(2019, 'calendar');

    expect(data).not.toBeNull();
    expect(mockAfter).toHaveBeenCalledTimes(1);
    for (const cb of scheduledCallbacks) await cb();
    expect(tierSpy).toHaveBeenCalledTimes(1);
    expect(tierSpy).toHaveBeenCalledWith(2);

    vi.doUnmock('@/lib/observe/tier');
  });

  it('schedules exactly one after() write on Tier 3 (live proxy) fallback', async () => {
    const tierSpy = vi.fn<(tier: 1 | 2 | 3) => Promise<boolean>>(() => Promise.resolve(true));
    vi.resetModules();
    vi.doMock('@/lib/observe/tier', async (importOriginal) => {
      const actual = await importOriginal<typeof import('@/lib/observe/tier')>();
      return {
        ...actual,
        scheduleReadTier: (tier: 1 | 2 | 3) => {
          if (tier === 1) return false;
          mockAfter(() => tierSpy(tier).then(() => undefined));
          return true;
        },
      };
    });
    mockFetchSiteJson.mockResolvedValue(calendarJson('Live GP'));

    const { fetchRoundSnapshot } = await import('@/lib/data/f1');
    const data = await fetchRoundSnapshot(CURRENT_SEASON, 1, 'results');

    expect(data).not.toBeNull();
    expect(mockAfter).toHaveBeenCalledTimes(1);
    for (const cb of scheduledCallbacks) await cb();
    expect(tierSpy).toHaveBeenCalledTimes(1);
    expect(tierSpy).toHaveBeenCalledWith(3);

    vi.doUnmock('@/lib/observe/tier');
  });
});
