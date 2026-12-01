/**
 * Records a compact, two-window OpenF1 historical fixture for Phase 25 live replay
 * testing (`tests/fixtures/live/<session_key>/*.json`).
 *
 * Default session: 2026 Mexico City GP Race (session_key 11404), windows:
 *   1) Start -> Lap 12
 *   2) Lap 40 -> Lap 50 (captures Lap 44 Safety Car, Lap 45 Red Flag, and restart)
 *
 * Enforces a hard 1.5 MB total budget across the fixture directory; if exceeded,
 * thins `intervals` to 8-second buckets per driver.
 *
 * Usage:
 *   npx tsx scripts/record-live-fixture.ts
 *   npx tsx scripts/record-live-fixture.ts --session=11404 --windows=1-12,40-50
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { fetchOpenF1History, probeIncrementalFilter } from './lib/openf1-history';

const DEFAULT_SESSION_KEY = 11404;
const DEFAULT_WINDOWS: readonly [number, number][] = [
  [1, 12],
  [40, 50],
];
const MAX_TOTAL_BYTES = 1_500_000;

interface RawSession {
  session_key: number;
  meeting_key: number;
  session_name: string;
  session_type: string;
  date_start: string;
  date_end: string;
  year: number;
  circuit_key: number;
  circuit_short_name: string;
  country_name: string;
  location: string;
}

interface RawDriver {
  driver_number: number;
  name_acronym: string;
  full_name: string;
  team_name: string;
  team_colour: string | null;
}

interface RawPosition {
  driver_number: number;
  position: number;
  date: string;
}

interface RawInterval {
  driver_number: number;
  gap_to_leader: number | string | null;
  interval: number | string | null;
  date: string;
}

interface RawRaceControl {
  date: string;
  lap_number: number | null;
  category: string;
  flag: string | null;
  message: string;
  scope: string | null;
}

interface RawLap {
  driver_number: number;
  lap_number: number;
  lap_duration: number | null;
  date_start: string | null;
  is_pit_out_lap: boolean | null;
}

interface RawStint {
  driver_number: number;
  stint_number: number;
  lap_start: number;
  lap_end: number | null;
  compound: string | null;
  tyre_age_at_start: number | null;
}

interface RawPit {
  driver_number: number;
  lap_number: number;
  date: string;
  pit_duration: number | null;
}

interface RawWeather {
  date: string;
  air_temperature: number;
  track_temperature: number;
  rainfall: number;
}

interface TimeWindow {
  label: string;
  lapFrom: number;
  lapTo: number;
  startIso: string;
  endIso: string;
  startMs: number;
  endMs: number;
}

function parseCliArgs(argv: readonly string[]): {
  sessionKey: number;
  windows: readonly [number, number][];
} {
  let sessionKey = DEFAULT_SESSION_KEY;
  let windows: [number, number][] = DEFAULT_WINDOWS.map(([a, b]) => [a, b]);

  for (const arg of argv) {
    if (arg.startsWith('--session=')) {
      const n = Number(arg.slice('--session='.length));
      if (Number.isInteger(n) && n > 0) sessionKey = n;
    } else if (arg.startsWith('--windows=')) {
      const parsed: [number, number][] = [];
      for (const pair of arg.slice('--windows='.length).split(',')) {
        const [aStr, bStr] = pair.split('-');
        const a = Number(aStr);
        const b = Number(bStr);
        if (Number.isInteger(a) && Number.isInteger(b) && a >= 1 && b >= a) {
          parsed.push([a, b]);
        }
      }
      if (parsed.length > 0) windows = parsed;
    }
  }
  return { sessionKey, windows };
}

function inAnyWindow(iso: string | null | undefined, windows: readonly TimeWindow[]): boolean {
  if (!iso) return false;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return false;
  return windows.some((w) => ms >= w.startMs && ms <= w.endMs);
}

function thinByDriver<T extends { driver_number: number; date: string }>(
  rows: readonly T[],
  bucketMs: number,
): T[] {
  const lastBucket = new Map<number, number>();
  const out: T[] = [];
  const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date));
  for (const row of sorted) {
    const ms = Date.parse(row.date);
    if (!Number.isFinite(ms)) continue;
    const prev = lastBucket.get(row.driver_number);
    if (prev === undefined || ms - prev >= bucketMs) {
      lastBucket.set(row.driver_number, ms);
      out.push(row);
    }
  }
  return out;
}

interface FixtureBundle {
  meta: unknown;
  session: unknown;
  drivers: unknown;
  position: unknown;
  intervals: unknown;
  raceControl: unknown;
  laps: unknown;
  stints: unknown;
  pit: unknown;
  weather: unknown;
}

async function writeDefaultFixtureFiles(bundle: FixtureBundle): Promise<number> {
  await mkdir('tests/fixtures/live/11404', { recursive: true });
  const encoded = {
    meta: JSON.stringify(bundle.meta),
    session: JSON.stringify(bundle.session),
    drivers: JSON.stringify(bundle.drivers),
    position: JSON.stringify(bundle.position),
    intervals: JSON.stringify(bundle.intervals),
    raceControl: JSON.stringify(bundle.raceControl),
    laps: JSON.stringify(bundle.laps),
    stints: JSON.stringify(bundle.stints),
    pit: JSON.stringify(bundle.pit),
    weather: JSON.stringify(bundle.weather),
  };
  await Promise.all([
    writeFile('tests/fixtures/live/11404/meta.json', encoded.meta, 'utf8'),
    writeFile('tests/fixtures/live/11404/session.json', encoded.session, 'utf8'),
    writeFile('tests/fixtures/live/11404/drivers.json', encoded.drivers, 'utf8'),
    writeFile('tests/fixtures/live/11404/position.json', encoded.position, 'utf8'),
    writeFile('tests/fixtures/live/11404/intervals.json', encoded.intervals, 'utf8'),
    writeFile('tests/fixtures/live/11404/race_control.json', encoded.raceControl, 'utf8'),
    writeFile('tests/fixtures/live/11404/laps.json', encoded.laps, 'utf8'),
    writeFile('tests/fixtures/live/11404/stints.json', encoded.stints, 'utf8'),
    writeFile('tests/fixtures/live/11404/pit.json', encoded.pit, 'utf8'),
    writeFile('tests/fixtures/live/11404/weather.json', encoded.weather, 'utf8'),
  ]);
  return Object.values(encoded).reduce((sum, s) => sum + Buffer.byteLength(s, 'utf8'), 0);
}

async function main() {
  const { sessionKey, windows: lapWindows } = parseCliArgs(process.argv.slice(2));
  console.log(`[record-live-fixture] Fetching session ${String(sessionKey)}...`);

  const sessions = await fetchOpenF1History<RawSession>('sessions', {
    session_key: sessionKey,
  });
  const session = sessions.at(0);
  if (!session) {
    throw new Error(`Session ${String(sessionKey)} not found on OpenF1.`);
  }

  const [driversRaw, lapsRaw, raceControlRaw, stintsRaw, pitRaw, weatherRaw] =
    await Promise.all([
      fetchOpenF1History<RawDriver>('drivers', { session_key: sessionKey }),
      fetchOpenF1History<RawLap>('laps', { session_key: sessionKey }),
      fetchOpenF1History<RawRaceControl>('race_control', { session_key: sessionKey }),
      fetchOpenF1History<RawStint>('stints', { session_key: sessionKey }),
      fetchOpenF1History<RawPit>('pit', { session_key: sessionKey }),
      fetchOpenF1History<RawWeather>('weather', { session_key: sessionKey }),
    ]);

  // Determine exact ISO time bounds for each requested lap window.
  const lapStartBounds = new Map<number, { min: number; max: number }>();
  for (const lap of lapsRaw) {
    if (!lap.date_start) continue;
    const ms = Date.parse(lap.date_start);
    if (!Number.isFinite(ms)) continue;
    const cur = lapStartBounds.get(lap.lap_number);
    if (!cur) {
      lapStartBounds.set(lap.lap_number, { min: ms, max: ms });
    } else {
      if (ms < cur.min) cur.min = ms;
      if (ms > cur.max) cur.max = ms;
    }
  }

  const timeWindows: TimeWindow[] = lapWindows.map(([lapFrom, lapTo]) => {
    const startBound = lapStartBounds.get(lapFrom);
    const endBound = lapStartBounds.get(lapTo + 1) ?? lapStartBounds.get(lapTo);
    const fallbackStart = Date.parse(session.date_start);
    const startMs =
      lapFrom === 1
        ? Math.min(fallbackStart, startBound?.min ?? fallbackStart)
        : (startBound?.min ?? fallbackStart);
    const endMs = (endBound?.max ?? Date.parse(session.date_end)) + 90_000;
    return {
      label: `L${String(lapFrom)}-L${String(lapTo)}`,
      lapFrom,
      lapTo,
      startIso: new Date(startMs).toISOString(),
      endIso: new Date(endMs).toISOString(),
      startMs,
      endMs,
    };
  });

  // Probe OpenF1 incremental `date>` and `date_start>` operators once.
  const midpointIso = new Date(
    Date.parse(session.date_start) +
      Math.floor((Date.parse(session.date_end) - Date.parse(session.date_start)) / 2),
  ).toISOString();
  const [rcProbe, lapsProbe] = await Promise.all([
    probeIncrementalFilter('race_control', sessionKey, 'date', midpointIso),
    probeIncrementalFilter('laps', sessionKey, 'date_start', midpointIso),
  ]);
  console.log('[record-live-fixture] incremental operator probes:', {
    race_control_date_gt: rcProbe,
    laps_date_start_gt: lapsProbe,
  });

  // Fetch position and intervals scoped to the time windows to keep downloads fast.
  const positionAll: RawPosition[] = [];
  const intervalsAll: RawInterval[] = [];
  for (const w of timeWindows) {
    const pos = await fetchOpenF1History<RawPosition>(
      'position',
      { session_key: sessionKey },
      { rawQueries: [`date>=${w.startIso}`, `date<=${w.endIso}`] },
    );
    const intv = await fetchOpenF1History<RawInterval>(
      'intervals',
      { session_key: sessionKey },
      { rawQueries: [`date>=${w.startIso}`, `date<=${w.endIso}`] },
    );
    positionAll.push(...pos);
    intervalsAll.push(...intv);
  }

  // Project to used fields only.
  const sessionSlim: RawSession = {
    session_key: session.session_key,
    meeting_key: session.meeting_key,
    session_name: session.session_name,
    session_type: session.session_type,
    date_start: session.date_start,
    date_end: session.date_end,
    year: session.year,
    circuit_key: session.circuit_key,
    circuit_short_name: session.circuit_short_name,
    country_name: session.country_name,
    location: session.location,
  };

  const driversSlim: RawDriver[] = driversRaw.map((d) => ({
    driver_number: d.driver_number,
    name_acronym: d.name_acronym,
    full_name: d.full_name,
    team_name: d.team_name,
    team_colour: d.team_colour ?? null,
  }));

  const positionSlim: RawPosition[] = positionAll
    .filter((p) => inAnyWindow(p.date, timeWindows))
    .map((p) => ({
      driver_number: p.driver_number,
      position: p.position,
      date: p.date,
    }))
    .sort((a, b) => a.date.localeCompare(b.date));

  let intervalsSlim: RawInterval[] = intervalsAll
    .filter((i) => inAnyWindow(i.date, timeWindows))
    .map((i) => ({
      driver_number: i.driver_number,
      gap_to_leader: i.gap_to_leader ?? null,
      interval: i.interval ?? null,
      date: i.date,
    }))
    .sort((a, b) => a.date.localeCompare(b.date));

  // Keep full race_control, stints, pit, and laps up to the end of the last window
  // so track status, stint counts, and lap numbers are accurate across window 2.
  const lastEndMs = Math.max(...timeWindows.map((w) => w.endMs));

  const raceControlSlim: RawRaceControl[] = raceControlRaw
    .filter((m) => Date.parse(m.date) <= lastEndMs)
    .map((m) => ({
      date: m.date,
      lap_number: m.lap_number ?? null,
      category: m.category,
      flag: m.flag ?? null,
      message: m.message,
      scope: m.scope ?? null,
    }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const lapsSlim: RawLap[] = lapsRaw
    .filter((l) => !l.date_start || Date.parse(l.date_start) <= lastEndMs)
    .map((l) => ({
      driver_number: l.driver_number,
      lap_number: l.lap_number,
      lap_duration: l.lap_duration ?? null,
      date_start: l.date_start ?? null,
      is_pit_out_lap: l.is_pit_out_lap ?? null,
    }))
    .sort((a, b) => (a.date_start ?? '').localeCompare(b.date_start ?? ''));

  const stintsSlim: RawStint[] = stintsRaw.map((s) => ({
    driver_number: s.driver_number,
    stint_number: s.stint_number,
    lap_start: s.lap_start,
    lap_end: s.lap_end ?? null,
    compound: s.compound ?? null,
    tyre_age_at_start: s.tyre_age_at_start ?? null,
  }));

  const pitSlim: RawPit[] = pitRaw
    .filter((p) => Date.parse(p.date) <= lastEndMs)
    .map((p) => ({
      driver_number: p.driver_number,
      lap_number: p.lap_number,
      date: p.date,
      pit_duration: p.pit_duration ?? null,
    }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const weatherSlim: RawWeather[] = weatherRaw
    .filter((w) => Date.parse(w.date) <= lastEndMs)
    .map((w) => ({
      date: w.date,
      air_temperature: w.air_temperature,
      track_temperature: w.track_temperature,
      rainfall: w.rainfall,
    }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const meta = {
    sessionKey,
    recordedAt: new Date().toISOString(),
    source: 'OpenF1 historical REST API (CC BY-NC-SA 4.0)',
    windows: timeWindows.map(({ label, lapFrom, lapTo, startIso, endIso }) => ({
      label,
      lapFrom,
      lapTo,
      startIso,
      endIso,
    })),
    incrementalProbes: {
      race_control: rcProbe,
      laps: lapsProbe,
    },
    intervalsThinnedToMs: null as number | null,
  };

  if (sessionKey !== DEFAULT_SESSION_KEY) {
    throw new Error(
      `Only default Mexico 2026 fixture (${String(DEFAULT_SESSION_KEY)}) is configured for disk output.`,
    );
  }

  const buildBundle = (): FixtureBundle => ({
    meta,
    session: sessionSlim,
    drivers: driversSlim,
    position: positionSlim,
    intervals: intervalsSlim,
    raceControl: raceControlSlim,
    laps: lapsSlim,
    stints: stintsSlim,
    pit: pitSlim,
    weather: weatherSlim,
  });

  let totalBytes = await writeDefaultFixtureFiles(buildBundle());
  if (totalBytes > MAX_TOTAL_BYTES) {
    intervalsSlim = thinByDriver(intervalsSlim, 8_000);
    meta.intervalsThinnedToMs = 8_000;
    totalBytes = await writeDefaultFixtureFiles(buildBundle());
  }

  console.log(
    `[record-live-fixture] Wrote tests/fixtures/live/11404 (${String(Math.round(totalBytes / 1024))} KiB / ${String(totalBytes)} bytes)`,
  );
  if (totalBytes > MAX_TOTAL_BYTES) {
    throw new Error(`Fixture still exceeds ${String(MAX_TOTAL_BYTES)} bytes (${String(totalBytes)})`);
  }
}

main().catch((err: unknown) => {
  console.error('[record-live-fixture] FAILED:', err);
  process.exit(1);
});
