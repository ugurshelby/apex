/**
 * Built-in verified Mexico City 2026 replay pack (session_key 11404).
 *
 * Assembled lazily and deterministically from the real OpenF1 Mexico 2026 race
 * fixture (`tests/fixtures/live/11404/*.json`) and measured Autódromo Hermanos
 * Rodríguez telemetry geometry (`data/circuits/telemetry/rodriguez.json`).
 *
 * Serves as the zero-latency local / preview / cold-storage pack so the Race
 * Centre, embedded circuit/round players, and home compact module always work
 * deterministically even before Supabase Storage holds every completed round.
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
import rodriguezTelemetry from '@/data/circuits/telemetry/rodriguez.json';

import { assembleReplayPack } from './build/assemble';
import type { ReplayIndexEntry, ReplayPack } from './pack';

let _cachedPack: ReplayPack | null = null;

function extractRodriguezTrack(): { points: Array<[number, number]>; sectors: [number, number] } {
  const samples = rodriguezTelemetry.samples as ReadonlyArray<readonly number[]>;
  const points: Array<[number, number]> = [];
  for (const s of samples) {
    const x = s.at(6);
    const y = s.at(7);
    if (typeof x === 'number' && typeof y === 'number' && Number.isFinite(x) && Number.isFinite(y)) {
      points.push([x, y]);
    }
  }
  const totalM = rodriguezTelemetry.metrics.lapLengthM || 4265;
  const b0 = rodriguezTelemetry.sectors.boundariesM[0] ?? totalM * 0.33;
  const b1 = rodriguezTelemetry.sectors.boundariesM[1] ?? totalM * 0.67;
  return {
    points,
    sectors: [Math.min(0.95, Math.max(0.05, b0 / totalM)), Math.min(0.98, Math.max(0.1, b1 / totalM))],
  };
}

/** Returns the memoized, deterministically assembled Mexico City 2026 replay pack. */
export function getBuiltinMexicoReplayPack(): ReplayPack {
  if (_cachedPack) return _cachedPack;

  const { points, sectors } = extractRodriguezTrack();
  _cachedPack = assembleReplayPack({
    season: 2026,
    round: 20,
    raceName: 'Mexico City Grand Prix',
    circuitId: 'rodriguez',
    totalLaps: 71,
    raceDate: '2026-11-01',
    fetchedAt: meta11404.recordedAt,
    session: session11404,
    drivers: drivers11404,
    position: position11404,
    intervals: intervals11404,
    laps: laps11404,
    stints: stints11404,
    pit: pit11404,
    raceControl: raceControl11404,
    trackPoints: points,
    sectors,
    drs: false,
  });
  return _cachedPack;
}

/** Index entry describing the built-in Mexico City 2026 replay pack. */
export function getBuiltinMexicoIndexEntry(): ReplayIndexEntry {
  const pack = getBuiltinMexicoReplayPack();
  return {
    round: pack.manifest.race.round,
    packId: pack.manifest.packId,
    name: pack.manifest.race.name,
    circuitId: pack.manifest.race.circuitId,
    date: pack.manifest.race.date,
    winnerCode: 'VER',
  };
}
