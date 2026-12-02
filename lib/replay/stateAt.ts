import {
  createEmptyLiveState,
  mergeDrivers,
  mergeFast,
  mergeLaps,
  mergeRaceControl,
  mergeSession,
  mergeTyres,
  projectLiveResponse,
} from '@/lib/live/merge';
import type {
  LiveTimingDriverRowV2,
  LiveTimingV2Response,
  TyreCompound,
} from '@/lib/live/types';
import type { RaceMode } from './mode';
import { REPLAY_TICK_S, type ReplayPack } from './pack';

/**
 * Pure deterministic Replay State projector (Faz 32 / Contract S11.3).
 *
 * Reuses `lib/live/merge.ts` verbatim — never duplicates timing merge logic.
 * Zero `Date.now()`, zero randomness, deterministic tie-breaking by `driverNumber`.
 * Two calls with the same `(pack, t)` are guaranteed byte-for-byte identical.
 */

export type GapTrend = 'closing' | 'opening' | 'steady';

export interface ReplayRowSectors {
  s1?: string;
  s2?: string;
  s3?: string;
  best?: Array<'s1' | 's2' | 's3'>;
  overallBest?: Array<'s1' | 's2' | 's3'>;
}

export interface ReplayRowPitInfo {
  count: number;
  lastS?: number;
}

export interface ReplayRowStint {
  compound: TyreCompound;
  fromLap: number;
  toLap?: number;
}

export interface LiveTimingDriverRowV3 extends LiveTimingDriverRowV2 {
  sectors?: ReplayRowSectors;
  drs?: boolean;
  pit?: ReplayRowPitInfo;
  stints?: ReplayRowStint[];
  gapTrend?: GapTrend;
}

export interface LiveStateV3 extends Omit<LiveTimingV2Response, 'v' | 'rows'> {
  v: 3;
  mode: RaceMode;
  replay?: {
    packId: string;
    t: number;
    durationS: number;
    race: {
      season: number;
      round: number;
      name: string;
    };
  };
  rows: LiveTimingDriverRowV3[];
}

const GAP_TREND_LOOKBACK_TICKS = 3;
const GAP_TREND_THRESHOLD_S = 0.2;

function toSyntheticIso(baseMs: number, tMs: number): string {
  return new Date(baseMs + tMs).toISOString();
}

function normalizeCompound(raw: string | null | undefined): TyreCompound | null {
  if (!raw) return null;
  const u = raw.trim().toUpperCase();
  if (u === 'SOFT' || u === 'MEDIUM' || u === 'HARD' || u === 'INTERMEDIATE' || u === 'WET') {
    return u;
  }
  return null;
}

function parseGapSeconds(raw: number | string | null | undefined): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string') {
    const cleaned = raw.trim().replace(/^\+/, '');
    if (cleaned.length > 0 && cleaned.length <= 16) {
      const n = Number(cleaned);
      if (Number.isFinite(n)) return n;
    }
  }
  return null;
}

function formatSectorTime(sec: number | null | undefined): string | undefined {
  if (typeof sec !== 'number' || !Number.isFinite(sec) || sec <= 0) return undefined;
  return sec.toFixed(3);
}

/**
 * Computes the complete deterministic `LiveStateV3` frame for `(pack, t)` where
 * `t` is pack time in seconds (`0 <= t <= manifest.durationS`, multiple of `tickS`).
 */
export function replayStateAt(pack: ReplayPack, t: number): LiveStateV3 {
  const { manifest, timing } = pack;
  const clampedT = Math.min(manifest.durationS, Math.max(0, Math.floor(t / manifest.tickS) * manifest.tickS));
  const tMs = clampedT * 1000;
  const sessionStartMs = Date.parse(timing.session.date_start);
  const baseMs = Number.isFinite(sessionStartMs) ? sessionStartMs - 120_000 : 0;
  const simNowMs = baseMs + tMs;

  // Build synthetic ISO rows up to `tMs` so `lib/live/merge.ts` handles every rule identically.
  const posRows = timing.position
    .filter((r) => r.tMs <= tMs)
    .map((r) => ({
      driver_number: r.driver_number,
      position: r.position,
      date: toSyntheticIso(baseMs, r.tMs),
    }));

  const ivRows = timing.intervals
    .filter((r) => r.tMs <= tMs)
    .map((r) => ({
      driver_number: r.driver_number,
      gap_to_leader: r.gap_to_leader,
      interval: r.interval,
      date: toSyntheticIso(baseMs, r.tMs),
    }));

  const rcRows = timing.race_control
    .filter((r) => r.tMs <= tMs)
    .map((r) => ({
      date: toSyntheticIso(baseMs, r.tMs),
      lap_number: r.lap_number,
      category: r.category,
      flag: r.flag,
      message: r.message,
      scope: r.scope,
    }));

  const lapRows = timing.laps
    .filter((r) => r.tMs <= tMs)
    .map((r) => ({
      driver_number: r.driver_number,
      lap_number: r.lap_number,
      lap_duration: r.lap_duration,
      date_start: toSyntheticIso(baseMs, r.tMs),
      is_pit_out_lap: r.is_pit_out_lap ?? null,
    }));

  const pitRows = timing.pit
    .filter((r) => r.tMs <= tMs)
    .map((r) => ({
      driver_number: r.driver_number,
      lap_number: r.lap_number,
      date: toSyntheticIso(baseMs, r.tMs),
      pit_duration: r.pit_duration,
    }));

  // Compute max lap seen so far to filter stints cleanly.
  let maxLapSeen = 1;
  for (const l of lapRows) {
    if (l.lap_number > maxLapSeen) maxLapSeen = l.lap_number;
  }
  const activeStints = timing.stints
    .filter((s) => s.lap_start <= maxLapSeen)
    .map((s) => ({
      driver_number: s.driver_number,
      stint_number: s.stint_number,
      lap_start: s.lap_start,
      lap_end: s.lap_end ?? null,
      compound: s.compound ?? null,
      tyre_age_at_start: s.tyre_age_at_start ?? null,
    }));

  const normalizedDrivers = timing.drivers.map((d) => ({
    driver_number: d.driver_number,
    name_acronym: d.name_acronym,
    full_name: d.full_name,
    team_name: d.team_name,
    team_colour: d.team_colour ?? null,
  }));

  let state = createEmptyLiveState(simNowMs);
  state = mergeSession(state, timing.session, simNowMs);
  state = mergeDrivers(state, normalizedDrivers, simNowMs);
  state = mergeFast(state, { position: posRows, intervals: ivRows }, simNowMs);
  state = mergeRaceControl(state, rcRows, simNowMs);
  state = mergeLaps(state, lapRows, simNowMs);
  state = mergeTyres(state, { stints: activeStints, pit: pitRows }, simNowMs);
  state = { ...state, updatedAtMs: simNowMs };

  const v2 = projectLiveResponse(state, simNowMs, {
    live: false,
    redisDegraded: false,
    budgetExhausted: false,
  });

  // Compute additive v3 enrichments deterministically.
  const lookbackMs = tMs - GAP_TREND_LOOKBACK_TICKS * REPLAY_TICK_S * 1000;
  const currentGapByCar = new Map<number, number>();
  const prevGapByCar = new Map<number, number>();
  for (const iv of timing.intervals) {
    if (iv.tMs > tMs) break;
    const g = parseGapSeconds(iv.interval);
    if (g !== null) {
      currentGapByCar.set(iv.driver_number, g);
      if (iv.tMs <= lookbackMs) {
        prevGapByCar.set(iv.driver_number, g);
      }
    }
  }

  // Pit counts & last pit duration per driver up to tMs.
  const pitsByCar = new Map<number, { count: number; lastS?: number }>();
  for (const p of timing.pit) {
    if (p.tMs > tMs) break;
    const prev = pitsByCar.get(p.driver_number) ?? { count: 0 };
    prev.count += 1;
    if (typeof p.pit_duration === 'number' && Number.isFinite(p.pit_duration) && p.pit_duration > 0) {
      prev.lastS = Math.round(p.pit_duration * 10) / 10;
    }
    pitsByCar.set(p.driver_number, prev);
  }

  // Stint history per driver up to maxLapSeen.
  const stintsByCar = new Map<number, ReplayRowStint[]>();
  for (const s of activeStints) {
    const compound = normalizeCompound(s.compound);
    if (!compound) continue;
    const arr = stintsByCar.get(s.driver_number) ?? [];
    const entry: ReplayRowStint = {
      compound,
      fromLap: s.lap_start,
      ...(typeof s.lap_end === 'number' && s.lap_end <= maxLapSeen ? { toLap: s.lap_end } : {}),
    };
    arr.push(entry);
    stintsByCar.set(s.driver_number, arr);
  }

  // Sector times (only populated when the timing bundle carries sector durations).
  const overallBestS = { s1: Infinity, s2: Infinity, s3: Infinity };
  const personalBestS = new Map<number, { s1: number; s2: number; s3: number }>();
  const latestSectorsByCar = new Map<number, { s1?: number; s2?: number; s3?: number }>();

  for (const l of timing.laps) {
    if (l.tMs > tMs) break;
    const s1 = typeof l.duration_sector_1 === 'number' && l.duration_sector_1 > 0 ? l.duration_sector_1 : undefined;
    const s2 = typeof l.duration_sector_2 === 'number' && l.duration_sector_2 > 0 ? l.duration_sector_2 : undefined;
    const s3 = typeof l.duration_sector_3 === 'number' && l.duration_sector_3 > 0 ? l.duration_sector_3 : undefined;
    if (s1 === undefined && s2 === undefined && s3 === undefined) continue;

    const pb = personalBestS.get(l.driver_number) ?? { s1: Infinity, s2: Infinity, s3: Infinity };
    if (s1 !== undefined) {
      if (s1 < pb.s1) pb.s1 = s1;
      if (s1 < overallBestS.s1) overallBestS.s1 = s1;
    }
    if (s2 !== undefined) {
      if (s2 < pb.s2) pb.s2 = s2;
      if (s2 < overallBestS.s2) overallBestS.s2 = s2;
    }
    if (s3 !== undefined) {
      if (s3 < pb.s3) pb.s3 = s3;
      if (s3 < overallBestS.s3) overallBestS.s3 = s3;
    }
    personalBestS.set(l.driver_number, pb);
    latestSectorsByCar.set(l.driver_number, { s1, s2, s3 });
  }

  const rows: LiveTimingDriverRowV3[] = v2.rows
    .map((baseRow): LiveTimingDriverRowV3 => {
      const row: LiveTimingDriverRowV3 = { ...baseRow };
      const pitInfo = pitsByCar.get(baseRow.driverNumber);
      if (pitInfo) row.pit = pitInfo;

      const driverStints = stintsByCar.get(baseRow.driverNumber);
      if (driverStints && driverStints.length > 0) row.stints = driverStints;

      const currGap = currentGapByCar.get(baseRow.driverNumber);
      const prevGap = prevGapByCar.get(baseRow.driverNumber);
      if (baseRow.position > 1 && currGap !== undefined && prevGap !== undefined) {
        const delta = currGap - prevGap;
        row.gapTrend =
          delta <= -GAP_TREND_THRESHOLD_S
            ? 'closing'
            : delta >= GAP_TREND_THRESHOLD_S
              ? 'opening'
              : 'steady';
      }

      const sec = latestSectorsByCar.get(baseRow.driverNumber);
      const pb = personalBestS.get(baseRow.driverNumber);
      if (sec && pb) {
        const best: Array<'s1' | 's2' | 's3'> = [];
        const overallBest: Array<'s1' | 's2' | 's3'> = [];
        if (sec.s1 !== undefined) {
          if (sec.s1 <= overallBestS.s1 + 1e-4) overallBest.push('s1');
          else if (sec.s1 <= pb.s1 + 1e-4) best.push('s1');
        }
        if (sec.s2 !== undefined) {
          if (sec.s2 <= overallBestS.s2 + 1e-4) overallBest.push('s2');
          else if (sec.s2 <= pb.s2 + 1e-4) best.push('s2');
        }
        if (sec.s3 !== undefined) {
          if (sec.s3 <= overallBestS.s3 + 1e-4) overallBest.push('s3');
          else if (sec.s3 <= pb.s3 + 1e-4) best.push('s3');
        }
        row.sectors = {
          ...(formatSectorTime(sec.s1) ? { s1: formatSectorTime(sec.s1) } : {}),
          ...(formatSectorTime(sec.s2) ? { s2: formatSectorTime(sec.s2) } : {}),
          ...(formatSectorTime(sec.s3) ? { s3: formatSectorTime(sec.s3) } : {}),
          ...(best.length > 0 ? { best } : {}),
          ...(overallBest.length > 0 ? { overallBest } : {}),
        };
      }

      return row;
    })
    .sort((a, b) => a.position - b.position || a.driverNumber - b.driverNumber);

  // Override totalLaps from authoritative manifest.race.totalLaps.
  const sessionObj = {
    ...v2.session,
    totalLaps: manifest.race.totalLaps,
    status:
      clampedT >= manifest.durationS || v2.track.status === 'chequered'
        ? ('finished' as const)
        : v2.track.status === 'red'
          ? ('suspended' as const)
          : ('running' as const),
  };

  return {
    ...v2,
    v: 3,
    mode: 'replay',
    live: false,
    sessionName: manifest.race.name,
    circuitShortName: timing.session.circuit_short_name,
    updatedAt: toSyntheticIso(baseMs, tMs),
    session: sessionObj,
    rows,
    degraded: [],
    replay: {
      packId: manifest.packId,
      t: clampedT,
      durationS: manifest.durationS,
      race: {
        season: manifest.race.season,
        round: manifest.race.round,
        name: manifest.race.name,
      },
    },
  };
}
