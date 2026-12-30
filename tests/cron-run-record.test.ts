/**
 * Cron run recording tests (Faz 26 §4.1 & Faz 33 §2).
 *
 * Covers:
 * - `recordCronRun` writes `apex:sync:last:<job>` (EX 14d) + daily hash counter (EX 45d).
 * - Failure path preserves previous `okAt` and increments consecutive `fails`; success resets `fails`.
 * - `withCronRun` leaves the handler's response and status completely unchanged even when Redis throws.
 * - Unauthorised cron route calls write nothing to Redis.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
import type { ObserveRedisClient, ObserveRedisPipeline } from '@/lib/observe/redis';
import {
  CRON_DAY_TTL_S,
  CRON_LAST_TTL_S,
  cronDayKey,
  cronLastKey,
  recordCronRun,
  withCronRun,
} from '@/lib/cron/runRecord';
import { observe } from '@/lib/observe/upstream';

function createMemoryRedis(opts?: {
  failReads?: boolean;
  failExec?: boolean;
  hangWrites?: boolean;
  asyncGet?: boolean;
}) {
  const strings = new Map<string, { value: unknown; ex?: number }>();
  const hashes = new Map<string, Map<string, number>>();
  const hashTtls = new Map<string, number>();
  let totalCommands = 0;
  let pipelineExecs = 0;
  let getCalls = 0;
  let evalCalls = 0;
  const pendingResolvers: Array<() => void> = [];

  const runCronLua = (keys: string[], args: (string | number)[]): unknown => {
    const [lastKey, dayKey] = keys;
    const at = String(args[0] ?? '');
    const isOk = String(args[1]) === '1';
    const durationMs = Number(args[2]) || 0;
    const errorCount = Number(args[3]) || 0;
    const lastTtl = Number(args[4]);
    const dayField = String(args[5] ?? '');
    const dayTtl = Number(args[6]);

    let okAt: string | undefined;
    let fails = 0;
    if (isOk) {
      okAt = at;
      fails = 0;
    } else {
      const prev = strings.get(lastKey)?.value as { okAt?: unknown; fails?: unknown } | undefined;
      if (prev && typeof prev === 'object') {
        if (typeof prev.okAt === 'string') okAt = prev.okAt;
        if (typeof prev.fails === 'number' && Number.isFinite(prev.fails) && prev.fails >= 0) {
          fails = Math.floor(prev.fails);
        }
      }
      fails += 1;
    }

    const rec = {
      at,
      ok: isOk,
      ...(okAt ? { okAt } : {}),
      fails,
      durationMs,
      errorCount,
    };
    strings.set(lastKey, { value: structuredClone(rec), ex: lastTtl });

    let h = hashes.get(dayKey);
    if (!h) {
      h = new Map();
      hashes.set(dayKey, h);
    }
    h.set(dayField, (h.get(dayField) ?? 0) + 1);
    hashTtls.set(dayKey, dayTtl);
    return structuredClone(rec);
  };

  const client: ObserveRedisClient = {
    async get<T = unknown>(key: string): Promise<T | null> {
      totalCommands += 1;
      getCalls += 1;
      if (opts?.asyncGet) {
        await Promise.resolve();
      }
      if (opts?.failReads) throw new Error('Redis read error');
      const entry = strings.get(key);
      return entry ? (structuredClone(entry.value) as T) : null;
    },
    hincrby(key: string, field: string, increment: number): Promise<number> {
      totalCommands += 1;
      let h = hashes.get(key);
      if (!h) {
        h = new Map();
        hashes.set(key, h);
      }
      const next = (h.get(field) ?? 0) + increment;
      h.set(field, next);
      return Promise.resolve(next);
    },
    expire(key: string, seconds: number): Promise<number> {
      totalCommands += 1;
      hashTtls.set(key, seconds);
      return Promise.resolve(1);
    },
    eval<T = unknown>(_script: string, keys: string[], args: (string | number)[]): Promise<T> {
      totalCommands += 1;
      evalCalls += 1;
      if (opts?.failExec) return Promise.reject(new Error('Redis eval failed'));
      if (opts?.hangWrites) {
        return new Promise<T>((resolve) => {
          pendingResolvers.push(() => {
            resolve(runCronLua(keys, args) as T);
          });
        });
      }
      return Promise.resolve(runCronLua(keys, args) as T);
    },
    pipeline(): ObserveRedisPipeline {
      const ops: Array<() => void> = [];
      const pipe: ObserveRedisPipeline = {
        set(key, value, options) {
          ops.push(() => {
            strings.set(key, { value: structuredClone(value), ex: options?.ex });
          });
          return pipe;
        },
        lpush() {
          ops.push(() => {});
          return pipe;
        },
        ltrim() {
          ops.push(() => {});
          return pipe;
        },
        hincrby(key, field, increment) {
          ops.push(() => {
            let h = hashes.get(key);
            if (!h) {
              h = new Map();
              hashes.set(key, h);
            }
            h.set(field, (h.get(field) ?? 0) + increment);
          });
          return pipe;
        },
        expire(key, seconds) {
          ops.push(() => {
            hashTtls.set(key, seconds);
          });
          return pipe;
        },
        get() {
          ops.push(() => {});
          return pipe;
        },
        hgetall() {
          ops.push(() => {});
          return pipe;
        },
        eval(_script, keys, args) {
          ops.push(() => {
            runCronLua(keys, args);
          });
          return pipe;
        },
        exec() {
          pipelineExecs += 1;
          totalCommands += ops.length;
          if (opts?.failExec) return Promise.reject(new Error('Redis pipeline failed'));
          if (opts?.hangWrites) {
            return new Promise<unknown[]>((resolve) => {
              pendingResolvers.push(() => {
                for (const op of ops) op();
                resolve(ops.map(() => 'OK'));
              });
            });
          }
          for (const op of ops) op();
          return Promise.resolve(ops.map(() => 'OK'));
        },
      };
      return pipe;
    },
  };

  return {
    client,
    strings,
    hashes,
    hashTtls,
    getTotalCommands: () => totalCommands,
    getPipelineExecs: () => pipelineExecs,
    getGetCalls: () => getCalls,
    getEvalCalls: () => evalCalls,
    flushPending: () => {
      while (pendingResolvers.length > 0) {
        pendingResolvers.shift()?.();
      }
    },
  };
}

describe('recordCronRun', () => {
  it('writes last run + daily ok counter atomically in 1 EVAL command on success', async () => {
    const store = createMemoryRedis();
    const t1 = new Date('2026-06-01T10:00:00.000Z');

    const res = await recordCronRun(
      'sync-f1',
      { ok: true, durationMs: 1_234, errorCount: 0 },
      { now: t1, redis: store.client },
    );

    expect(res.written).toBe(true);
    expect(res.commands).toBe(1);
    expect(store.getTotalCommands()).toBe(1);
    expect(store.getEvalCalls()).toBe(1);
    expect(store.getGetCalls()).toBe(0);

    const last = store.strings.get(cronLastKey('sync-f1'));
    expect(last?.ex).toBe(CRON_LAST_TTL_S);
    expect(last?.value).toEqual({
      at: '2026-06-01T10:00:00.000Z',
      ok: true,
      okAt: '2026-06-01T10:00:00.000Z',
      fails: 0,
      durationMs: 1234,
      errorCount: 0,
    });

    const dayKey = cronDayKey('2026-06-01');
    expect(store.hashes.get(dayKey)?.get('sync-f1:ok')).toBe(1);
    expect(store.hashTtls.get(dayKey)).toBe(CRON_DAY_TTL_S);
  });

  it('preserves okAt across consecutive failures and resets fails on next success without GET', async () => {
    const store = createMemoryRedis();

    await recordCronRun(
      'sync-news',
      { ok: true, durationMs: 500, errorCount: 0 },
      { now: new Date('2026-06-01T09:00:00.000Z'), redis: store.client },
    );
    await recordCronRun(
      'sync-news',
      { ok: false, durationMs: 800, errorCount: 2 },
      { now: new Date('2026-06-01T12:00:00.000Z'), redis: store.client },
    );
    await recordCronRun(
      'sync-news',
      { ok: false, durationMs: 900, errorCount: 1 },
      { now: new Date('2026-06-01T15:00:00.000Z'), redis: store.client },
    );

    expect(store.getGetCalls()).toBe(0);
    expect(store.getEvalCalls()).toBe(3);

    expect(store.strings.get(cronLastKey('sync-news'))?.value).toEqual({
      at: '2026-06-01T15:00:00.000Z',
      ok: false,
      okAt: '2026-06-01T09:00:00.000Z',
      fails: 2,
      durationMs: 900,
      errorCount: 1,
    });

    const dayHash = store.hashes.get(cronDayKey('2026-06-01'));
    expect(dayHash?.get('sync-news:ok')).toBe(1);
    expect(dayHash?.get('sync-news:fail')).toBe(2);

    await recordCronRun(
      'sync-news',
      { ok: true, durationMs: 420, errorCount: 0 },
      { now: new Date('2026-06-01T18:00:00.000Z'), redis: store.client },
    );

    expect(store.strings.get(cronLastKey('sync-news'))?.value).toEqual({
      at: '2026-06-01T18:00:00.000Z',
      ok: true,
      okAt: '2026-06-01T18:00:00.000Z',
      fails: 0,
      durationMs: 420,
      errorCount: 0,
    });
  });

  it('increments fails atomically across concurrent failing runs (no read-modify-write race)', async () => {
    const store = createMemoryRedis({ asyncGet: true });

    await Promise.all([
      recordCronRun(
        'sync-f1',
        { ok: false, durationMs: 300, errorCount: 1 },
        { now: new Date('2026-06-01T12:00:00.000Z'), redis: store.client },
      ),
      recordCronRun(
        'sync-f1',
        { ok: false, durationMs: 400, errorCount: 1 },
        { now: new Date('2026-06-01T12:00:01.000Z'), redis: store.client },
      ),
    ]);

    expect(store.getGetCalls()).toBe(0);
    expect(store.getEvalCalls()).toBe(2);
    expect((store.strings.get(cronLastKey('sync-f1'))?.value as { fails: number }).fails).toBe(2);
  });

  it('never throws when Redis fails', async () => {
    const store = createMemoryRedis({ failExec: true, failReads: true });
    await expect(
      recordCronRun('sync-media', { ok: false, durationMs: 100 }, { redis: store.client }),
    ).resolves.toEqual({ written: false, commands: 0 });
  });
});

describe('withCronRun', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('leaves cron response and HTTP status untouched when Redis throws', async () => {
    const failingStore = createMemoryRedis({ failExec: true, failReads: true });

    const okRes = await withCronRun(
      'sync-f1',
      (ctx) => {
        observe('jolpica', 150, 'ok');
        ctx.setErrorCount(0);
        return Promise.resolve(NextResponse.json({ upserted: 3, errors: [] }, { status: 200 }));
      },
      { redis: failingStore.client },
    );

    expect(okRes.status).toBe(200);
    await expect(okRes.json()).resolves.toEqual({ upserted: 3, errors: [] });

    const errRes = await withCronRun(
      'sync-f1',
      (ctx) => {
        ctx.setErrorCount(1);
        return Promise.resolve(NextResponse.json({ error: 'Sync failed' }, { status: 500 }));
      },
      { redis: failingStore.client },
    );

    expect(errRes.status).toBe(500);
    await expect(errRes.json()).resolves.toEqual({ error: 'Sync failed' });
  });

  it('uses after() in a request scope so recording never holds the response', async () => {
    const hangingStore = createMemoryRedis({ hangWrites: true });
    const scheduled: Array<() => void | Promise<void>> = [];

    const res = await withCronRun(
      'sync-news',
      (ctx) => {
        observe('rss', 120, 'ok');
        ctx.setErrorCount(2);
        return Promise.resolve(NextResponse.json({ stories: 10, errors: ['dead-feed-1', 'dead-feed-2'] }));
      },
      {
        redis: hangingStore.client,
        now: () => new Date('2026-06-01T10:00:00.000Z'),
        schedule: (cb) => {
          scheduled.push(cb);
        },
      },
    );

    // Response returned immediately while Redis has not been written yet.
    expect(res.status).toBe(200);
    expect(scheduled).toHaveLength(1);
    expect(hangingStore.strings.has(cronLastKey('sync-news'))).toBe(false);

    // Running the scheduled callback flushes both cron record (ok: true, errorCount: 2) and upstream observer.
    const bgPromise = scheduled[0]();
    hangingStore.flushPending();
    await bgPromise;

    expect(hangingStore.strings.get(cronLastKey('sync-news'))?.value).toMatchObject({
      ok: true,
      fails: 0,
      errorCount: 2,
    });
    expect(hangingStore.getPipelineExecs()).toBe(1);
  });

  it('caps recording at 1.5 s when outside a request scope (after throws)', async () => {
    vi.useFakeTimers();
    const hangingStore = createMemoryRedis({ hangWrites: true });

    let resolved = false;
    const promise = withCronRun(
      'sync-f1',
      () => Promise.resolve(NextResponse.json({ ok: true })),
      {
        redis: hangingStore.client,
        schedule: () => {
          throw new Error('`after` was called outside a request scope');
        },
      },
    ).then((r) => {
      resolved = true;
      return r;
    });

    await vi.advanceTimersByTimeAsync(1_400);
    expect(resolved).toBe(false);

    await vi.advanceTimersByTimeAsync(150);
    expect(resolved).toBe(true);
    const res = await promise;
    expect(res.status).toBe(200);
  });
});

describe('sync-media missing tables marks cron run as not ok', () => {
  afterEach(() => {
    vi.doUnmock('@/lib/cronAuth');
    vi.doUnmock('@/lib/media/sync');
    vi.doUnmock('@/lib/cron/runRecord');
    vi.resetModules();
    vi.restoreAllMocks();
  });

  it('returns 200 skipped and calls ctx.setOk(false) when media tables are missing', async () => {
    const setOkSpy = vi.fn<(ok: boolean) => void>();

    vi.resetModules();
    vi.doMock('@/lib/cronAuth', () => ({
      isCronAuthorized: () => Promise.resolve(true),
      isCronTriggerAllowed: () => Promise.resolve(true),
    }));
    vi.doMock('@/lib/media/sync', () => ({
      runMediaSync: () => Promise.reject(new Error('relation "public.media_assets" does not exist')),
    }));
    vi.doMock('@/lib/cron/runRecord', () => ({
      withCronRun: async <T extends Response>(
        _job: string,
        handler: (ctx: { observer: unknown; setErrorCount: (n: number) => void; setOk: (ok: boolean) => void }) => Promise<T>,
      ) =>
        handler({
          observer: {},
          setErrorCount: vi.fn(),
          setOk: setOkSpy,
        }),
    }));

    const { GET } = await import('@/app/api/cron/sync-media/route');
    const res = await GET(new NextRequest('http://localhost/api/cron/sync-media'));

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      skipped: true,
      reason: 'media tables not migrated yet',
    });
    expect(setOkSpy).toHaveBeenCalledWith(false);
  });
});

describe('unauthorised cron route calls write nothing', () => {
  const prevSecret = process.env.CRON_SECRET;
  const prevRedisUrl = process.env.UPSTASH_REDIS_REST_URL;
  const prevRedisToken = process.env.UPSTASH_REDIS_REST_TOKEN;

  beforeEach(() => {
    process.env.CRON_SECRET = 'valid-secret';
    process.env.UPSTASH_REDIS_REST_URL = 'https://redis.example.test';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'test-token';
  });

  afterEach(() => {
    if (prevSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prevSecret;
    if (prevRedisUrl === undefined) delete process.env.UPSTASH_REDIS_REST_URL;
    else process.env.UPSTASH_REDIS_REST_URL = prevRedisUrl;
    if (prevRedisToken === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN;
    else process.env.UPSTASH_REDIS_REST_TOKEN = prevRedisToken;
    vi.restoreAllMocks();
  });

  it('returns 401 and makes zero Redis/fetch writes on unauthorised request', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const { GET } = await import('@/app/api/cron/notify-sessions/route');

    const res = await GET(
      new NextRequest('http://localhost/api/cron/notify-sessions', {
        headers: { authorization: 'Bearer wrong-secret' },
      }),
    );

    expect(res.status).toBe(401);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
