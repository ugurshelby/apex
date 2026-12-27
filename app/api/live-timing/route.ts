import { NextResponse, type NextRequest } from 'next/server';
import { applyRateLimit } from '@/lib/rateLimit';
import { logApiError, jsonApiError } from '@/lib/api/errors';
import { isLiveReplayDisabled, isLiveReplayEnabled } from '@/lib/env';
import { CURRENT_SEASON } from '@/lib/f1Calendar';
import {
  liveTimingMotionQuery,
  liveTimingReplayQuery,
  searchParamsToObject,
} from '@/lib/validation/api';
import {
  fetchLaps,
  fetchLatestSession,
  fetchLiveDrivers,
  fetchLiveIntervals,
  fetchLivePit,
  fetchLivePositions,
  fetchLiveStints,
  fetchLiveWeather,
  fetchRaceControl,
} from '@/lib/f1/sources/openf1';
import { isOpenF1Restricted } from '@/lib/f1/sources/openf1Errors';
import { createLiveEngine, type LiveEngine } from '@/lib/live/engine';
import { createOpenF1LiveSource } from '@/lib/live/source';
import { createLiveStateStore, createUpstashLiveRedis } from '@/lib/live/store';
import type { LiveTimingDriverRowV2, LiveTimingV2Response } from '@/lib/live/types';
import { getReplayIndex } from '@/lib/replay/index';
import {
  getCachedReplayFrame,
  loadReplayMotionChunk,
  loadReplayPack,
} from '@/lib/replay/store';

/**
 * Live in-session timing route (Faz 25.3, Contract S6).
 *
 * Delegates tiered polling, Redis coordination (`apex:live:state:v2` + lock),
 * Zod validation, and the 54/60 req/min budget cap to `lib/live/engine.ts`.
 *
 * Security & cache guarantees:
 * - Active / normal: `public, s-maxage=4, stale-while-revalidate=10`
 * - OpenF1 401 lock: `public, s-maxage=60, stale-while-revalidate=60` with the
 *   exact legacy locked body `{ live: true, restricted: true, ... }`.
 * - Error (`429`, `502`) and stale fallback responses carry `Cache-Control: no-store`.
 * - `LIVE_SOURCE=replay` is strictly ignored in production, dynamically imported
 *   so test fixtures stay out of the production OpenF1 path, and isolated from
 *   shared Redis to prevent cross-environment cache poisoning.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 30;
/** Replay frames are immutable & CDN-cached; 240/min supports 8x playback (~120 frames/min). */
export const REPLAY_RATE_LIMIT_MAX_REQUESTS = 240;
const REPLAY_IMMUTABLE_CACHE_CONTROL = 'public, s-maxage=31536000, immutable';

/** Same limit as the /live page, so a newly published pack is playable as soon as it is listed. */
const PACK_INDEX_MAX_AGE_S = 3600;

const LIVE_CACHE_CONTROL = 'public, s-maxage=4, stale-while-revalidate=10';
const RESTRICTED_TTL_MS = 60_000;
const RESTRICTED_CACHE_CONTROL = `public, s-maxage=${String(RESTRICTED_TTL_MS / 1000)}, stale-while-revalidate=${String(RESTRICTED_TTL_MS / 1000)}`;
const FAILURE_TTL_MS = 15_000;
const LAST_GOOD_MAX_AGE_MS = 60_000;
const HARD_TIMEOUT_MS = 8_000;

export type LiveTimingDriverRow = LiveTimingDriverRowV2;

export interface LiveTimingResponse {
  live: boolean;
  /** True while OpenF1 locks unauthenticated access during a live session (no rows available). */
  restricted?: boolean;
  sessionName: string | null;
  circuitShortName: string | null;
  rows: LiveTimingDriverRow[];
  v?: 2;
  updatedAt?: string;
  session?: LiveTimingV2Response['session'];
  track?: LiveTimingV2Response['track'];
  fastestLap?: LiveTimingV2Response['fastestLap'];
  messages?: LiveTimingV2Response['messages'];
  weather?: LiveTimingV2Response['weather'];
  degraded?: LiveTimingV2Response['degraded'];
}

const RESTRICTED_RESPONSE: LiveTimingResponse = {
  live: true,
  restricted: true,
  sessionName: null,
  circuitShortName: null,
  rows: [],
};

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('live-timing: upstream timeout'));
    }, ms);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(timer);
        reject(e instanceof Error ? e : new Error('live-timing: upstream failure'));
      },
    );
  });
}

function restrictedResponse(): NextResponse {
  return NextResponse.json(RESTRICTED_RESPONSE, {
    status: 200,
    headers: { 'Cache-Control': RESTRICTED_CACHE_CONTROL },
  });
}

function unavailableResponse(): NextResponse {
  const res = jsonApiError('Live timing unavailable', 502);
  res.headers.set('Retry-After', String(Math.ceil(FAILURE_TTL_MS / 1000)));
  res.headers.set('Cache-Control', 'no-store');
  return res;
}

// Per-warm-instance coordinator cache.
let _engine: { mode: 'openf1' | 'replay'; instance: LiveEngine } | null = null;
let _lastGood: { data: LiveTimingResponse; atMs: number } | null = null;
let _restrictedUntil = 0;
let _failedUntil = 0;

function getFreshLastGood(nowMs: number): LiveTimingResponse | null {
  if (!_lastGood) return null;
  if (nowMs - _lastGood.atMs > LAST_GOOD_MAX_AGE_MS) return null;
  return _lastGood.data;
}

async function getEngine(): Promise<LiveEngine> {
  const mode: 'openf1' | 'replay' = isLiveReplayEnabled(process.env) ? 'replay' : 'openf1';
  if (_engine && _engine.mode === mode) return _engine.instance;

  // Reset instance-local caches whenever mode changes.
  _lastGood = null;
  _restrictedUntil = 0;
  _failedUntil = 0;

  if (mode === 'replay') {
    const { createReplayLiveSource, DEFAULT_REPLAY_SESSION_KEY } = await import(
      '@/lib/live/replay'
    );
    const source = createReplayLiveSource({
      sessionKey: DEFAULT_REPLAY_SESSION_KEY,
      speedMultiplier: 4,
      useWallClock: true,
    });
    // Replay never touches shared Redis so preview deployments can never poison production state.
    const store = createLiveStateStore({
      redis: null,
      warn: () => {
        /* expected: replay runs isolated in memory */
      },
    });
    const instance = createLiveEngine({ source, store, treatAsLive: true });
    _engine = { mode, instance };
    return instance;
  }

  const redis = createUpstashLiveRedis(
    process.env.UPSTASH_REDIS_REST_URL,
    process.env.UPSTASH_REDIS_REST_TOKEN,
  );
  const store = createLiveStateStore({ redis });
  const source = createOpenF1LiveSource({
    fetchLatestSession: () => fetchLatestSession(true),
    fetchDrivers: (key) => fetchLiveDrivers(key, true),
    fetchPositions: (key, since) => fetchLivePositions(key, since, true),
    fetchIntervals: (key, since) => fetchLiveIntervals(key, since, true),
    fetchRaceControl: (key, since) => fetchRaceControl(key, since, true),
    fetchLaps: (key, since) => fetchLaps(key, since, true),
    fetchStints: (key) => fetchLiveStints(key),
    fetchPit: (key) => fetchLivePit(key),
    fetchWeather: (key) => fetchLiveWeather(key),
  });
  const instance = createLiveEngine({ source, store });
  _engine = { mode, instance };
  return instance;
}

function replayError(message: string, status: number): NextResponse {
  const res = jsonApiError(message, status);
  res.headers.set('Cache-Control', 'no-store');
  return res;
}

function seasonFromPackId(packId: string): number {
  const parsed = Number(packId.slice(0, 4));
  return Number.isInteger(parsed) && parsed >= 2023 ? parsed : CURRENT_SEASON;
}

async function handleReplayRequest(req: NextRequest): Promise<NextResponse> {
  try {
    const { success, retryAfter } = await applyRateLimit(req.headers, {
      prefix: 'live-timing-replay',
      max: REPLAY_RATE_LIMIT_MAX_REQUESTS,
      windowMs: RATE_LIMIT_WINDOW_MS,
    });
    if (!success) {
      return NextResponse.json(
        { error: 'Too many requests' },
        {
          status: 429,
          headers: {
            'Retry-After': String(retryAfter || 30),
            'Cache-Control': 'no-store',
          },
        },
      );
    }

    if (isLiveReplayDisabled()) {
      return replayError('Replay mode disabled', 404);
    }

    const rawParams = searchParamsToObject(req.nextUrl.searchParams);

    // Binary APXM motion chunk path (`?pack=<id>&chunk=<n>`).
    if (Object.hasOwn(rawParams, 'chunk')) {
      const parsedChunk = liveTimingMotionQuery.safeParse(rawParams);
      if (!parsedChunk.success) {
        return replayError('Invalid motion chunk parameters', 400);
      }
      const { pack: packId, chunk } = parsedChunk.data;
      const index = await getReplayIndex(seasonFromPackId(packId), PACK_INDEX_MAX_AGE_S);
      if (!index.packs.some((p) => p.packId === packId)) {
        return replayError('Replay pack not found', 404);
      }
      const bytes = await loadReplayMotionChunk(packId, chunk);
      if (!bytes) {
        return replayError('Replay motion chunk not found', 404);
      }
      return new NextResponse(Buffer.from(bytes), {
        status: 200,
        headers: {
          'Content-Type': 'application/octet-stream',
          'Cache-Control': REPLAY_IMMUTABLE_CACHE_CONTROL,
        },
      });
    }

    // Deterministic timing frame path (`?pack=<id>&t=<n>`).
    const parsed = liveTimingReplayQuery.safeParse(rawParams);
    if (!parsed.success) {
      return replayError('Invalid replay parameters', 400);
    }
    const { pack: packId, t } = parsed.data;
    const index = await getReplayIndex(seasonFromPackId(packId), PACK_INDEX_MAX_AGE_S);
    if (!index.packs.some((p) => p.packId === packId)) {
      return replayError('Replay pack not found', 404);
    }
    const pack = await loadReplayPack(packId);
    if (!pack) {
      return replayError('Replay pack unavailable', 404);
    }
    if (t > pack.manifest.durationS || t % pack.manifest.tickS !== 0) {
      return replayError('Replay timestamp out of bounds or unaligned', 400);
    }

    const frame = getCachedReplayFrame(pack, t);
    return NextResponse.json(frame, {
      status: 200,
      headers: { 'Cache-Control': REPLAY_IMMUTABLE_CACHE_CONTROL },
    });
  } catch (err) {
    logApiError('live-timing', err);
    return replayError('Replay service error', 500);
  }
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  if (req.nextUrl.searchParams.has('pack') || req.nextUrl.searchParams.has('t') || req.nextUrl.searchParams.has('chunk')) {
    return handleReplayRequest(req);
  }

  const { success, retryAfter } = await applyRateLimit(req.headers, {
    prefix: 'live-timing',
    max: RATE_LIMIT_MAX_REQUESTS,
    windowMs: RATE_LIMIT_WINDOW_MS,
  });
  if (!success) {
    return NextResponse.json(
      { error: 'Too many requests' },
      {
        status: 429,
        headers: {
          'Retry-After': String(retryAfter || 30),
          'Cache-Control': 'no-store',
        },
      },
    );
  }

  const now = Date.now();
  if (now < _restrictedUntil) return restrictedResponse();
  if (now < _failedUntil) {
    const stale = getFreshLastGood(now);
    if (stale) {
      return NextResponse.json(stale, {
        status: 200,
        headers: { 'Cache-Control': 'no-store' },
      });
    }
    return unavailableResponse();
  }

  try {
    const engine = await getEngine();
    const result = await withTimeout(engine.getLiveState(), HARD_TIMEOUT_MS);

    if (result.kind === 'restricted') {
      _restrictedUntil = Date.now() + RESTRICTED_TTL_MS;
      return restrictedResponse();
    }

    if (result.kind === 'unavailable') {
      const stale = getFreshLastGood(Date.now());
      if (stale) {
        return NextResponse.json(stale, {
          status: 200,
          headers: { 'Cache-Control': 'no-store' },
        });
      }
      return unavailableResponse();
    }

    if (!result.response.live) {
      const inactive: LiveTimingResponse = {
        live: false,
        sessionName: result.response.sessionName,
        circuitShortName: result.response.circuitShortName,
        rows: [],
      };
      _lastGood = { data: inactive, atMs: Date.now() };
      return NextResponse.json(inactive, {
        status: 200,
        headers: { 'Cache-Control': LIVE_CACHE_CONTROL },
      });
    }

    _lastGood = { data: result.response, atMs: Date.now() };
    return NextResponse.json(result.response, {
      status: 200,
      headers: { 'Cache-Control': LIVE_CACHE_CONTROL },
    });
  } catch (err) {
    if (isOpenF1Restricted(err)) {
      _restrictedUntil = Date.now() + RESTRICTED_TTL_MS;
      return restrictedResponse();
    }
    logApiError('live-timing', err);
    _failedUntil = Date.now() + FAILURE_TTL_MS;
    const stale = getFreshLastGood(Date.now());
    if (stale) {
      return NextResponse.json(stale, {
        status: 200,
        headers: { 'Cache-Control': 'no-store' },
      });
    }
    return unavailableResponse();
  }
}
