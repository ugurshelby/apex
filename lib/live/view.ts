/**
 * Pure UI view-state derivation for the Phase 25 live timing tower.
 *
 * Maps a `/api/live-timing` response, consecutive failure count, and current
 * wall clock into one of the seven explicit board states defined in Faz 25 §7:
 *   connecting | live | delayed | disconnected | restricted | suspended | finished
 */

import type { LiveTimingResponse } from '@/app/api/live-timing/route';
import type { LiveSessionType, TrackStatusCode } from './types';

export type LiveBoardPhase =
  | 'connecting'
  | 'live'
  | 'delayed'
  | 'disconnected'
  | 'restricted'
  | 'suspended'
  | 'finished';

export const LIVE_FRESH_THRESHOLD_MS = 20_000;
export const LIVE_DISCONNECTED_THRESHOLD_MS = 120_000;
export const CONSECUTIVE_FAILURE_DISCONNECT = 3;

export interface LiveBoardColumns {
  showGap: boolean;
  showInterval: boolean;
  showBestLap: boolean;
  showLastLap: boolean;
  showTyre: boolean;
  showStops: boolean;
}

export interface LiveViewState {
  phase: LiveBoardPhase;
  ageMs: number | null;
  lastUpdatedTime: string | null;
  trackStatus: TrackStatusCode;
  sessionType: LiveSessionType;
  columns: LiveBoardColumns;
  degraded: readonly string[];
}

function formatClockHms(iso: string): string | null {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  const d = new Date(ms);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  const ss = String(d.getUTCSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss} UTC`;
}

export function deriveBoardColumns(
  data: LiveTimingResponse | null,
): LiveBoardColumns {
  const rows = data?.rows ?? [];
  const sessionType = data?.session?.type ?? 'race';
  const isQualiLike =
    sessionType === 'qualifying' ||
    sessionType === 'sprint_qualifying' ||
    sessionType === 'practice';

  const hasGap = rows.some((r) => r.gapToLeader !== null && r.gapToLeader.length > 0);
  const hasInterval = rows.some((r) => r.interval !== null && r.interval.length > 0);
  const hasBestLap = rows.some((r) => Boolean(r.bestLap));
  const hasLastLap = rows.some((r) => Boolean(r.lastLap));
  const hasTyre = rows.some((r) => Boolean(r.tyre));

  return {
    showGap: !isQualiLike && hasGap,
    showInterval: !isQualiLike && hasInterval,
    showBestLap: isQualiLike ? hasBestLap : !hasGap && hasBestLap,
    showLastLap: hasLastLap,
    showTyre: hasTyre,
    showStops: !isQualiLike && hasTyre,
  };
}

export function deriveLiveViewState(input: {
  data: LiveTimingResponse | null;
  failures: number;
  nowMs: number;
}): LiveViewState {
  const { data, failures, nowMs } = input;
  const sessionType: LiveSessionType = data?.session?.type ?? 'race';
  const trackStatus: TrackStatusCode = data?.track?.status ?? 'green';
  const columns = deriveBoardColumns(data);
  const degraded = data?.degraded ?? [];

  if (!data) {
    return {
      phase: failures > 0 ? 'disconnected' : 'connecting',
      ageMs: null,
      lastUpdatedTime: null,
      trackStatus: 'green',
      sessionType: 'race',
      columns,
      degraded: [],
    };
  }

  if (data.restricted) {
    return {
      phase: 'restricted',
      ageMs: null,
      lastUpdatedTime: null,
      trackStatus: 'green',
      sessionType,
      columns,
      degraded,
    };
  }

  const updatedMs = data.updatedAt ? Date.parse(data.updatedAt) : Number.NaN;
  const ageMs = Number.isFinite(updatedMs) ? Math.max(0, nowMs - updatedMs) : null;
  const lastUpdatedTime = data.updatedAt ? formatClockHms(data.updatedAt) : null;

  if (
    !data.live ||
    data.session?.status === 'finished' ||
    trackStatus === 'chequered'
  ) {
    return {
      phase: 'finished',
      ageMs,
      lastUpdatedTime,
      trackStatus: trackStatus === 'chequered' ? 'chequered' : trackStatus,
      sessionType,
      columns,
      degraded,
    };
  }

  if (trackStatus === 'red' || data.session?.status === 'suspended') {
    return {
      phase: 'suspended',
      ageMs,
      lastUpdatedTime,
      trackStatus: 'red',
      sessionType,
      columns,
      degraded,
    };
  }

  if (
    failures >= CONSECUTIVE_FAILURE_DISCONNECT ||
    (ageMs !== null && ageMs > LIVE_DISCONNECTED_THRESHOLD_MS)
  ) {
    return {
      phase: 'disconnected',
      ageMs,
      lastUpdatedTime,
      trackStatus,
      sessionType,
      columns,
      degraded,
    };
  }

  if (failures > 0 || (ageMs !== null && ageMs > LIVE_FRESH_THRESHOLD_MS)) {
    return {
      phase: 'delayed',
      ageMs,
      lastUpdatedTime,
      trackStatus,
      sessionType,
      columns,
      degraded,
    };
  }

  return {
    phase: 'live',
    ageMs,
    lastUpdatedTime,
    trackStatus,
    sessionType,
    columns,
    degraded,
  };
}
