import type {
  RawLiveDriver,
  RawLiveInterval,
  RawLiveLap,
  RawLivePit,
  RawLivePosition,
  RawLiveRaceControl,
  RawLiveSession,
  RawLiveStint,
} from '@/lib/live/source';
import {
  encodeMotionChunk,
  encodeMotionValue,
  MOTION_MISSING,
} from '@/lib/replay/motionCodec';
import {
  computePackId,
  MAX_MANIFEST_BYTES,
  MAX_MOTION_BYTES,
  MAX_TIMING_BYTES,
  REPLAY_MOTION_CHUNK_S,
  REPLAY_TICK_S,
  TRIMMED_TRACK_POINTS,
  type ReplayDriverMeta,
  type ReplayManifest,
  type ReplayPack,
  type ReplayTimingBundle,
} from '@/lib/replay/pack';
import {
  buildTrackLut,
  downsamplePoints,
  normalizeTrackPoints,
  projectPointToProgress,
  type TrackPoint,
} from '@/lib/replay/track';
import {
  deriveChapters,
  detectRedFlagCuts,
  mapRawTimeToPackMs,
  PRE_LIGHTS_OUT_S,
  START_OFFSET_BEFORE_LIGHTS_S,
} from './cuts';

/**
 * Pure deterministic Replay Pack assembler (Faz 32 / Contract S11.2).
 *
 * Converts raw OpenF1 race arrays and track coordinates into a validated
 * `ReplayPack` with deterministic `packId`, cut-compressed timeline, binary
 * `APXM` motion chunks, and automatic §4.6 budget enforcement.
 */

export interface RawLocationPoint {
  driver_number: number;
  date: string;
  x: number;
  y: number;
}

export interface AssembleReplayPackInput {
  season: number;
  round: number;
  raceName: string;
  circuitId: string;
  totalLaps: number;
  raceDate: string;
  fetchedAt: string;
  session: RawLiveSession;
  drivers: readonly RawLiveDriver[];
  position: readonly RawLivePosition[];
  intervals: readonly RawLiveInterval[];
  laps: ReadonlyArray<
    RawLiveLap & {
      duration_sector_1?: number | null;
      duration_sector_2?: number | null;
      duration_sector_3?: number | null;
    }
  >;
  stints: readonly RawLiveStint[];
  pit: readonly RawLivePit[];
  raceControl: readonly RawLiveRaceControl[];
  /** Optional normalized or raw track centerline points. */
  trackPoints: readonly TrackPoint[];
  /** Normalized `[s1End, s2End]` sector split fractions in `0..1`. */
  sectors?: readonly [number, number];
  /** Optional raw OpenF1 location rows (grouped or flat). When absent, motion is synthesized from lap/gap timing. */
  locations?: readonly RawLocationPoint[];
  /** Whether the recorded session carries meaningful DRS telemetry (false for 2026). */
  drs?: boolean;
}

const HEX6_RE = /^[0-9a-fA-F]{6}$/;

function sanitizeColour(raw: string | null | undefined): string {
  const clean = (raw ?? '').trim().replace(/^#/, '');
  return HEX6_RE.test(clean) ? `#${clean}` : '#7a808a';
}

function thinIntervalsByBucket(
  rows: ReplayTimingBundle['intervals'],
  bucketMs: number,
): ReplayTimingBundle['intervals'] {
  const lastByDriver = new Map<number, number>();
  const out: ReplayTimingBundle['intervals'] = [];
  for (const row of rows) {
    const prev = lastByDriver.get(row.driver_number);
    if (prev === undefined || row.tMs - prev >= bucketMs) {
      lastByDriver.set(row.driver_number, row.tMs);
      out.push(row);
    }
  }
  return out;
}

function parseNumericGap(gap: number | string | null | undefined): number {
  if (typeof gap === 'number' && Number.isFinite(gap)) return Math.max(0, gap);
  if (typeof gap === 'string') {
    const clean = gap.trim().replace(/^\+/, '');
    if (clean.length > 0 && clean.length <= 16) {
      const n = Number(clean);
      if (Number.isFinite(n) && n >= 0) return n;
    }
    const lapMatch = /^(\d{1,3})\s*LAP/i.exec(clean);
    if (lapMatch) return Number(lapMatch[1]) * 85;
  }
  return 0;
}

/**
 * Encodes motion chunks either from real OpenF1 `location` samples projected onto
 * the track centerline, or (when raw location rows are omitted) from real lap/gap
 * timing so offline fixtures remain 100% deterministic.
 */
function buildMotionChunks(opts: {
  hz: 1 | 2;
  durationS: number;
  cars: readonly number[];
  trackPoints: readonly TrackPoint[];
  timing: ReplayTimingBundle;
  locations?: readonly RawLocationPoint[];
  t0RawMs: number;
  cutIntervals: ReturnType<typeof detectRedFlagCuts>['intervals'];
  drs: boolean;
}): Uint8Array[] {
  const { hz, durationS, cars, trackPoints, timing, locations, t0RawMs, cutIntervals, drs } = opts;
  const dtMs = Math.round(1000 / hz);
  const chunkCount = Math.max(1, Math.ceil(durationS / REPLAY_MOTION_CHUNK_S));
  const carCount = cars.length;
  const lut = buildTrackLut(trackPoints);

  // Build pit-time windows per driver to mark bit 15 (`offLine`).
  const pitTimesByCar = new Map<number, number[]>();
  for (const p of timing.pit) {
    const arr = pitTimesByCar.get(p.driver_number) ?? [];
    arr.push(p.tMs);
    pitTimesByCar.set(p.driver_number, arr);
  }

  const isOffLineAt = (driverNum: number, tMs: number): boolean => {
    const pits = pitTimesByCar.get(driverNum);
    if (!pits) return false;
    for (const pt of pits) {
      if (tMs >= pt - 8_000 && tMs <= pt + 22_000) return true;
    }
    return false;
  };

  // Path A: real OpenF1 location rows projected onto centerline.
  if (locations && locations.length > 0) {
    const rawPts = locations.map((l) => [l.x, l.y] as const);
    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (const [x, y] of rawPts) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const spanX = Math.max(1e-6, maxX - minX);
    const spanY = Math.max(1e-6, maxY - minY);
    const inner = 1000 - 112;
    const scale = inner / Math.max(spanX, spanY);
    const offsetX = (1000 - spanX * scale) / 2;
    const offsetY = (1000 - spanY * scale) / 2;

    const samplesByCar = new Map<number, Array<{ tMs: number; progress: number }>>();
    for (const loc of locations) {
      const rawMs = Date.parse(loc.date);
      if (!Number.isFinite(rawMs)) continue;
      const tMs = mapRawTimeToPackMs(rawMs, t0RawMs, cutIntervals);
      const nx = (loc.x - minX) * scale + offsetX;
      const ny = (loc.y - minY) * scale + offsetY;
      const { progress } = projectPointToProgress(lut, nx, ny);
      const arr = samplesByCar.get(loc.driver_number) ?? [];
      arr.push({ tMs, progress });
      samplesByCar.set(loc.driver_number, arr);
    }
    for (const arr of samplesByCar.values()) {
      arr.sort((a, b) => a.tMs - b.tMs);
    }

    const cursors = new Int32Array(carCount);
    const chunks: Uint8Array[] = [];
    for (let c = 0; c < chunkCount; c++) {
      const chunkStartS = c * REPLAY_MOTION_CHUNK_S;
      const chunkSpanS = Math.min(REPLAY_MOTION_CHUNK_S, durationS - chunkStartS);
      const sampleCount = Math.max(1, chunkSpanS * hz);
      const values = new Uint16Array(sampleCount * carCount);
      values.fill(MOTION_MISSING);

      for (let s = 0; s < sampleCount; s++) {
        const tMs = chunkStartS * 1000 + s * dtMs;
        for (let ci = 0; ci < carCount; ci++) {
          const carNum = cars.at(ci);
          if (carNum === undefined) continue;
          const arr = samplesByCar.get(carNum);
          if (!arr || arr.length === 0) continue;
          let idx = cursors.at(ci) ?? 0;
          while (idx + 1 < arr.length && (arr.at(idx + 1)?.tMs ?? Infinity) <= tMs) {
            idx += 1;
          }
          cursors.set([idx], ci);
          const sample = arr.at(idx);
          if (!sample || Math.abs(tMs - sample.tMs) > 6_000) continue;
          values.set(
            [encodeMotionValue({ progress: sample.progress, drs: false, offLine: isOffLineAt(carNum, tMs) }, drs)],
            s * carCount + ci,
          );
        }
      }
      chunks.push(encodeMotionChunk({ carCount, sampleCount, t0Ms: chunkStartS * 1000, dtMs, values }));
    }
    return chunks;
  }

  // Path B: deterministic progression from real lap timestamps, lap durations, and gaps.
  const lapsByCar = new Map<number, ReplayTimingBundle['laps']>();
  for (const lap of timing.laps) {
    const arr = lapsByCar.get(lap.driver_number) ?? [];
    arr.push(lap);
    lapsByCar.set(lap.driver_number, arr);
  }
  for (const arr of lapsByCar.values()) {
    arr.sort((a, b) => a.tMs - b.tMs);
  }

  const intervalsByCar = new Map<number, ReplayTimingBundle['intervals']>();
  for (const iv of timing.intervals) {
    const arr = intervalsByCar.get(iv.driver_number) ?? [];
    arr.push(iv);
    intervalsByCar.set(iv.driver_number, arr);
  }

  const posByCar = new Map<number, ReplayTimingBundle['position']>();
  for (const p of timing.position) {
    const arr = posByCar.get(p.driver_number) ?? [];
    arr.push(p);
    posByCar.set(p.driver_number, arr);
  }

  // Typical lap duration (median of positive lap durations, fallback 80s).
  const validDurs = timing.laps
    .map((l) => l.lap_duration)
    .filter((d): d is number => typeof d === 'number' && Number.isFinite(d) && d > 40 && d < 200)
    .sort((a, b) => a - b);
  const medianLapMs = (validDurs.at(Math.floor(validDurs.length / 2)) ?? 80) * 1000;

  // Red-flag windows in pack time (cars stop in pit lane during red flag).
  const redWindows: Array<{ startMs: number; endMs: number }> = [];
  let activeRedMs: number | null = null;
  for (const rc of timing.race_control) {
    const flag = (rc.flag ?? '').toUpperCase();
    const msg = rc.message.toUpperCase();
    if (flag === 'RED' && activeRedMs === null) {
      activeRedMs = rc.tMs;
    } else if (activeRedMs !== null && (flag === 'GREEN' || msg.includes('RESUMED') || msg.includes('RESTART'))) {
      redWindows.push({ startMs: activeRedMs, endMs: rc.tMs });
      activeRedMs = null;
    }
  }
  const isRedAt = (tMs: number) => redWindows.some((w) => tMs >= w.startMs && tMs < w.endMs);

  const chunks: Uint8Array[] = [];
  const lapCursors = new Int32Array(carCount);
  const ivCursors = new Int32Array(carCount);
  const posCursors = new Int32Array(carCount);

  for (let c = 0; c < chunkCount; c++) {
    const chunkStartS = c * REPLAY_MOTION_CHUNK_S;
    const chunkSpanS = Math.min(REPLAY_MOTION_CHUNK_S, durationS - chunkStartS);
    const sampleCount = Math.max(1, chunkSpanS * hz);
    const values = new Uint16Array(sampleCount * carCount);
    values.fill(MOTION_MISSING);

    for (let s = 0; s < sampleCount; s++) {
      const tMs = chunkStartS * 1000 + s * dtMs;
      const red = isRedAt(tMs);

      for (let ci = 0; ci < carCount; ci++) {
        const carNum = cars.at(ci);
        if (carNum === undefined) continue;

        const carLaps = lapsByCar.get(carNum);
        let progress = 0;
        let hasEstimate = false;

        if (carLaps && carLaps.length > 0) {
          let li = lapCursors.at(ci) ?? 0;
          while (li + 1 < carLaps.length && (carLaps.at(li + 1)?.tMs ?? Infinity) <= tMs) {
            li += 1;
          }
          lapCursors.set([li], ci);
          const lap = carLaps.at(li);
          if (lap && tMs >= lap.tMs) {
            const durMs =
              lap.lap_duration && lap.lap_duration > 40 ? lap.lap_duration * 1000 : medianLapMs;
            progress = ((tMs - lap.tMs) / durMs) % 1;
            hasEstimate = true;
          }
        }

        if (!hasEstimate) {
          // Grid/formation or gap-relative fallback anchored to elapsed pack time.
          const carPos = posByCar.get(carNum);
          let pos = ci + 1;
          if (carPos && carPos.length > 0) {
            let pi = posCursors.at(ci) ?? 0;
            while (pi + 1 < carPos.length && (carPos.at(pi + 1)?.tMs ?? Infinity) <= tMs) {
              pi += 1;
            }
            posCursors.set([pi], ci);
            pos = carPos.at(pi)?.position ?? pos;
          }
          const carIvs = intervalsByCar.get(carNum);
          let gapS = (pos - 1) * 0.45;
          if (carIvs && carIvs.length > 0) {
            let ii = ivCursors.at(ci) ?? 0;
            while (ii + 1 < carIvs.length && (carIvs.at(ii + 1)?.tMs ?? Infinity) <= tMs) {
              ii += 1;
            }
            ivCursors.set([ii], ci);
            const iv = carIvs.at(ii);
            if (iv && iv.tMs <= tMs) {
              gapS = parseNumericGap(iv.gap_to_leader);
            }
          }
          const raceElapsedMs = Math.max(0, tMs - PRE_LIGHTS_OUT_S * 1000);
          progress = raceElapsedMs <= 0
            ? (1 - ((pos - 1) * 0.004)) % 1
            : (((raceElapsedMs - gapS * 1000) / medianLapMs) % 1 + 1) % 1;
        }

        if (red) {
          progress = (0.985 - ci * 0.002 + 1) % 1;
        }

        values.set(
          [encodeMotionValue({ progress, drs: false, offLine: red || isOffLineAt(carNum, tMs) }, drs)],
          s * carCount + ci,
        );
      }
    }

    chunks.push(encodeMotionChunk({ carCount, sampleCount, t0Ms: chunkStartS * 1000, dtMs, values }));
  }

  return chunks;
}

export function assembleReplayPack(input: AssembleReplayPackInput): ReplayPack {
  const sessionStartMs = Date.parse(input.session.date_start);
  const sessionEndMs = Date.parse(input.session.date_end);
  if (!Number.isFinite(sessionStartMs) || !Number.isFinite(sessionEndMs)) {
    throw new Error('Invalid session date_start or date_end');
  }

  const t0RawMs = sessionStartMs - PRE_LIGHTS_OUT_S * 1000;
  const { cuts, intervals: cutIntervals } = detectRedFlagCuts(input.raceControl, t0RawMs);
  const rawEndMs = sessionEndMs + 120 * 1000;
  const rawDurationS = Math.max(
    PRE_LIGHTS_OUT_S + 60,
    Math.ceil(mapRawTimeToPackMs(rawEndMs, t0RawMs, cutIntervals) / 1000),
  );
  // Align durationS to a multiple of tickS (4s).
  const durationS = Math.ceil(rawDurationS / REPLAY_TICK_S) * REPLAY_TICK_S;

  // Convert timing groups to cut-adjusted pack ms and sort deterministically.
  const position = input.position
    .map((r) => ({
      driver_number: r.driver_number,
      position: r.position,
      tMs: mapRawTimeToPackMs(Date.parse(r.date), t0RawMs, cutIntervals),
    }))
    .filter((r) => Number.isFinite(r.tMs))
    .sort((a, b) => a.tMs - b.tMs || a.driver_number - b.driver_number);

  // Ensure the opening frame (`startT`) already has the starting grid order populated
  // so viewers never see unranked `99` positions before the first position tick.
  const defaultStartT = Math.floor((PRE_LIGHTS_OUT_S - START_OFFSET_BEFORE_LIGHTS_S) / REPLAY_TICK_S) * REPLAY_TICK_S;
  const seenDrivers = new Set<number>();
  let seenP1 = false;
  const targetGridCount = Math.min(20, input.drivers.length);
  let firstGridReadyMs = 0;
  for (const row of position) {
    seenDrivers.add(row.driver_number);
    if (row.position === 1) seenP1 = true;
    if (seenP1 && seenDrivers.size >= targetGridCount) {
      firstGridReadyMs = Math.max(0, row.tMs);
      break;
    }
  }
  const gridReadyT = Math.ceil(firstGridReadyMs / (REPLAY_TICK_S * 1000)) * REPLAY_TICK_S;
  const startT = Math.min(
    durationS - REPLAY_TICK_S,
    Math.max(defaultStartT, gridReadyT),
  );

  let intervals = input.intervals
    .map((r) => ({
      driver_number: r.driver_number,
      gap_to_leader: r.gap_to_leader ?? null,
      interval: r.interval ?? null,
      tMs: mapRawTimeToPackMs(Date.parse(r.date), t0RawMs, cutIntervals),
    }))
    .filter((r) => Number.isFinite(r.tMs))
    .sort((a, b) => a.tMs - b.tMs || a.driver_number - b.driver_number);
  // Default 4s thinning aligns intervals to tick granularity.
  intervals = thinIntervalsByBucket(intervals, REPLAY_TICK_S * 1000);

  const laps = input.laps
    .map((r) => ({
      driver_number: r.driver_number,
      lap_number: r.lap_number,
      lap_duration: r.lap_duration ?? null,
      tMs: r.date_start ? mapRawTimeToPackMs(Date.parse(r.date_start), t0RawMs, cutIntervals) : 0,
      is_pit_out_lap: r.is_pit_out_lap,
      ...(r.duration_sector_1 !== undefined ? { duration_sector_1: r.duration_sector_1 } : {}),
      ...(r.duration_sector_2 !== undefined ? { duration_sector_2: r.duration_sector_2 } : {}),
      ...(r.duration_sector_3 !== undefined ? { duration_sector_3: r.duration_sector_3 } : {}),
    }))
    .filter((r) => Number.isFinite(r.tMs))
    .sort((a, b) => a.tMs - b.tMs || a.driver_number - b.driver_number || a.lap_number - b.lap_number);

  const pit = input.pit
    .map((r) => ({
      driver_number: r.driver_number,
      lap_number: r.lap_number,
      tMs: mapRawTimeToPackMs(Date.parse(r.date), t0RawMs, cutIntervals),
      pit_duration: r.pit_duration ?? null,
    }))
    .filter((r) => Number.isFinite(r.tMs))
    .sort((a, b) => a.tMs - b.tMs || a.driver_number - b.driver_number);

  const race_control = input.raceControl
    .map((r) => ({
      tMs: mapRawTimeToPackMs(Date.parse(r.date), t0RawMs, cutIntervals),
      lap_number: r.lap_number ?? null,
      category: r.category,
      flag: r.flag ?? null,
      message: r.message,
      scope: r.scope ?? null,
    }))
    .filter((r) => Number.isFinite(r.tMs))
    .sort((a, b) => a.tMs - b.tMs || a.message.localeCompare(b.message));

  const driversSorted = [...input.drivers].sort((a, b) => a.driver_number - b.driver_number);
  const stintsSorted = [...input.stints].sort(
    (a, b) => a.driver_number - b.driver_number || a.stint_number - b.stint_number,
  );

  let timing: ReplayTimingBundle = {
    session: input.session,
    drivers: driversSorted,
    position,
    intervals,
    laps,
    stints: stintsSorted,
    pit,
    race_control,
  };

  // Enforce §4.6 timing budget: thin intervals to 8s if needed.
  if (Buffer.byteLength(JSON.stringify(timing), 'utf8') > MAX_TIMING_BYTES) {
    timing = { ...timing, intervals: thinIntervalsByBucket(timing.intervals, 8_000) };
  }

  let normalizedTrack = normalizeTrackPoints(input.trackPoints, 360);
  if (normalizedTrack.length < 4) {
    // Fallback closed oval if caller passed empty points (never occurs for real circuits).
    normalizedTrack = Array.from({ length: 64 }, (_, i) => {
      const a = (i / 64) * Math.PI * 2;
      return [Math.round(500 + Math.cos(a) * 380), Math.round(500 + Math.sin(a) * 260)] as [number, number];
    });
  }

  const cars = driversSorted.map((d) => d.driver_number);
  const driversMeta: ReplayDriverMeta[] = driversSorted.map((d) => ({
    number: d.driver_number,
    code: d.name_acronym,
    fullName: d.full_name,
    teamName: d.team_name,
    teamColour: sanitizeColour(d.team_colour),
  }));

  const chapters = deriveChapters({
    raceControl: input.raceControl,
    laps: input.laps,
    t0RawMs,
    startT,
    durationS,
    totalLaps: input.totalLaps,
    intervals: cutIntervals,
  });

  const drs = input.drs === true;

  let hz: 1 | 2 = 2;
  let motionChunks = buildMotionChunks({
    hz,
    durationS,
    cars,
    trackPoints: normalizedTrack,
    timing,
    locations: input.locations,
    t0RawMs,
    cutIntervals,
    drs,
  });
  const motionTotal = motionChunks.reduce((s, c) => s + c.byteLength, 0);
  if (motionTotal > MAX_MOTION_BYTES) {
    hz = 1;
    motionChunks = buildMotionChunks({
      hz,
      durationS,
      cars,
      trackPoints: normalizedTrack,
      timing,
      locations: input.locations,
      t0RawMs,
      cutIntervals,
      drs,
    });
  }

  const sectors: [number, number] = input.sectors
    ? [
        Math.round(input.sectors[0] * 1000) / 1000,
        Math.round(input.sectors[1] * 1000) / 1000,
      ]
    : [0.333, 0.667];

  // Canonical hash over deterministic race content (excludes volatile fetchedAt).
  const canonicalHashInput = JSON.stringify({
    season: input.season,
    round: input.round,
    sessionKey: input.session.session_key,
    durationS,
    cuts,
    chapters,
    timing,
  });
  const packId = computePackId(input.season, input.round, canonicalHashInput);

  const buildManifest = (pts: Array<[number, number]>): ReplayManifest => ({
    v: 1,
    packId,
    source: {
      provider: 'OpenF1',
      license: 'CC BY-NC-SA 4.0',
      url: 'https://openf1.org',
      sessionKey: input.session.session_key,
      ...(input.session.meeting_key ? { meetingKey: input.session.meeting_key } : {}),
      fetchedAt: input.fetchedAt,
    },
    race: {
      season: input.season,
      round: input.round,
      name: input.raceName,
      circuitId: input.circuitId,
      totalLaps: input.totalLaps,
      date: input.raceDate,
    },
    durationS,
    tickS: REPLAY_TICK_S,
    startT,
    cuts,
    chapters,
    track: {
      points: pts,
      sectors,
    },
    motion: {
      hz,
      chunkS: REPLAY_MOTION_CHUNK_S,
      chunks: motionChunks.length,
      cars,
    },
    drs,
    drivers: driversMeta,
  });

  let manifest = buildManifest(normalizedTrack);
  if (Buffer.byteLength(JSON.stringify(manifest), 'utf8') > MAX_MANIFEST_BYTES) {
    manifest = buildManifest(downsamplePoints(normalizedTrack, TRIMMED_TRACK_POINTS));
  }

  return { manifest, timing, motionChunks };
}
