import { NextResponse, type NextRequest } from 'next/server';
import { CURRENT_SEASON } from '@/lib/f1Calendar';
import {
  hasConstructorStandings,
  hasDriverStandings,
  hasPitStops,
  hasQualifyingResults,
  hasRaces,
  hasResults,
  hasSprintResults,
} from '@/lib/f1/sources/jolpica';
import { applyRateLimit } from '@/lib/rateLimit';
import { getSupabaseClient } from '@/lib/supabase';
import type { SnapshotType } from '@/types/database';
import { f1SeasonQuery, hasUnknownKeys, searchParamsToObject } from '@/lib/validation/api';

/**
 * SSRF-hardened Ergast/Jolpica proxy (App Router port of the legacy proxy).
 *
 * The ONLY user input is the `path` query param, which is validated against a
 * strict whitelist regex before being appended to a HARDCODED upstream host.
 * No part of the host/scheme is user-controlled, so this cannot be coerced into
 * fetching arbitrary internal/external URLs.
 *
 * Read strategy (snapshot-first):
 *   1. Parse path → (season, round, snapshotType).
 *   2. If a fresh matching row exists in f1_snapshots → return it immediately.
 *      Upstream API is never called; Jolpica outages are invisible to the user.
 *   3. If no fresh snapshot → fetch Jolpica and return the live response.
 *   4. If Jolpica also fails (timeout / 5xx) → return whatever stale snapshot
 *      we have, or the upstream error if we have nothing.
 *
 * Caching is season-aware: historical seasons are immutable (long cache); the
 * current season is volatile (short cache + SWR).
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ERGAST_BASE = 'https://api.jolpi.ca/ergast/f1';
const FETCH_TIMEOUT_MS = 8000;

// Allowed `path` shapes: F1_SEASON_PATH_WHITELIST in lib/validation/api.ts.

// Map the path's segment keyword to a canonical SnapshotType.
// Must stay in sync with SUFFIX_MAP in lib/f1Ingest.ts.
const PATH_SEGMENT_TO_TYPE: Record<string, SnapshotType> = {
  driverStandings: 'standings_drivers',
  constructorStandings: 'standings_constructors',
  results: 'results',
  qualifying: 'qualifying',
  sprint: 'sprint',
  pitstops: 'pitstops',
};

interface ParsedPath {
  season: number;
  round: number | null;   // null for season-level rows
  type: SnapshotType | null; // null when the path is just a year (calendar)
}

/**
 * Decompose a validated whitelist path into the DB lookup keys.
 * Returns null only if the path can't be parsed (shouldn't happen post-whitelist).
 */
function parsePath(path: string): ParsedPath | null {
  // Strip optional .json suffix
  const clean = path.replace(/\.json$/, '');
  const parts = clean.split('/');
  const season = Number(parts[0]);
  if (!season) return null;

  // {year} only → calendar snapshot
  if (parts.length === 1) return { season, round: null, type: 'calendar' };

  // {year}/{keyword} → season-level standings
  if (parts.length === 2) {
    const type = PATH_SEGMENT_TO_TYPE[parts[1]] ?? null;
    return { season, round: null, type };
  }

  // {year}/{round}/{keyword} → round-level session
  if (parts.length === 3) {
    const round = Number(parts[1]);
    const type = PATH_SEGMENT_TO_TYPE[parts[2]] ?? null;
    if (!round) return null;
    return { season, round, type };
  }

  return null;
}

function extractSeason(path: string): number | null {
  const m = path.match(/^(\d{4})/);
  return m ? Number(m[1]) : null;
}

function cacheControlFor(season: number | null): string {
  // Historical: effectively immutable. Current/future: short + SWR.
  if (season !== null && season < CURRENT_SEASON) {
    return 'public, s-maxage=86400, stale-while-revalidate=604800';
  }
  return 'public, s-maxage=300, stale-while-revalidate=600';
}

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 60;

// ── Supabase snapshot lookup ────────────────────────────────────────────────

/**
 * Fetch a snapshot from f1_snapshots for the given (season, round, type).
 * Returns the payload and fetch time if found, null otherwise.
 */
async function fetchSnapshot(parsed: ParsedPath): Promise<{ data: unknown; fetched_at: string } | null> {
  if (!parsed.type) return null; // unrecognised type — skip DB
  try {
    // Public read: the anon client under RLS, never the service role.
    const db = getSupabaseClient();
    const query = db.from('f1_snapshots')
      .select('data, fetched_at')
      .eq('season', parsed.season)
      .eq('type', parsed.type);

    const finalQuery =
      parsed.round !== null
        ? query.eq('round', parsed.round)
        : query.is('round', null);

    const { data, error } = await finalQuery.order('fetched_at', { ascending: false }).limit(1).maybeSingle();
    if (error || !data) return null;
    return data.data == null ? null : data;
  } catch {
    return null;
  }
}

// ── Route handler ───────────────────────────────────────────────────────────

type RowCheck = typeof hasRaces;
const ROW_CHECKS = new Map<SnapshotType, RowCheck>([
  ['calendar', hasRaces],
  ['standings_drivers', hasDriverStandings],
  ['standings_constructors', hasConstructorStandings],
  ['results', hasResults],
  ['qualifying', hasQualifyingResults],
  ['sprint', hasSprintResults],
  ['pitstops', hasPitStops],
]);

function hasRows(type: SnapshotType, data: Parameters<RowCheck>[0]): boolean {
  return ROW_CHECKS.get(type)?.(data) ?? true;
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  // Only `path` is a valid query param — reject anything else to keep the cache key clean.
  const query = f1SeasonQuery.safeParse(searchParamsToObject(req.nextUrl.searchParams));
  if (!query.success && hasUnknownKeys(query.error)) {
    return NextResponse.json({ error: 'Invalid request parameters' }, { status: 400 });
  }

  // Throttle the upstream proxy so it can't be used as a free scraping relay.
  // applyRateLimit handles unknown IPs via the fallback:unknown shared bucket
  // (1/5 of normal limit) instead of bypassing protection entirely.
  const { success, retryAfter } = await applyRateLimit(req.headers, {
    prefix: 'f1-season',
    max: RATE_LIMIT_MAX_REQUESTS,
    windowMs: RATE_LIMIT_WINDOW_MS,
  });
  if (!success) {
    return NextResponse.json(
      { error: 'Too many requests' },
      { status: 429, headers: { 'Retry-After': String(retryAfter || 60) } },
    );
  }

  if (!query.success) {
    return NextResponse.json(
      { error: 'Invalid or disallowed path parameter' },
      { status: 400 },
    );
  }
  const { path } = query.data;

  const season = extractSeason(path);
  const cacheControl = cacheControlFor(season);
  const parsed = parsePath(path);

  // ── 1) Snapshot-first read ──────────────────────────────────────────────
  // Historical rows are immutable. Refresh current data after the five-minute cache window.
  const snapshot = parsed ? await fetchSnapshot(parsed) : null;
  if (snapshot && (season !== CURRENT_SEASON || Date.parse(snapshot.fetched_at) > Date.now() - 300_000)) {
    return NextResponse.json(snapshot.data, {
      headers: { 'Cache-Control': cacheControl, 'X-Data-Source': 'snapshot' },
    });
  }

  function staleResponse(data: unknown) {
    return NextResponse.json(data, {
      headers: {
        'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
        'X-Data-Source': 'snapshot-stale',
      },
    });
  }

  // ── 2) Live Jolpica fetch ───────────────────────────────────────────────
  // Normalize: ensure a single trailing .json for the upstream request.
  const upstreamPath = path.endsWith('.json') ? path : `${path}.json`;
  const url = `${ERGAST_BASE}/${upstreamPath}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });

    if (res.status === 404) {
      if (snapshot) return staleResponse(snapshot.data);
      return NextResponse.json({ MRData: {} }, { status: 200, headers: { 'Cache-Control': cacheControl } });
    }
    if (!res.ok) {
      // ── 3) Stale-snapshot fallback on upstream error ──────────────────
      // If Jolpica returns 5xx/429 and we have any snapshot for this path,
      // serve it as stale rather than returning an error to the client.
      if (snapshot) return staleResponse(snapshot.data);
      return NextResponse.json(
        { error: `Upstream ${res.status}` },
        { status: 502 },
      );
    }

    const data = (await res.json()) as Parameters<RowCheck>[0];
    // Jolpica answers 200 with an empty table until it publishes: keep the row we already have.
    if (snapshot && parsed?.type && !hasRows(parsed.type, data)) return staleResponse(snapshot.data);
    return NextResponse.json(data, {
      status: 200,
      headers: {
        'Cache-Control': cacheControl,
        'X-Data-Source': 'jolpica',
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    const isTimeout = msg.toLowerCase().includes('abort');

    // ── 3) Stale-snapshot fallback on network/timeout error ───────────
    if (snapshot) return staleResponse(snapshot.data);

    return NextResponse.json({ error: 'Proxy fetch failed' }, { status: isTimeout ? 504 : 502 });
  } finally {
    clearTimeout(timer);
  }
}
