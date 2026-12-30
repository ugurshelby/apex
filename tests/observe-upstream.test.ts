/**
 * Upstream observer tests (Faz 33 §6.1).
 *
 * Covers:
 * - Percentile calculation (`p50`, `p95`, `max`) and edge inputs.
 * - Single flush per run; `<= 3` Redis commands per observed source in one pipeline.
 * - Redis errors never throw.
 * - No-op outside a cron run; AsyncLocalStorage propagation inside `runWithObserver`.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getObserveRedis,
  resetObserveRedisCacheForTests,
  type ObserveRedisClient,
  type ObserveRedisPipeline,
} from '@/lib/observe/redis';
import {
  UPSTREAM_RUNS_MAX,
  UPSTREAM_TTL_S,
  computePercentiles,
  createRunObserver,
  observe,
  observeUpstream,
  runWithObserver,
  upstreamLatestKey,
  upstreamRunsKey,
} from '@/lib/observe/upstream';

interface RecordedCmd {
  op: string;
  args: unknown[];
}

function createSpyRedis(opts?: { failExec?: boolean }) {
  const pipelines: RecordedCmd[][] = [];

  const client: ObserveRedisClient = {
    get: vi.fn(() => Promise.resolve(null)),
    hincrby: vi.fn(() => Promise.resolve(1)),
    expire: vi.fn(() => Promise.resolve(1)),
    eval: vi.fn(() => Promise.resolve(null as never)),
    pipeline(): ObserveRedisPipeline {
      const cmds: RecordedCmd[] = [];
      const pipe: ObserveRedisPipeline = {
        set(key, value, options) {
          cmds.push({ op: 'set', args: [key, value, options] });
          return pipe;
        },
        lpush(key, ...elements) {
          cmds.push({ op: 'lpush', args: [key, ...elements] });
          return pipe;
        },
        ltrim(key, start, stop) {
          cmds.push({ op: 'ltrim', args: [key, start, stop] });
          return pipe;
        },
        hincrby(key, field, increment) {
          cmds.push({ op: 'hincrby', args: [key, field, increment] });
          return pipe;
        },
        expire(key, seconds) {
          cmds.push({ op: 'expire', args: [key, seconds] });
          return pipe;
        },
        get(key) {
          cmds.push({ op: 'get', args: [key] });
          return pipe;
        },
        hgetall(key) {
          cmds.push({ op: 'hgetall', args: [key] });
          return pipe;
        },
        eval(script, keys, args) {
          cmds.push({ op: 'eval', args: [script, keys, args] });
          return pipe;
        },
        exec() {
          pipelines.push(cmds);
          if (opts?.failExec) {
            return Promise.reject(new Error('Redis connection refused'));
          }
          return Promise.resolve(cmds.map(() => 'OK'));
        },
      };
      return pipe;
    },
  };

  return { client, pipelines };
}

afterEach(() => {
  resetObserveRedisCacheForTests();
  vi.restoreAllMocks();
});

describe('getObserveRedis — timeout and no retries', () => {
  it('attaches a fresh per-request AbortSignal timeout and performs zero retries on failure', async () => {
    const signals: Array<AbortSignal | null | undefined> = [];
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((_url, init) => {
      signals.push(init?.signal);
      return Promise.reject(new TypeError('network down'));
    });

    const redis = getObserveRedis({
      UPSTASH_REDIS_REST_URL: 'https://redis.example.test',
      UPSTASH_REDIS_REST_TOKEN: 'test-token',
    });
    expect(redis).not.toBeNull();
    if (!redis) throw new Error('Expected observe Redis client');

    await expect(redis.get('apex:sync:last:sync-f1')).rejects.toThrow();
    await expect(redis.get('apex:sync:last:sync-news')).rejects.toThrow();

    // Zero retries: exactly 1 fetch per Redis request.
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(signals[0]).toBeInstanceOf(AbortSignal);
    expect(signals[1]).toBeInstanceOf(AbortSignal);
    expect(signals[0]).not.toBe(signals[1]);
  });
});

describe('computePercentiles', () => {
  it('computes exact nearest-rank p50, p95, and max for 100 samples', () => {
    const samples = Array.from({ length: 100 }, (_, i) => i + 1).reverse();
    expect(computePercentiles(samples)).toEqual({ p50: 50, p95: 95, max: 100 });
  });

  it('computes exact p50, p95, and max for small and unsorted sets', () => {
    expect(computePercentiles([42])).toEqual({ p50: 42, p95: 42, max: 42 });
    expect(computePercentiles([500, 100, 300, 200, 400])).toEqual({
      p50: 300,
      p95: 500,
      max: 500,
    });
    expect(computePercentiles([10, 20, 30, 40, 50, 60, 70, 80, 90, 100])).toEqual({
      p50: 50,
      p95: 100,
      max: 100,
    });
  });

  it('clamps negative, float, and non-finite durations safely', () => {
    expect(computePercentiles([-5, 12.6, Number.NaN, 100.4])).toEqual({
      p50: 0,
      p95: 100,
      max: 100,
    });
  });
});

describe('createRunObserver', () => {
  it('flushes at most once per run with <= 3 Redis commands per observed source in one pipeline', async () => {
    const { client, pipelines } = createSpyRedis();
    const observer = createRunObserver();
    const now = new Date('2026-05-10T12:00:00.000Z');

    observer.observe('jolpica', 120, 'ok');
    observer.observe('jolpica', 240, 'ok');
    observer.observe('jolpica', 900, 'timeout');
    observeUpstream(observer, 'openf1', 80, 'ok');
    observeUpstream(observer, 'openf1', 150, 'invalid');

    const first = await observer.flush({ now, redis: client });
    const second = await observer.flush({ now, redis: client });

    expect(first).toEqual({ flushed: true, sources: 2, commands: 6 });
    expect(second).toEqual({ flushed: false, sources: 0, commands: 0 });
    expect(pipelines).toHaveLength(1);

    const cmds = pipelines[0] ?? [];
    expect(cmds).toHaveLength(6); // 2 sources * 3 commands each

    // Jolpica commands: SET (EX 14d), LPUSH, LTRIM 0 47
    expect(cmds[0]).toEqual({
      op: 'set',
      args: [
        upstreamLatestKey('jolpica'),
        {
          at: now.toISOString(),
          n: 3,
          p50: 240,
          p95: 900,
          max: 900,
          outcomes: { ok: 2, http_error: 0, timeout: 1, invalid: 0 },
        },
        { ex: UPSTREAM_TTL_S },
      ],
    });
    expect(cmds[1]?.op).toBe('lpush');
    expect(cmds[1]?.args[0]).toBe(upstreamRunsKey('jolpica'));
    expect(cmds[2]).toEqual({
      op: 'ltrim',
      args: [upstreamRunsKey('jolpica'), 0, UPSTREAM_RUNS_MAX - 1],
    });

    // OpenF1 commands
    expect(cmds[3]?.op).toBe('set');
    expect(cmds[3]?.args[0]).toBe(upstreamLatestKey('openf1'));
    expect(cmds[4]?.op).toBe('lpush');
    expect(cmds[4]?.args[0]).toBe(upstreamRunsKey('openf1'));
    expect(cmds[5]).toEqual({
      op: 'ltrim',
      args: [upstreamRunsKey('openf1'), 0, UPSTREAM_RUNS_MAX - 1],
    });
  });

  it('writes nothing when no upstream calls were observed', async () => {
    const { client, pipelines } = createSpyRedis();
    const observer = createRunObserver();
    const result = await observer.flush({ redis: client });
    expect(result).toEqual({ flushed: false, sources: 0, commands: 0 });
    expect(pipelines).toHaveLength(0);
  });

  it('never throws when Redis fails during flush', async () => {
    const { client, pipelines } = createSpyRedis({ failExec: true });
    const observer = createRunObserver();
    observer.observe('rss', 55, 'ok');

    await expect(observer.flush({ redis: client })).resolves.toEqual({
      flushed: false,
      sources: 0,
      commands: 0,
    });
    expect(pipelines).toHaveLength(1);
  });

  it('never throws when Redis is not configured', async () => {
    const observer = createRunObserver();
    observer.observe('jolpica', 95, 'http_error');
    await expect(observer.flush({ redis: null })).resolves.toEqual({
      flushed: false,
      sources: 0,
      commands: 0,
    });
  });
});

describe('AsyncLocalStorage observe() propagation', () => {
  it('is a no-op outside a cron run and records inside runWithObserver', async () => {
    // Outside any runWithObserver scope: should not throw or affect anything.
    expect(() => {
      observe('jolpica', 100, 'ok');
    }).not.toThrow();

    const observer = createRunObserver();
    await runWithObserver(observer, async () => {
      observe('jolpica', 110, 'ok');
      await Promise.resolve();
      observe('jolpica', 310, 'http_error');
    });

    // Outside again: must not mutate the finished observer.
    observe('jolpica', 999, 'timeout');

    const summary = observer.summarize(new Date('2026-05-10T12:00:00.000Z')).get('jolpica');
    expect(summary).toEqual({
      at: '2026-05-10T12:00:00.000Z',
      n: 2,
      p50: 110,
      p95: 310,
      max: 310,
      outcomes: { ok: 1, http_error: 1, timeout: 0, invalid: 0 },
    });
  });

  it('captures fetchJolpica calls only when inside runWithObserver', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ MRData: { RaceTable: { Races: [] } } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );

    const { fetchCalendar } = await import('@/lib/f1/sources/jolpica');

    const observer = createRunObserver();
    await runWithObserver(observer, async () => {
      await fetchCalendar(2026);
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const summary = observer.summarize().get('jolpica');
    expect(summary?.n).toBe(1);
    expect(summary?.outcomes).toEqual({ ok: 1, http_error: 0, timeout: 0, invalid: 0 });
  });
});
