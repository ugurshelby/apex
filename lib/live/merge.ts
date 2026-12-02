/**
 * Pure live-timing state merger and v2 response projector (Faz 25.2).
 *
 * Accumulates incremental group payloads (session, drivers, position, intervals,
 * race_control, laps, stints, pit, weather) into a compact serializable state
 * stored in Redis (`apex:live:state:v2`) and projects `LiveTimingV2Response`.
 */

import { CIRCUIT_FACTS } from '@/data/circuits/facts';
import type {
  LiveGroup,
  RawLiveDriver,
  RawLiveInterval,
  RawLiveLap,
  RawLivePit,
  RawLivePosition,
  RawLiveRaceControl,
  RawLiveSession,
  RawLiveStint,
  RawLiveWeather,
} from './source';
import {
  baseCadenceFor,
  POST_SESSION_GRACE_MS,
  REDIS_FALLBACK_MULTIPLIER,
  STALE_MULTIPLIER,
  type GroupBackoffState,
} from './cadence';
import { deriveTrackStatus, selectRecentControlMessages } from './trackStatus';
import type {
  DegradedGroup,
  LiveFastestLap,
  LiveSessionStatus,
  LiveSessionType,
  LiveTimingDriverRowV2,
  LiveTimingV2Response,
  LiveTyre,
  TyreCompound,
} from './types';

export interface DriverLapAccumulator {
  lastLapSec: number | null;
  lastCompletedLapNum: number;
  bestLapSec: number | null;
  bestLapNum: number | null;
  maxLap: number;
  lastDateStart: string | null;
}

export interface LiveInternalState {
  v: 2;
  sessionKey: number | null;
  session: RawLiveSession | null;
  drivers: Record<string, RawLiveDriver>;
  positions: Record<string, RawLivePosition>;
  intervals: Record<string, RawLiveInterval>;
  lastFastDate: string | null;
  raceControl: RawLiveRaceControl[];
  lastControlDate: string | null;
  lapsByDriver: Record<string, DriverLapAccumulator>;
  lastLapDateStart: string | null;
  stintsByDriver: Record<string, RawLiveStint[]>;
  pitCountByDriver: Record<string, number>;
  lastPitDateByDriver: Record<string, string>;
  weather: RawLiveWeather | null;
  /** Timestamp (ms) of the last successful fetch per group. */
  fetchedAt: Partial<Record<LiveGroup, number>>;
  /** Timestamp (ms) of the last non-429 upstream error per group (for short cooldown). */
  lastErrorAt: Partial<Record<LiveGroup, number>>;
  /** Timestamp (ms) when this session started being tracked. */
  startedTrackingAtMs: number;
  /** Timestamp (ms) of the last successful fast-group update. */
  updatedAtMs: number;
  /** Rolling 60s upstream call timestamps across instances (stored in Redis). */
  callTimestamps: number[];
  /** Per-group 429 exponential backoff state. */
  backoff: Partial<Record<LiveGroup, GroupBackoffState>>;
}

function epochMs(iso: string | null | undefined): number {
  if (!iso) return Number.NEGATIVE_INFINITY;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : Number.NEGATIVE_INFINITY;
}

/**
 * Compute an ISO lookback cursor (`baseIso - lookbackMs`) so incremental OpenF1
 * queries re-read recently started laps or recent fast rows without dropping
 * in-flight updates.
 */
export function computeLookbackIso(
  baseIso: string | null | undefined,
  lookbackMs: number,
): string | undefined {
  const ms = epochMs(baseIso);
  if (!Number.isFinite(ms)) return undefined;
  return new Date(ms - lookbackMs).toISOString();
}

export function createEmptyLiveState(nowMs: number): LiveInternalState {
  return {
    v: 2,
    sessionKey: null,
    session: null,
    drivers: {},
    positions: {},
    intervals: {},
    lastFastDate: null,
    raceControl: [],
    lastControlDate: null,
    lapsByDriver: {},
    lastLapDateStart: null,
    stintsByDriver: {},
    pitCountByDriver: {},
    lastPitDateByDriver: {},
    weather: null,
    fetchedAt: {},
    lastErrorAt: {},
    startedTrackingAtMs: nowMs,
    updatedAtMs: nowMs,
    callTimestamps: [],
    backoff: {},
  };
}

export function classifySessionType(session: RawLiveSession | null): LiveSessionType {
  if (!session) return 'race';
  const name = session.session_name.toLowerCase();
  const type = session.session_type.toLowerCase();
  if (name.includes('sprint qualifying') || name.includes('sprint shootout')) {
    return 'sprint_qualifying';
  }
  if (name === 'sprint' || type === 'sprint') return 'sprint';
  if (name.includes('qualifying') || type === 'qualifying') return 'qualifying';
  if (name.includes('practice') || type === 'practice') return 'practice';
  return 'race';
}

export function sessionUsesIntervals(sessionType: LiveSessionType): boolean {
  return sessionType === 'race' || sessionType === 'sprint';
}

export function isSessionInLiveWindow(session: RawLiveSession | null, nowMs: number): boolean {
  if (!session) return false;
  const startMs = Date.parse(session.date_start);
  const endMs = Date.parse(session.date_end);
  if (!Number.isFinite(startMs)) return false;
  return nowMs >= startMs && (!Number.isFinite(endMs) || nowMs <= endMs + POST_SESSION_GRACE_MS);
}

/**
 * Format lap duration in seconds as `M:SS.mmm` (or `SS.mmm` under 1 minute).
 * Rounds to integer milliseconds first so boundary values like `119.9996`
 * become `"2:00.000"`, never `"1:60.000"`.
 */
export function formatLapTime(seconds: number | null | undefined): string | undefined {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds <= 0) {
    return undefined;
  }
  const totalMs = Math.round(seconds * 1_000);
  const mins = Math.floor(totalMs / 60_000);
  const remMs = totalMs % 60_000;
  const secStr = (remMs / 1_000).toFixed(3).padStart(6, '0');
  return mins > 0 ? `${String(mins)}:${secStr}` : secStr;
}

export function formatGap(value: number | string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed.toUpperCase() : null;
  }
  if (!Number.isFinite(value)) return null;
  return `+${value.toFixed(3)}`;
}

const HEX_COLOR_RE = /^[0-9a-fA-F]{6}$/;

function sanitizeTeamColour(raw: string | null | undefined): string {
  if (!raw) return '#666666';
  const stripped = raw.trim().replace(/^#/, '');
  return HEX_COLOR_RE.test(stripped) ? `#${stripped}` : '#666666';
}

function normalizeCompound(raw: string | null | undefined): TyreCompound | null {
  if (!raw) return null;
  const upper = raw.trim().toUpperCase();
  switch (upper) {
    case 'SOFT':
    case 'MEDIUM':
    case 'HARD':
    case 'INTERMEDIATE':
    case 'WET':
      return upper;
    default:
      return null;
  }
}

/**
 * Look up official scheduled lap count from `data/circuits/facts.ts` ONLY when
 * explicitly present on the circuit record. Never guesses.
 */
function lookupCircuitTotalLaps(circuitShortName: string | null): number | undefined {
  if (!circuitShortName) return undefined;
  const needle = circuitShortName.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!needle) return undefined;
  for (const [id, fact] of Object.entries(CIRCUIT_FACTS)) {
    const keyNorm = id.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (keyNorm.includes(needle) || needle.includes(keyNorm)) {
      const laps = (fact as { laps?: unknown }).laps;
      if (typeof laps === 'number' && Number.isInteger(laps) && laps > 0) {
        return laps;
      }
    }
  }
  return undefined;
}

export function mergeSession(
  state: LiveInternalState,
  session: RawLiveSession | null,
  nowMs: number,
): LiveInternalState {
  if (!session) {
    return {
      ...state,
      session: null,
      fetchedAt: { ...state.fetchedAt, session: nowMs },
    };
  }
  // Session switch resets per-session accumulator fields while keeping rolling call budget.
  if (state.sessionKey !== null && state.sessionKey !== session.session_key) {
    const fresh = createEmptyLiveState(nowMs);
    fresh.callTimestamps = state.callTimestamps;
    fresh.sessionKey = session.session_key;
    fresh.session = session;
    fresh.fetchedAt = { session: nowMs };
    return fresh;
  }
  return {
    ...state,
    sessionKey: session.session_key,
    session,
    fetchedAt: { ...state.fetchedAt, session: nowMs },
  };
}

export function mergeDrivers(
  state: LiveInternalState,
  drivers: readonly RawLiveDriver[],
  nowMs: number,
): LiveInternalState {
  const next = new Map<string, RawLiveDriver>(Object.entries(state.drivers));
  for (const d of drivers) {
    next.set(String(d.driver_number), d);
  }
  return {
    ...state,
    drivers: Object.fromEntries(next),
    fetchedAt: { ...state.fetchedAt, drivers: nowMs },
  };
}

export function mergeFast(
  state: LiveInternalState,
  payload: { position: readonly RawLivePosition[]; intervals: readonly RawLiveInterval[] },
  nowMs: number,
): LiveInternalState {
  let latestFastDate = state.lastFastDate;
  let latestFastMs = epochMs(latestFastDate);

  const posMap = new Map<string, RawLivePosition>(Object.entries(state.positions));
  for (const p of payload.position) {
    const key = String(p.driver_number);
    const pMs = epochMs(p.date);
    const existing = posMap.get(key);
    if (!existing || pMs >= epochMs(existing.date)) {
      posMap.set(key, p);
    }
    if (pMs > latestFastMs) {
      latestFastMs = pMs;
      latestFastDate = p.date;
    }
  }

  const intMap = new Map<string, RawLiveInterval>(Object.entries(state.intervals));
  for (const i of payload.intervals) {
    const key = String(i.driver_number);
    const iMs = epochMs(i.date);
    const existing = intMap.get(key);
    if (!existing || iMs >= epochMs(existing.date)) {
      intMap.set(key, i);
    }
    if (iMs > latestFastMs) {
      latestFastMs = iMs;
      latestFastDate = i.date;
    }
  }

  return {
    ...state,
    positions: Object.fromEntries(posMap),
    intervals: Object.fromEntries(intMap),
    lastFastDate: latestFastDate,
    updatedAtMs: nowMs,
    fetchedAt: { ...state.fetchedAt, fast: nowMs },
  };
}

export function mergeRaceControl(
  state: LiveInternalState,
  messages: readonly RawLiveRaceControl[],
  nowMs: number,
): LiveInternalState {
  const seen = new Set(state.raceControl.map((m) => `${m.date}|${m.message}`));
  const merged = [...state.raceControl];
  let lastDate = state.lastControlDate;
  let lastDateMs = epochMs(lastDate);

  for (const m of messages) {
    const sig = `${m.date}|${m.message}`;
    if (!seen.has(sig)) {
      seen.add(sig);
      merged.push(m);
    }
    const mMs = epochMs(m.date);
    if (mMs > lastDateMs) {
      lastDateMs = mMs;
      lastDate = m.date;
    }
  }

  merged.sort((a, b) => epochMs(a.date) - epochMs(b.date));
  // Bound stored race control log to most recent 250 entries to keep Redis JSON small.
  const trimmed = merged.length > 250 ? merged.slice(merged.length - 250) : merged;

  return {
    ...state,
    raceControl: trimmed,
    lastControlDate: lastDate,
    fetchedAt: { ...state.fetchedAt, control: nowMs },
  };
}

export function mergeLaps(
  state: LiveInternalState,
  laps: readonly RawLiveLap[],
  nowMs: number,
): LiveInternalState {
  const map = new Map(Object.entries(state.lapsByDriver));
  let lastDateStart = state.lastLapDateStart;
  let lastDateStartMs = epochMs(lastDateStart);

  for (const l of laps) {
    const key = String(l.driver_number);
    const existing = map.get(key);
    const cur: DriverLapAccumulator = existing ?? {
      lastLapSec: null,
      lastCompletedLapNum: 0,
      bestLapSec: null,
      bestLapNum: null,
      maxLap: 0,
      lastDateStart: null,
    };

    const nextMaxLap = Math.max(cur.maxLap, l.lap_number);
    let nextLastLapSec = cur.lastLapSec;
    let nextLastCompletedLapNum = cur.lastCompletedLapNum;
    if (
      l.lap_duration !== null &&
      l.lap_duration > 0 &&
      l.lap_number >= nextLastCompletedLapNum
    ) {
      nextLastLapSec = l.lap_duration;
      nextLastCompletedLapNum = l.lap_number;
    }

    let nextBestLapSec = cur.bestLapSec;
    let nextBestLapNum = cur.bestLapNum;
    if (
      l.lap_duration !== null &&
      l.lap_duration > 0 &&
      (nextBestLapSec === null || l.lap_duration < nextBestLapSec)
    ) {
      nextBestLapSec = l.lap_duration;
      nextBestLapNum = l.lap_number;
    }

    const lStartMs = epochMs(l.date_start);
    const nextDriverDate =
      l.date_start && lStartMs > epochMs(cur.lastDateStart)
        ? l.date_start
        : cur.lastDateStart;

    if (l.date_start && lStartMs > lastDateStartMs) {
      lastDateStartMs = lStartMs;
      lastDateStart = l.date_start;
    }

    map.set(key, {
      lastLapSec: nextLastLapSec,
      lastCompletedLapNum: nextLastCompletedLapNum,
      bestLapSec: nextBestLapSec,
      bestLapNum: nextBestLapNum,
      maxLap: nextMaxLap,
      lastDateStart: nextDriverDate,
    });
  }

  return {
    ...state,
    lapsByDriver: Object.fromEntries(map),
    lastLapDateStart: lastDateStart,
    fetchedAt: { ...state.fetchedAt, laps: nowMs },
  };
}

export function mergeTyres(
  state: LiveInternalState,
  payload: { stints: readonly RawLiveStint[]; pit: readonly RawLivePit[] },
  nowMs: number,
): LiveInternalState {
  const stintsMap = new Map<string, RawLiveStint[]>();
  for (const s of payload.stints) {
    const key = String(s.driver_number);
    const list = stintsMap.get(key) ?? [];
    list.push(s);
    stintsMap.set(key, list);
  }
  for (const list of stintsMap.values()) {
    list.sort((a, b) => a.stint_number - b.stint_number);
  }

  const pitCountMap = new Map<string, number>();
  const lastPitMap = new Map<string, string>();
  for (const p of payload.pit) {
    const key = String(p.driver_number);
    pitCountMap.set(key, (pitCountMap.get(key) ?? 0) + 1);
    const prev = lastPitMap.get(key);
    if (!prev || epochMs(p.date) > epochMs(prev)) {
      lastPitMap.set(key, p.date);
    }
  }

  return {
    ...state,
    stintsByDriver: stintsMap.size > 0 ? Object.fromEntries(stintsMap) : state.stintsByDriver,
    pitCountByDriver: pitCountMap.size > 0 ? Object.fromEntries(pitCountMap) : state.pitCountByDriver,
    lastPitDateByDriver:
      lastPitMap.size > 0 ? Object.fromEntries(lastPitMap) : state.lastPitDateByDriver,
    fetchedAt: { ...state.fetchedAt, tyres: nowMs },
  };
}

export function mergeWeather(
  state: LiveInternalState,
  weatherRows: readonly RawLiveWeather[],
  nowMs: number,
): LiveInternalState {
  let latest = state.weather;
  for (const w of weatherRows) {
    if (!latest || epochMs(w.date) >= epochMs(latest.date)) {
      latest = w;
    }
  }
  return {
    ...state,
    weather: latest,
    fetchedAt: { ...state.fetchedAt, weather: nowMs },
  };
}

export function getFetchedAt(state: LiveInternalState, group: LiveGroup): number | undefined {
  switch (group) {
    case 'session':
      return state.fetchedAt.session;
    case 'drivers':
      return state.fetchedAt.drivers;
    case 'fast':
      return state.fetchedAt.fast;
    case 'control':
      return state.fetchedAt.control;
    case 'laps':
      return state.fetchedAt.laps;
    case 'tyres':
      return state.fetchedAt.tyres;
    case 'weather':
      return state.fetchedAt.weather;
  }
}

export function getLastErrorAt(state: LiveInternalState, group: LiveGroup): number | undefined {
  const map = state.lastErrorAt;
  switch (group) {
    case 'session':
      return map.session;
    case 'drivers':
      return map.drivers;
    case 'fast':
      return map.fast;
    case 'control':
      return map.control;
    case 'laps':
      return map.laps;
    case 'tyres':
      return map.tyres;
    case 'weather':
      return map.weather;
  }
}

export function getBackoff(
  state: LiveInternalState,
  group: LiveGroup,
): GroupBackoffState | undefined {
  switch (group) {
    case 'session':
      return state.backoff.session;
    case 'drivers':
      return state.backoff.drivers;
    case 'fast':
      return state.backoff.fast;
    case 'control':
      return state.backoff.control;
    case 'laps':
      return state.backoff.laps;
    case 'tyres':
      return state.backoff.tyres;
    case 'weather':
      return state.backoff.weather;
  }
}

function computeDegradedGroups(
  state: LiveInternalState,
  sessionType: LiveSessionType,
  nowMs: number,
  redisDegraded: boolean,
  budgetExhausted: boolean,
): DegradedGroup[] {
  const out: DegradedGroup[] = [];
  const mult = redisDegraded ? REDIS_FALLBACK_MULTIPLIER : 1;

  // Measure staleness against the normal (non-backed-off) cadence so 429-throttled
  // or permanently failing groups surface in `degraded` promptly.
  const checkStale = (group: LiveGroup): boolean => {
    const threshold = baseCadenceFor(group) * mult * STALE_MULTIPLIER;
    const ts = getFetchedAt(state, group);
    if (ts === undefined) {
      return state.session !== null && nowMs - state.startedTrackingAtMs > threshold;
    }
    return nowMs - ts > threshold;
  };

  if (checkStale('fast')) {
    out.push('position');
    if (sessionUsesIntervals(sessionType)) out.push('intervals');
  }
  if (checkStale('control')) out.push('race_control');
  if (checkStale('laps')) out.push('laps');
  if (checkStale('tyres')) out.push('tyres');
  if (checkStale('weather')) out.push('weather');
  if (budgetExhausted) out.push('budget');
  if (redisDegraded) out.push('redis');

  return out;
}

/**
 * Project internal state to the public `LiveTimingV2Response`.
 */
export function projectLiveResponse(
  state: LiveInternalState,
  nowMs: number,
  options: {
    live: boolean;
    redisDegraded: boolean;
    budgetExhausted: boolean;
  },
): LiveTimingV2Response {
  const sessionType = classifySessionType(state.session);
  const useIntervals = sessionUsesIntervals(sessionType);
  const fallbackIso = state.session?.date_start ?? new Date(state.updatedAtMs).toISOString();
  const track = deriveTrackStatus(state.raceControl, fallbackIso);

  const driversMap = new Map(Object.entries(state.drivers));
  const positionsMap = new Map(Object.entries(state.positions));
  const intervalsMap = new Map(Object.entries(state.intervals));
  const lapsMap = new Map(Object.entries(state.lapsByDriver));
  const stintsMap = new Map(Object.entries(state.stintsByDriver));
  const pitCountMap = new Map(Object.entries(state.pitCountByDriver));
  const lastPitMap = new Map(Object.entries(state.lastPitDateByDriver));

  // Reference telemetry clock for `inPit` (works identically in live and wall-clock replay)
  let latestDataMs = epochMs(state.lastFastDate);
  if (!Number.isFinite(latestDataMs)) {
    latestDataMs = state.updatedAtMs;
  }

  // Highest observed lap across drivers
  let leaderLap = 0;
  for (const l of lapsMap.values()) {
    if (l.maxLap > leaderLap) leaderLap = l.maxLap;
  }

  // Fastest lap overall
  let fastestLap: LiveFastestLap | undefined;
  let fastestSec = Number.POSITIVE_INFINITY;
  for (const [numStr, l] of lapsMap.entries()) {
    if (l.bestLapSec !== null && l.bestLapNum !== null && l.bestLapSec < fastestSec) {
      const driver = driversMap.get(numStr);
      const formatted = formatLapTime(l.bestLapSec);
      if (formatted) {
        fastestSec = l.bestLapSec;
        fastestLap = {
          code: driver?.name_acronym ?? numStr,
          time: formatted,
          lap: l.bestLapNum,
        };
      }
    }
  }

  // Collect all known driver numbers
  const driverNums = new Set<string>([
    ...positionsMap.keys(),
    ...(positionsMap.size === 0 ? driversMap.keys() : []),
  ]);

  const rawRows: Array<{ row: LiveTimingDriverRowV2; bestLapSec: number | null }> = [];

  for (const numStr of driverNums) {
    const driverNum = Number(numStr);
    const pos = positionsMap.get(numStr);
    const driver = driversMap.get(numStr);
    const interval = intervalsMap.get(numStr);
    const lapInfo = lapsMap.get(numStr);
    const stints = stintsMap.get(numStr) ?? [];
    const currentStint = stints.at(-1);

    let tyre: LiveTyre | undefined;
    const compound = normalizeCompound(currentStint?.compound);
    if (currentStint && compound) {
      const driverLap = lapInfo?.maxLap ?? leaderLap;
      const stintLaps = Math.max(0, driverLap - currentStint.lap_start + 1);
      const ageLaps = (currentStint.tyre_age_at_start ?? 0) + stintLaps;
      const stops = pitCountMap.get(numStr) ?? Math.max(0, stints.length - 1);
      tyre = { compound, ageLaps, stops };
    }

    const lastPitIso = lastPitMap.get(numStr);
    const pitMs = epochMs(lastPitIso);
    const pitDeltaMs = latestDataMs - pitMs;
    const inPit =
      Number.isFinite(pitMs) && pitDeltaMs >= 0 && pitDeltaMs <= 35_000;

    const row: LiveTimingDriverRowV2 = {
      position: pos?.position ?? 99,
      driverNumber: driverNum,
      code: driver?.name_acronym ?? numStr,
      fullName: driver?.full_name ?? `#${numStr}`,
      teamName: driver?.team_name ?? 'Unknown',
      teamColour: sanitizeTeamColour(driver?.team_colour),
      gapToLeader: useIntervals ? formatGap(interval?.gap_to_leader) : null,
      interval: useIntervals ? formatGap(interval?.interval) : null,
    };

    const lastLap = formatLapTime(lapInfo?.lastLapSec);
    const bestLap = formatLapTime(lapInfo?.bestLapSec);
    if (lastLap) row.lastLap = lastLap;
    if (bestLap) row.bestLap = bestLap;
    if (tyre) row.tyre = tyre;
    if (inPit) row.inPit = true;

    rawRows.push({ row, bestLapSec: lapInfo?.bestLapSec ?? null });
  }

  // In Qualifying / Sprint Qualifying, rank by bestLap when available.
  const isQualifying = sessionType === 'qualifying' || sessionType === 'sprint_qualifying';
  if (isQualifying && rawRows.some((r) => r.bestLapSec !== null)) {
    rawRows.sort((a, b) => {
      if (a.bestLapSec !== null && b.bestLapSec !== null) {
        return a.bestLapSec - b.bestLapSec;
      }
      if (a.bestLapSec !== null) return -1;
      if (b.bestLapSec !== null) return 1;
      return a.row.position - b.row.position;
    });
    rawRows.forEach((entry, idx) => {
      entry.row.position = idx + 1;
    });
  } else {
    rawRows.sort((a, b) => a.row.position - b.row.position || a.row.driverNumber - b.row.driverNumber);
  }

  // Derive session status
  let status: LiveSessionStatus = 'pending';
  if (track.status === 'chequered') {
    status = 'finished';
  } else if (track.status === 'red') {
    status = 'suspended';
  } else if (state.session) {
    const endMs = Date.parse(state.session.date_end);
    if (!options.live && Number.isFinite(endMs) && nowMs > endMs) {
      status = 'finished';
    } else if (options.live) {
      status = 'running';
    }
  }

  const totalLaps = lookupCircuitTotalLaps(state.session?.circuit_short_name ?? null);
  const sessionObj: LiveTimingV2Response['session'] = {
    type: sessionType,
    status,
  };
  if (leaderLap > 0) sessionObj.lap = leaderLap;
  if (totalLaps !== undefined) sessionObj.totalLaps = totalLaps;

  const response: LiveTimingV2Response = {
    v: 2,
    live: options.live,
    sessionName: state.session?.session_name ?? null,
    circuitShortName: state.session?.circuit_short_name ?? null,
    updatedAt: new Date(state.updatedAtMs).toISOString(),
    session: sessionObj,
    track,
    rows: rawRows.map((r) => r.row),
    messages: selectRecentControlMessages(state.raceControl),
    degraded: computeDegradedGroups(
      state,
      sessionType,
      nowMs,
      options.redisDegraded,
      options.budgetExhausted,
    ),
  };

  if (fastestLap) response.fastestLap = fastestLap;
  if (state.weather) {
    response.weather = {
      airC: state.weather.air_temperature,
      trackC: state.weather.track_temperature,
      rain: state.weather.rainfall > 0,
    };
  }

  return response;
}
