/**
 * System health report & shared check tests (Faz 33 §6.2).
 *
 * Covers:
 * - Strict whitelist schema: output keys are a strict subset of schema;
 *   any injected extra field at top-level or nested levels is rejected.
 * - No Redis -> `unknown` checks and omitted metric fields (never zeros or guesses).
 * - Identical `checks` output to the shared evaluator (`evaluateSystemChecks`)
 *   used by `/api/health`.
 * - Single Supabase anon query for snapshot ages; DB errors never throw.
 * - Zero forbidden strings (error messages, stacks, env names, route paths, IPs, key fragments).
 */

import { describe, expect, it, vi } from 'vitest';
import {
  CRON_JOBS,
  cronDayKey,
  cronLastKey,
  type CronJobId,
  type CronLastRun,
} from '@/lib/cron/runRecord';
import {
  evaluateSystemChecks,
  getCronJobIntervalsS,
} from '@/lib/health/checks';
import {
  SystemReportSchema,
  getSystemReport,
  parseSystemReport,
} from '@/lib/health/report';
import type { ObserveRedisClient, ObserveRedisPipeline } from '@/lib/observe/redis';
import { readTierDayKey, readTierHourKey } from '@/lib/observe/tier';
import {
  UPSTREAM_SOURCES,
  upstreamLatestKey,
  type UpstreamRunSummary,
} from '@/lib/observe/upstream';
import type { CalendarRace } from '@/lib/f1Calendar';
import type { ReplayIndex } from '@/lib/replay/pack';

function createMockReadRedis(opts: {
  strings?: Map<string, unknown>;
  hashes?: Map<string, Record<string, string | number>>;
  fail?: boolean;
}): { client: ObserveRedisClient; pipelineCount: () => number } {
  const strings = opts.strings ?? new Map<string, unknown>();
  const hashes = opts.hashes ?? new Map<string, Record<string, string | number>>();
  let pipeCount = 0;

  const client: ObserveRedisClient = {
    get: <T = unknown>(key: string) =>
      Promise.resolve((strings.get(key) as T | undefined) ?? null),
    hincrby: () => Promise.resolve(1),
    expire: () => Promise.resolve(1),
    eval: <T = unknown>() => Promise.resolve(null as T),
    pipeline(): ObserveRedisPipeline {
      const results: Array<() => unknown> = [];
      const pipe: ObserveRedisPipeline = {
        set: () => pipe,
        lpush: () => pipe,
        ltrim: () => pipe,
        hincrby: () => pipe,
        expire: () => pipe,
        eval: () => pipe,
        get(key) {
          results.push(() => strings.get(key) ?? null);
          return pipe;
        },
        hgetall(key) {
          results.push(() => hashes.get(key) ?? null);
          return pipe;
        },
        exec() {
          pipeCount += 1;
          if (opts.fail) {
            return Promise.reject(new Error('Upstash ECONNREFUSED 10.0.0.1 secret-token-abc'));
          }
          return Promise.resolve(results.map((fn) => fn()));
        },
      };
      return pipe;
    },
  };

  return { client, pipelineCount: () => pipeCount };
}

const SAMPLE_RACES: CalendarRace[] = [
  {
    round: '1',
    raceName: 'Australian Grand Prix',
    date: '2026-03-08',
    time: '04:00:00Z',
    Qualifying: { date: '2026-03-07', time: '05:00:00Z' },
  },
];

const SAMPLE_REPLAY_INDEX: ReplayIndex = {
  v: 1,
  season: 2026,
  packs: [
    {
      round: 1,
      packId: '2026-1-race-a1b2c3d4',
      name: 'Australian Grand Prix',
      circuitId: 'albert_park',
      date: '2026-03-08',
      winnerCode: 'NOR',
    },
  ],
};

describe('getSystemReport — no Redis / missing data honesty', () => {
  it('returns unknown checks and omits unmeasured fields when Redis is absent', async () => {
    const now = new Date('2026-03-10T12:00:00.000Z');
    const report = await getSystemReport(now, {
      season: 2026,
      redis: null,
      readSnapshotAges: () => Promise.resolve({ dbStatus: 'unknown', latestByType: new Map() }),
      readCalendarRaces: () => Promise.resolve(null),
      readReplayIndex: () => Promise.resolve({ v: 1, season: 2026, packs: [] }),
      hasOpenF1Credentials: () => false,
      isReplayDisabled: () => false,
    });

    expect(SystemReportSchema.safeParse(report).success).toBe(true);
    expect(report.at).toBe('2026-03-10T12:00:00.000Z');
    expect(report.checks).toEqual({
      f1: 'unknown',
      news: 'unknown',
      media: 'unknown',
      db: 'unknown',
      story: 'unknown',
      replay: 'unknown',
    });

    // No guessed zeros for jobs, sources, or fallback.
    expect(report.fallback).toBeUndefined();
    expect(report.snapshots).toEqual([]);
    for (const job of report.jobs) {
      expect(job.lastOkAt).toBeUndefined();
      expect(job.lastDurationMs).toBeUndefined();
      expect(job.fails).toBeUndefined();
      expect(job.lastErrors).toBeUndefined();
      expect(job.days).toEqual([]);
    }
    for (const src of report.sources) {
      expect(Object.keys(src)).toEqual(['id']);
    }
  });

  it('never throws when both Redis and DB error out, and leaks no error strings', async () => {
    const { client } = createMockReadRedis({ fail: true });
    const now = new Date('2026-03-10T12:00:00.000Z');

    const report = await getSystemReport(now, {
      season: 2026,
      redis: client,
      readSnapshotAges: () =>
        Promise.reject(new Error('PG_PASSWORD=secret 192.168.1.50 /api/cron/sync-f1 stack')),
      readCalendarRaces: () => Promise.reject(new Error('UPSTASH_REDIS_REST_TOKEN leaked')),
      readReplayIndex: () => Promise.reject(new Error('Storage failed')),
      hasOpenF1Credentials: () => false,
      isReplayDisabled: () => false,
    });

    expect(SystemReportSchema.safeParse(report).success).toBe(true);
    expect(report.checks.db).toBe('down');
    expect(report.checks.f1).toBe('unknown');
    expect(report.fallback).toBeUndefined();
    expect(report.live.packs).toBeUndefined();

    const serialized = JSON.stringify(report);
    expect(serialized).not.toMatch(/PG_PASSWORD|UPSTASH|ECONNREFUSED|192\.168|10\.0\.0|\/api\/cron\/|stack|secret/i);
  });
});

describe('getSystemReport — measured data and /api/health check parity', () => {
  it('reads Redis in one pipeline, computes exact report, and matches evaluateSystemChecks', async () => {
    const now = new Date('2026-03-09T12:00:00.000Z');
    const strings = new Map<string, unknown>();
    const hashes = new Map<string, Record<string, string | number>>();

    const f1Run: CronLastRun = {
      at: '2026-03-09T11:45:00.000Z',
      ok: true,
      okAt: '2026-03-09T11:45:00.000Z',
      fails: 0,
      durationMs: 1_850,
      errorCount: 0,
    };
    // sync-news interval is 3h (10800s): 7h old is > 2x (6h) and <= 6x (18h) -> late.
    const newsRun: CronLastRun = {
      at: '2026-03-09T05:00:00.000Z',
      ok: true,
      okAt: '2026-03-09T05:00:00.000Z',
      fails: 0,
      durationMs: 4_100,
      errorCount: 0,
    };
    // sync-media with 3 consecutive fails -> down.
    const mediaRun: CronLastRun = {
      at: '2026-03-09T11:00:00.000Z',
      ok: false,
      okAt: '2026-03-08T18:00:00.000Z',
      fails: 3,
      durationMs: 2_300,
      errorCount: 1,
    };

    strings.set(cronLastKey('sync-f1'), f1Run);
    strings.set(cronLastKey('sync-news'), newsRun);
    strings.set(cronLastKey('sync-media'), mediaRun);

    const jolpicaSummary: UpstreamRunSummary = {
      at: '2026-03-09T11:45:00.000Z',
      n: 5,
      p50: 140,
      p95: 320,
      max: 410,
      outcomes: { ok: 4, http_error: 1, timeout: 0, invalid: 0 },
    };
    strings.set(upstreamLatestKey('jolpica'), jolpicaSummary);

    hashes.set(cronDayKey('2026-03-09'), { 'sync-f1:ok': '20', 'sync-f1:fail': '1' });
    hashes.set(cronDayKey('2026-03-08'), { 'sync-f1:ok': '48' });
    hashes.set(readTierDayKey('2026-03-09'), { t2: '2', t3: '1' });
    hashes.set(readTierDayKey('2026-03-01'), { t2: '5', t3: '0' });
    hashes.set(readTierHourKey('2026-03-09T11'), { t2: '2', t3: '1' });

    const { client, pipelineCount } = createMockReadRedis({ strings, hashes });

    const snapshotAges = new Map([
      ['calendar', '2026-03-09T11:45:00.000Z'] as const,
      ['standings_drivers', '2026-03-09T11:45:00.000Z'] as const,
      ['standings_constructors', '2026-03-09T11:45:00.000Z'] as const,
      ['results', '2026-03-09T11:45:00.000Z'] as const,
      ['qualifying', '2026-03-07T07:00:00.000Z'] as const,
    ]);

    const presentStoryRounds = new Set<number>([1]);

    const report = await getSystemReport(now, {
      season: 2026,
      redis: client,
      readSnapshotAges: () =>
        Promise.resolve({
          dbStatus: 'ok',
          latestByType: new Map(snapshotAges),
        }),
      readCalendarRaces: () => Promise.resolve(SAMPLE_RACES),
      readPresentStoryRounds: () => Promise.resolve(presentStoryRounds),
      readReplayIndex: () => Promise.resolve(SAMPLE_REPLAY_INDEX),
      hasOpenF1Credentials: () => false,
      isReplayDisabled: () => false,
    });

    expect(pipelineCount()).toBe(1);
    expect(SystemReportSchema.safeParse(report).success).toBe(true);

    // Exact parity with the shared check function (/api/health).
    const lastRuns = new Map<CronJobId, CronLastRun | null>([
      ['sync-f1', f1Run],
      ['sync-news', newsRun],
      ['sync-media', mediaRun],
      ['notify-sessions', null],
    ]);
    const expectedChecks = evaluateSystemChecks({
      nowMs: now.getTime(),
      redisAvailable: true,
      lastRuns,
      dbStatus: 'ok',
      races: SAMPLE_RACES,
      presentStoryRounds,
      replayIndex: SAMPLE_REPLAY_INDEX,
      intervalsS: getCronJobIntervalsS(),
    });
    expect(report.checks).toEqual(expectedChecks);
    expect(report.checks).toEqual({
      f1: 'ok',
      news: 'late',
      media: 'down',
      db: 'ok',
      story: 'ok',
      replay: 'ok',
    });

    const f1Job = report.jobs.find((j) => j.id === 'sync-f1');
    expect(f1Job).toEqual({
      id: 'sync-f1',
      everyS: 1_800,
      lastOkAt: '2026-03-09T11:45:00.000Z',
      lastDurationMs: 1_850,
      fails: 0,
      lastErrors: 0,
      days: [
        { date: '2026-03-08', ok: 48, fail: 0 },
        { date: '2026-03-09', ok: 20, fail: 1 },
      ],
    });

    const jolpicaSource = report.sources.find((s) => s.id === 'jolpica');
    expect(jolpicaSource).toEqual({
      id: 'jolpica',
      lastAt: '2026-03-09T11:45:00.000Z',
      n: 5,
      p50: 140,
      p95: 320,
      max: 410,
      outcomes: { ok: 4, http_error: 1, timeout: 0, invalid: 0 },
    });

    // Unmeasured sources carry only `id`.
    const f1dbSource = report.sources.find((s) => s.id === 'f1db');
    expect(f1dbSource).toEqual({ id: 'f1db' });

    expect(report.fallback).toEqual({
      last24h: { t2: 2, t3: 1 },
      last30d: { t2: 7, t3: 1 },
    });

    expect(report.live).toEqual({
      mode: 'replay',
      packs: 1,
      latestPackAt: '2026-03-08',
    });

    const sprintSnap = report.snapshots.find((s) => s.type === 'sprint');
    expect(sprintSnap).toEqual({ type: 'sprint', state: 'missing' });
    expect(report.jobs.map((j) => j.id)).toEqual([...CRON_JOBS]);
    expect(report.sources.map((s) => s.id)).toEqual([...UPSTREAM_SOURCES]);
  });

  it('aggregates last24h across UTC midnight from hourly buckets and publishes lastErrors on jobs', async () => {
    const now = new Date('2026-03-09T12:00:00.000Z');
    const strings = new Map<string, unknown>();
    const hashes = new Map<string, Record<string, string | number>>();

    // 2xx run with partial feed errors: still ok, fails === 0, lastErrors === 2.
    strings.set(cronLastKey('sync-news'), {
      at: '2026-03-09T11:30:00.000Z',
      ok: true,
      okAt: '2026-03-09T11:30:00.000Z',
      fails: 0,
      durationMs: 3_200,
      errorCount: 2,
    } satisfies CronLastRun);

    // Rolling 24h window for 2026-03-09T12:00Z is 2026-03-08T13..2026-03-09T12.
    hashes.set(readTierHourKey('2026-03-08T12'), { t2: '9', t3: '9' }); // outside 24h window
    hashes.set(readTierHourKey('2026-03-08T18'), { t2: '3', t3: '1' }); // inside 24h (previous UTC day)
    hashes.set(readTierHourKey('2026-03-09T11'), { t2: '2', t3: '0' }); // inside 24h (today)
    hashes.set(readTierDayKey('2026-03-08'), { t2: '12', t3: '10' });
    hashes.set(readTierDayKey('2026-03-09'), { t2: '2', t3: '0' });

    const { client, pipelineCount } = createMockReadRedis({ strings, hashes });
    const report = await getSystemReport(now, {
      season: 2026,
      redis: client,
      readSnapshotAges: () => Promise.resolve({ dbStatus: 'ok', latestByType: new Map() }),
      readCalendarRaces: () => Promise.resolve(SAMPLE_RACES),
      readPresentStoryRounds: () => Promise.resolve(new Set([1])),
      readReplayIndex: () => Promise.resolve(SAMPLE_REPLAY_INDEX),
      hasOpenF1Credentials: () => false,
      isReplayDisabled: () => false,
    });

    expect(pipelineCount()).toBe(1);
    expect(report.checks.news).toBe('ok');
    expect(report.jobs.find((j) => j.id === 'sync-news')).toMatchObject({
      fails: 0,
      lastErrors: 2,
    });
    expect(report.fallback).toEqual({
      last24h: { t2: 5, t3: 1 },
      last30d: { t2: 14, t3: 10 },
    });
  });

  it('omits unmeasured fallback windows and unknown live.packs instead of publishing zeros', async () => {
    const now = new Date('2026-03-09T12:00:00.000Z');

    // 1) Available Redis with zero recorded cron day counters or tier buckets, and null replay index.
    const emptyRedis = createMockReadRedis({});
    const emptyReport = await getSystemReport(now, {
      season: 2026,
      redis: emptyRedis.client,
      readSnapshotAges: () => Promise.resolve({ dbStatus: 'unknown', latestByType: new Map() }),
      readCalendarRaces: () => Promise.resolve(null),
      readReplayIndex: () => Promise.resolve(null),
      hasOpenF1Credentials: () => false,
      isReplayDisabled: () => false,
    });

    expect(SystemReportSchema.safeParse(emptyReport).success).toBe(true);
    expect(emptyReport.fallback).toBeUndefined();
    expect(emptyReport.live.packs).toBeUndefined();

    // 2) Activity 8 days ago only: last30d publishes 0, last24h remains undefined.
    const oldOnlyHashes = new Map<string, Record<string, string | number>>([
      [cronDayKey('2026-03-01'), { 'sync-f1:ok': '12' }],
    ]);
    const oldOnlyRedis = createMockReadRedis({ hashes: oldOnlyHashes });
    const oldOnlyReport = await getSystemReport(now, {
      season: 2026,
      redis: oldOnlyRedis.client,
      readSnapshotAges: () => Promise.resolve({ dbStatus: 'unknown', latestByType: new Map() }),
      readCalendarRaces: () => Promise.resolve(null),
      readReplayIndex: () => Promise.resolve({ v: 1, season: 2026, packs: [] }),
      hasOpenF1Credentials: () => false,
      isReplayDisabled: () => false,
    });

    expect(SystemReportSchema.safeParse(oldOnlyReport).success).toBe(true);
    expect(oldOnlyReport.fallback).toEqual({
      last30d: { t2: 0, t3: 0 },
    });
    expect(oldOnlyReport.fallback?.last24h).toBeUndefined();
    // Explicitly empty index (not null) is a measured 0.
    expect(oldOnlyReport.live.packs).toBe(0);

    // 3) Cron day counter today with no tier fallbacks: publishes measured 0 in both windows.
    const todayActiveRedis = createMockReadRedis({
      hashes: new Map([[cronDayKey('2026-03-09'), { 'sync-f1:ok': '6' }]]),
    });
    const todayActiveReport = await getSystemReport(now, {
      season: 2026,
      redis: todayActiveRedis.client,
      readSnapshotAges: () => Promise.resolve({ dbStatus: 'unknown', latestByType: new Map() }),
      readCalendarRaces: () => Promise.resolve(null),
      readReplayIndex: () => Promise.resolve(null),
      hasOpenF1Credentials: () => false,
      isReplayDisabled: () => false,
    });
    expect(todayActiveReport.fallback).toEqual({
      last24h: { t2: 0, t3: 0 },
      last30d: { t2: 0, t3: 0 },
    });

    // 4) UTC midnight rollover: 00:05Z with yesterday's cron counter and a run 20m earlier.
    const midnightNow = new Date('2026-03-09T00:05:00.000Z');
    const rolloverRedis = createMockReadRedis({
      strings: new Map([
        [
          cronLastKey('sync-f1'),
          {
            at: '2026-03-08T23:45:00.000Z',
            ok: true,
            okAt: '2026-03-08T23:45:00.000Z',
            fails: 0,
            durationMs: 900,
            errorCount: 0,
          } satisfies CronLastRun,
        ],
      ]),
      hashes: new Map([[cronDayKey('2026-03-08'), { 'sync-f1:ok': '48' }]]),
    });
    const rolloverReport = await getSystemReport(midnightNow, {
      season: 2026,
      redis: rolloverRedis.client,
      readSnapshotAges: () => Promise.resolve({ dbStatus: 'unknown', latestByType: new Map() }),
      readCalendarRaces: () => Promise.resolve(null),
      readReplayIndex: () => Promise.resolve(null),
      hasOpenF1Credentials: () => false,
      isReplayDisabled: () => false,
    });
    expect(rolloverReport.fallback).toEqual({
      last24h: { t2: 0, t3: 0 },
      last30d: { t2: 0, t3: 0 },
    });
  });
});

describe('SystemReportSchema — strict whitelist rejects injected extra fields', () => {
  it('rejects extra fields at root and nested levels', async () => {
    const base = await getSystemReport(new Date('2026-03-10T12:00:00.000Z'), {
      season: 2026,
      redis: null,
      readSnapshotAges: () => Promise.resolve({ dbStatus: 'unknown', latestByType: new Map() }),
      readCalendarRaces: () => Promise.resolve(null),
      readReplayIndex: () => Promise.resolve({ v: 1, season: 2026, packs: [] }),
      hasOpenF1Credentials: () => false,
      isReplayDisabled: () => false,
    });

    expect(parseSystemReport(base).success).toBe(true);

    // Top-level injection
    expect(parseSystemReport({ ...base, debugError: 'boom' }).success).toBe(false);
    // Nested checks injection
    expect(
      parseSystemReport({ ...base, checks: { ...base.checks, secret: 'ok' } }).success,
    ).toBe(false);
    // Nested job injection (e.g. leaking route path)
    expect(
      parseSystemReport({
        ...base,
        jobs: [{ ...base.jobs[0], route: '/api/cron/sync-f1' }, ...base.jobs.slice(1)],
      }).success,
    ).toBe(false);
    // Nested source injection
    expect(
      parseSystemReport({
        ...base,
        sources: [{ ...base.sources[0], endpoint: 'https://api.jolpi.ca' }, ...base.sources.slice(1)],
      }).success,
    ).toBe(false);
    // Nested live injection
    expect(
      parseSystemReport({
        ...base,
        live: { ...base.live, ip: '127.0.0.1' },
      }).success,
    ).toBe(false);
  });
});

describe('getSystemReport — default anon Supabase single query for snapshot ages', () => {
  it('queries f1_snapshots once via anon client for snapshot ages', async () => {
    const selectCalls: string[] = [];

    vi.resetModules();
    vi.doMock('@/lib/supabase', () => ({
      getSupabaseClient: () => ({
        from: (table: string) => ({
          select: (cols: string) => {
            selectCalls.push(`${table}:${cols}`);
            const builder = {
              eq: () => builder,
              is: () => builder,
              in: () => builder,
              order: () => builder,
              limit: () => builder,
              abortSignal: () =>
                Promise.resolve({
                  data: [
                    { type: 'calendar', fetched_at: '2026-03-10T11:00:00+00:00' },
                    { type: 'results', fetched_at: '2026-03-09T10:00:00+00:00' },
                    { type: 'results', fetched_at: '2026-03-08T10:00:00+00:00' },
                  ],
                  error: null,
                }),
            };
            return builder;
          },
        }),
      }),
    }));

    const { getSystemReport: freshGetSystemReport } = await import('@/lib/health/report');
    const report = await freshGetSystemReport(new Date('2026-03-10T12:00:00.000Z'), {
      season: 2026,
      redis: null,
      readCalendarRaces: () => Promise.resolve(SAMPLE_RACES),
      readPresentStoryRounds: () => Promise.resolve(new Set([1])),
      readReplayIndex: () => Promise.resolve(SAMPLE_REPLAY_INDEX),
      hasOpenF1Credentials: () => false,
      isReplayDisabled: () => false,
    });

    expect(selectCalls).toEqual(['f1_snapshots:type, fetched_at']);
    expect(report.checks.db).toBe('ok');
    expect(report.snapshots.find((s) => s.type === 'results')?.fetchedAt).toBe(
      '2026-03-09T10:00:00.000Z',
    );

    vi.doUnmock('@/lib/supabase');
  });
});
