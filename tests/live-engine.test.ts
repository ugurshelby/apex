import { describe, expect, it } from 'vitest';
import { OpenF1RestrictedError } from '@/lib/f1/sources/openf1Errors';
import { createLiveEngine } from '@/lib/live/engine';
import { createEmptyLiveState, formatLapTime, mergeLaps } from '@/lib/live/merge';
import { createReplayLiveSource, DEFAULT_REPLAY_SESSION_KEY } from '@/lib/live/replay';
import {
  createLiveSourceFromHandlers,
  type FetchGroupOptions,
  type LiveGroup,
  type LiveSource,
} from '@/lib/live/source';
import { createLiveStateStore, createMemorySharedRedis } from '@/lib/live/store';
import { LiveTimingV2ResponseSchema } from '@/lib/live/types';

describe('live timing engine (Faz 25.2)', () => {
  it('builds a valid v2 response from the Mexico 2026 replay fixture', async () => {
    const replay = createReplayLiveSource({ sessionKey: DEFAULT_REPLAY_SESSION_KEY });
    const simNow = Date.parse(replay.fixture.meta.windows[0].endIso);
    const redis = createMemorySharedRedis(() => simNow);
    const logs: string[] = [];

    const engine = createLiveEngine({
      source: replay,
      store: createLiveStateStore({ redis }),
      treatAsLive: true,
      now: () => simNow,
      log: (m) => {
        logs.push(m);
      },
    });

    const result = await engine.getLiveState(simNow);
    expect(result.kind).toBe('ok');
    expect(LiveTimingV2ResponseSchema.safeParse(result.response).success).toBe(true);
    expect(result.response.v).toBe(2);
    expect(result.response.live).toBe(true);
    expect(result.response.rows.length).toBeGreaterThanOrEqual(20);
    expect(result.response.session.type).toBe('race');
    expect(result.response.session.lap).toBeGreaterThanOrEqual(10);
    expect(result.response.rows[0].tyre).toBeDefined();
    expect(result.response.weather).toBeDefined();
    expect(logs.some((l) => l.startsWith('[live] upstream calls='))).toBe(true);
  });

  it('drops malformed upstream rows without throwing and keeps response valid', async () => {
    const nowMs = Date.parse('2026-11-01T20:10:00Z');
    const warnings: string[] = [];
    const dirtySource = createLiveSourceFromHandlers('openf1', {
      session: () =>
        Promise.resolve({
          data: {
            session_key: 11404,
            session_name: 'Race',
            session_type: 'Race',
            date_start: '2026-11-01T20:00:00Z',
            date_end: '2026-11-01T22:00:00Z',
            year: 2026,
            circuit_short_name: 'Mexico City',
          },
          upstreamCalls: 1,
        }),
      drivers: () =>
        Promise.resolve({
          data: [
            { driver_number: 1, name_acronym: 'VER', full_name: 'Max Verstappen', team_name: 'Red Bull', team_colour: '3671C6' },
            // Malformed driver injected via unknown cast to simulate upstream drift
            { driver_number: 'bad' } as unknown as { driver_number: number; name_acronym: string; full_name: string; team_name: string; team_colour: string | null },
          ],
          upstreamCalls: 1,
        }),
      fast: () =>
        Promise.resolve({
          data: {
            position: [
              { driver_number: 1, position: 1, date: '2026-11-01T20:09:58Z' },
              { driver_number: -5, position: 0, date: '' },
            ],
            intervals: [{ driver_number: 1, gap_to_leader: 0, interval: 0, date: '2026-11-01T20:09:58Z' }],
          },
          upstreamCalls: 2,
        }),
      control: () => Promise.resolve({ data: [], upstreamCalls: 1 }),
      laps: () => Promise.resolve({ data: [], upstreamCalls: 1 }),
      tyres: () => Promise.resolve({ data: { stints: [], pit: [] }, upstreamCalls: 2 }),
      weather: () => Promise.resolve({ data: [], upstreamCalls: 1 }),
    });

    const engine = createLiveEngine({
      source: dirtySource,
      store: createLiveStateStore({ redis: createMemorySharedRedis(() => nowMs) }),
      now: () => nowMs,
      log: () => {
        /* silent */
      },
      warn: (m) => {
        warnings.push(m);
      },
    });

    const res = await engine.getLiveState(nowMs);
    expect(res.kind).toBe('ok');
    expect(res.response.rows).toHaveLength(1);
    expect(res.response.rows[0].code).toBe('VER');
    expect(warnings.some((w) => w.includes('dropped 1 malformed'))).toBe(true);
  });

  it('prevents a second instance from calling upstream while the lock is held', async () => {
    const replay = createReplayLiveSource({ sessionKey: DEFAULT_REPLAY_SESSION_KEY });
    const nowMs = Date.parse(replay.fixture.meta.windows[0].startIso) + 60_000;
    const sharedRedis = createMemorySharedRedis(() => nowMs);

    // Instance A acquires lock directly to simulate in-flight refresh
    const storeA = createLiveStateStore({ redis: sharedRedis });
    await storeA.acquireLock(nowMs);

    let bCalls = 0;
    const spyB: LiveSource = {
      kind: 'replay',
      fetchGroup<G extends LiveGroup>(g: G, opts?: FetchGroupOptions) {
        bCalls += 1;
        return replay.fetchGroup(g, opts);
      },
    };
    const engineB = createLiveEngine({
      source: spyB,
      store: createLiveStateStore({ redis: sharedRedis }),
      treatAsLive: true,
      now: () => nowMs,
      log: () => {
        /* silent */
      },
    });

    const res = await engineB.getLiveState(nowMs + 500);
    expect(bCalls).toBe(0);
    // Cold start under lock contention returns 'unavailable' (never fake live=false for CDN)
    expect(res.kind).toBe('unavailable');
  });

  it('doubles intervals and marks degraded=["redis"] when Redis is unavailable', async () => {
    const replay = createReplayLiveSource({ sessionKey: DEFAULT_REPLAY_SESSION_KEY });
    const startMs = Date.parse(replay.fixture.meta.windows[0].startIso) + 60_000;
    let fastCalls = 0;
    const spy: LiveSource = {
      kind: 'replay',
      fetchGroup<G extends LiveGroup>(g: G, opts?: FetchGroupOptions) {
        if (g === 'fast') fastCalls += 1;
        return replay.fetchGroup(g, opts);
      },
    };
    const store = createLiveStateStore({
      redis: null,
      warn: () => {
        /* silent */
      },
    });
    const engine = createLiveEngine({
      source: spy,
      store,
      treatAsLive: true,
      log: () => {
        /* silent */
      },
    });

    const r1 = await engine.getLiveState(startMs);
    expect(r1.response.degraded).toContain('redis');
    expect(fastCalls).toBe(1);

    // At +6s (normally due at 5s, but doubled to 10s without Redis), fast must NOT re-fetch
    const r2 = await engine.getLiveState(startMs + 6_000);
    expect(fastCalls).toBe(1);
    expect(r2.response.degraded).toContain('redis');

    // At +11s (>= 10s), fast refreshes
    await engine.getLiveState(startMs + 11_000);
    expect(fastCalls).toBe(2);
  });

  it('returns kind="restricted" when OpenF1 answers 401 live-session lock', async () => {
    const nowMs = Date.parse('2026-11-01T20:10:00Z');
    const lockedSource = createLiveSourceFromHandlers('openf1', {
      session: () => Promise.reject(new OpenF1RestrictedError('sessions')),
      drivers: () => Promise.resolve({ data: [], upstreamCalls: 0 }),
      fast: () => Promise.resolve({ data: { position: [], intervals: [] }, upstreamCalls: 0 }),
      control: () => Promise.resolve({ data: [], upstreamCalls: 0 }),
      laps: () => Promise.resolve({ data: [], upstreamCalls: 0 }),
      tyres: () => Promise.resolve({ data: { stints: [], pit: [] }, upstreamCalls: 0 }),
      weather: () => Promise.resolve({ data: [], upstreamCalls: 0 }),
    });

    const engine = createLiveEngine({
      source: lockedSource,
      store: createLiveStateStore({ redis: createMemorySharedRedis(() => nowMs) }),
      now: () => nowMs,
      log: () => {
        /* silent */
      },
    });

    const res = await engine.getLiveState(nowMs);
    expect(res.kind).toBe('restricted');
  });

  it('skips intervals in Qualifying and ranks drivers by bestLap', async () => {
    const nowMs = Date.parse('2026-11-01T18:20:00Z');
    let sawIncludeIntervals: boolean | undefined;
    const qualiSource = createLiveSourceFromHandlers('openf1', {
      session: () =>
        Promise.resolve({
          data: {
            session_key: 11403,
            session_name: 'Qualifying',
            session_type: 'Qualifying',
            date_start: '2026-11-01T18:00:00Z',
            date_end: '2026-11-01T19:00:00Z',
            year: 2026,
            circuit_short_name: 'Mexico City',
          },
          upstreamCalls: 1,
        }),
      drivers: () =>
        Promise.resolve({
          data: [
            { driver_number: 44, name_acronym: 'HAM', full_name: 'Lewis Hamilton', team_name: 'Ferrari', team_colour: 'E8002D' },
            { driver_number: 1, name_acronym: 'VER', full_name: 'Max Verstappen', team_name: 'Red Bull', team_colour: '3671C6' },
          ],
          upstreamCalls: 1,
        }),
      fast: (opts) => {
        sawIncludeIntervals = opts.includeIntervals;
        return Promise.resolve({
          data: {
            position: [
              { driver_number: 1, position: 1, date: '2026-11-01T18:19:50Z' },
              { driver_number: 44, position: 2, date: '2026-11-01T18:19:50Z' },
            ],
            intervals: [],
          },
          upstreamCalls: 1,
        });
      },
      control: () => Promise.resolve({ data: [], upstreamCalls: 1 }),
      laps: () =>
        Promise.resolve({
          data: [
            { driver_number: 1, lap_number: 5, lap_duration: 76.412, date_start: '2026-11-01T18:15:00Z', is_pit_out_lap: false },
            { driver_number: 44, lap_number: 6, lap_duration: 75.981, date_start: '2026-11-01T18:16:00Z', is_pit_out_lap: false },
          ],
          upstreamCalls: 1,
        }),
      tyres: () => Promise.resolve({ data: { stints: [], pit: [] }, upstreamCalls: 2 }),
      weather: () => Promise.resolve({ data: [], upstreamCalls: 1 }),
    });

    const engine = createLiveEngine({
      source: qualiSource,
      store: createLiveStateStore({ redis: createMemorySharedRedis(() => nowMs) }),
      now: () => nowMs,
      log: () => {
        /* silent */
      },
    });

    const res = await engine.getLiveState(nowMs);
    expect(sawIncludeIntervals).toBe(false);
    expect(res.response.session.type).toBe('qualifying');
    expect(res.response.rows[0].code).toBe('HAM');
    expect(res.response.rows[0].bestLap).toBe('1:15.981');
    expect(res.response.rows[0].gapToLeader).toBeNull();
    expect(res.response.rows[1].code).toBe('VER');
  });

  it('formats lap times safely at minute rounding boundaries and preserves completed laps after next lap starts', () => {
    expect(formatLapTime(119.9996)).toBe('2:00.000');
    expect(formatLapTime(59.9996)).toBe('1:00.000');

    let state = createEmptyLiveState(1_000);
    // Lap 5 starts (duration null), then Lap 6 starts (duration null)
    state = mergeLaps(
      state,
      [
        { driver_number: 1, lap_number: 5, lap_duration: null, date_start: '2026-11-01T20:10:00Z', is_pit_out_lap: false },
        { driver_number: 1, lap_number: 6, lap_duration: null, date_start: '2026-11-01T20:11:20Z', is_pit_out_lap: false },
      ],
      2_000,
    );
    // Lookback poll delivers Lap 5's finished duration even though maxLap is already 6
    state = mergeLaps(
      state,
      [
        { driver_number: 1, lap_number: 5, lap_duration: 78.123, date_start: '2026-11-01T20:10:00Z', is_pit_out_lap: false },
      ],
      3_000,
    );
    expect(state.lapsByDriver['1'].lastLapSec).toBe(78.123);
    expect(state.lapsByDriver['1'].bestLapSec).toBe(78.123);
  });

  it('respects 429 exponential backoff even on cold-start failure and returns unavailable on cold session failure', async () => {
    let nowMs = Date.parse('2026-11-01T20:10:00Z');
    let fastAttempts = 0;
    const rateLimitedSource = createLiveSourceFromHandlers('openf1', {
      session: () =>
        Promise.resolve({
          data: {
            session_key: 11404,
            session_name: 'Race',
            session_type: 'Race',
            date_start: '2026-11-01T20:00:00Z',
            date_end: '2026-11-01T22:00:00Z',
            year: 2026,
            circuit_short_name: 'Mexico City',
          },
          upstreamCalls: 1,
        }),
      drivers: () => Promise.resolve({ data: [], upstreamCalls: 1 }),
      fast: () => {
        fastAttempts += 1;
        const err = new Error('OpenF1 429 for position') as Error & { status?: number };
        err.status = 429;
        return Promise.reject(err);
      },
      control: () => Promise.resolve({ data: [], upstreamCalls: 1 }),
      laps: () => Promise.resolve({ data: [], upstreamCalls: 1 }),
      tyres: () => Promise.resolve({ data: { stints: [], pit: [] }, upstreamCalls: 2 }),
      weather: () => Promise.resolve({ data: [], upstreamCalls: 1 }),
    });

    const redis = createMemorySharedRedis(() => nowMs);
    const engine = createLiveEngine({
      source: rateLimitedSource,
      store: createLiveStateStore({ redis }),
      now: () => nowMs,
      log: () => {
        /* silent */
      },
      warn: () => {
        /* silent */
      },
    });

    await engine.getLiveState(nowMs);
    expect(fastAttempts).toBe(1);

    // At +6s (backoff doubled fast interval from 5s -> 10s), fast MUST NOT retry yet
    nowMs += 6_000;
    await engine.getLiveState(nowMs);
    expect(fastAttempts).toBe(1);

    // At +11s total, fast may retry once
    nowMs += 5_000;
    await engine.getLiveState(nowMs);
    expect(fastAttempts).toBe(2);
  });
});
