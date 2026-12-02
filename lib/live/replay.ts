/**
 * Fixture-backed replay LiveSource (Faz 25.1).
 *
 * Serves recorded OpenF1 rows for 2026 Mexico City GP (session_key 11404),
 * revealing only records whose timestamp is `<= simNowMs`. Static JSON imports
 * keep the replay fixture bundled cleanly in Next.js serverless and Vitest
 * without runtime filesystem traversal.
 */

import meta11404 from '@/tests/fixtures/live/11404/meta.json';
import session11404 from '@/tests/fixtures/live/11404/session.json';
import drivers11404 from '@/tests/fixtures/live/11404/drivers.json';
import position11404 from '@/tests/fixtures/live/11404/position.json';
import intervals11404 from '@/tests/fixtures/live/11404/intervals.json';
import raceControl11404 from '@/tests/fixtures/live/11404/race_control.json';
import laps11404 from '@/tests/fixtures/live/11404/laps.json';
import stints11404 from '@/tests/fixtures/live/11404/stints.json';
import pit11404 from '@/tests/fixtures/live/11404/pit.json';
import weather11404 from '@/tests/fixtures/live/11404/weather.json';

import {
  createLiveSourceFromHandlers,
  type FetchGroupOptions,
  type LiveSource,
  type RawLiveDriver,
  type RawLiveInterval,
  type RawLiveLap,
  type RawLivePit,
  type RawLivePosition,
  type RawLiveRaceControl,
  type RawLiveSession,
  type RawLiveStint,
  type RawLiveWeather,
} from './source';

export const DEFAULT_REPLAY_SESSION_KEY = 11404;

export interface ReplayWindowMeta {
  label: string;
  lapFrom: number;
  lapTo: number;
  startIso: string;
  endIso: string;
}

export interface ReplayFixtureMeta {
  sessionKey: number;
  recordedAt: string;
  source: string;
  windows: ReplayWindowMeta[];
}

export interface ReplayFixtureData {
  meta: ReplayFixtureMeta;
  session: RawLiveSession;
  drivers: RawLiveDriver[];
  position: RawLivePosition[];
  intervals: RawLiveInterval[];
  raceControl: RawLiveRaceControl[];
  laps: RawLiveLap[];
  stints: RawLiveStint[];
  pit: RawLivePit[];
  weather: RawLiveWeather[];
}

const BUNDLED_FIXTURES = new Map<number, ReplayFixtureData>([
  [
    11404,
    {
      meta: meta11404,
      session: session11404,
      drivers: drivers11404,
      position: position11404,
      intervals: intervals11404,
      raceControl: raceControl11404,
      laps: laps11404,
      stints: stints11404,
      pit: pit11404,
      weather: weather11404,
    },
  ],
]);

export function loadReplayFixture(
  sessionKey: number = DEFAULT_REPLAY_SESSION_KEY,
): ReplayFixtureData {
  const fixture = BUNDLED_FIXTURES.get(sessionKey);
  if (!fixture) {
    throw new Error(`No bundled live replay fixture for session_key ${String(sessionKey)}`);
  }
  return fixture;
}

export interface ReplaySourceOptions {
  sessionKey?: number;
  fixture?: ReplayFixtureData;
  /** Starting simulated timestamp in ms (defaults to window 0 start). */
  startSimMs?: number;
  /** Wall-clock reference time when replay began (defaults to Date.now()). */
  wallStartMs?: number;
  /** Simulated speed multiplier relative to wall clock (defaults to 1). */
  speedMultiplier?: number;
  /**
   * When true, maps wall-clock `opts.nowMs` through `simTimeAt(opts.nowMs)`
   * instead of treating `opts.nowMs` as an already-simulated race timestamp.
   */
  useWallClock?: boolean;
}

function filterByTime<T>(
  rows: readonly T[],
  getIso: (row: T) => string | null | undefined,
  maxMs: number,
  sinceIso?: string,
): T[] {
  const parsedSince = sinceIso ? Date.parse(sinceIso) : Number.NEGATIVE_INFINITY;
  const sinceMs = Number.isFinite(parsedSince) ? parsedSince : Number.NEGATIVE_INFINITY;
  const out: T[] = [];
  for (const row of rows) {
    const iso = getIso(row);
    if (!iso) continue;
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) continue;
    if (ms <= maxMs && ms > sinceMs) {
      out.push(row);
    }
  }
  return out;
}

export interface ReplayLiveSource extends LiveSource {
  readonly kind: 'replay';
  readonly fixture: ReplayFixtureData;
  /** Compute the current simulated timestamp for a wall-clock instant. */
  simTimeAt(wallNowMs?: number): number;
}

export function createReplayLiveSource(options: ReplaySourceOptions = {}): ReplayLiveSource {
  const fixture = options.fixture ?? loadReplayFixture(options.sessionKey);
  const firstWindowStart = fixture.meta.windows.at(0)?.startIso ?? fixture.session.date_start;
  const startSimMs = options.startSimMs ?? Date.parse(firstWindowStart);
  const wallStartMs = options.wallStartMs ?? Date.now();
  const speed = options.speedMultiplier ?? 1;

  function simTimeAt(wallNowMs: number = Date.now()): number {
    const elapsedWall = Math.max(0, wallNowMs - wallStartMs);
    return startSimMs + Math.floor(elapsedWall * speed);
  }

  const resolveNow = (opts: FetchGroupOptions): number => {
    if (options.useWallClock) return simTimeAt(opts.nowMs);
    return opts.nowMs ?? simTimeAt();
  };

  const base = createLiveSourceFromHandlers('replay', {
    session() {
      return Promise.resolve({ data: fixture.session, upstreamCalls: 1 });
    },
    drivers() {
      return Promise.resolve({ data: fixture.drivers, upstreamCalls: 1 });
    },
    fast(opts) {
      const simNowMs = resolveNow(opts);
      const position = filterByTime(fixture.position, (r) => r.date, simNowMs, opts.since);
      if (opts.includeIntervals === false) {
        return Promise.resolve({ data: { position, intervals: [] }, upstreamCalls: 1 });
      }
      const intervals = filterByTime(fixture.intervals, (r) => r.date, simNowMs, opts.since);
      return Promise.resolve({ data: { position, intervals }, upstreamCalls: 2 });
    },
    control(opts) {
      const simNowMs = resolveNow(opts);
      const rows = filterByTime(fixture.raceControl, (r) => r.date, simNowMs, opts.since);
      return Promise.resolve({ data: rows, upstreamCalls: 1 });
    },
    laps(opts) {
      const simNowMs = resolveNow(opts);
      const rows = filterByTime(fixture.laps, (r) => r.date_start, simNowMs, opts.since);
      return Promise.resolve({ data: rows, upstreamCalls: 1 });
    },
    tyres(opts) {
      const simNowMs = resolveNow(opts);
      const visibleLaps = filterByTime(fixture.laps, (r) => r.date_start, simNowMs);
      let currentLap = 1;
      for (const l of visibleLaps) {
        if (l.lap_number > currentLap) currentLap = l.lap_number;
      }
      const stints = fixture.stints
        .filter((s) => s.lap_start <= currentLap)
        .map((s) => ({
          ...s,
          lap_end: s.lap_end !== null && s.lap_end > currentLap ? null : s.lap_end,
        }));
      const pit = filterByTime(fixture.pit, (r) => r.date, simNowMs);
      return Promise.resolve({ data: { stints, pit }, upstreamCalls: 2 });
    },
    weather(opts) {
      const simNowMs = resolveNow(opts);
      const rows = filterByTime(fixture.weather, (r) => r.date, simNowMs);
      return Promise.resolve({ data: rows, upstreamCalls: 1 });
    },
  });

  return {
    kind: 'replay',
    fixture,
    simTimeAt,
    fetchGroup: base.fetchGroup.bind(base),
  };
}
