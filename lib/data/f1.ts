/**
 * F1 snapshot read layer — 3-tier fallback:
 *   1. Supabase `f1_snapshots` (DB — the single source of truth)
 *   2. build-time static JSON under public/data/f1 (if present)
 *   3. Jolpica proxy via /api/f1-season (last resort, live only)
 *
 * Current-season rows also pass a race-calendar staleness check. A stale row that
 * is still recent (≤ MAX_SERVE_STALE_MS) is served IMMEDIATELY and refreshed in the
 * background (`scheduleSnapshotRefresh`, stale-while-revalidate), so a visitor never
 * waits on Jolpica. Only a row older than that cap (a broken cron/refresh) bypasses
 * to live Jolpica, as does a missing or content-invalid row.
 *
 * Historical data is always served from the DB (F1DB seed has written it);
 * Jolpica is never used for historical seasons. All reads are server-side (RSC).
 */

import { enrichConstructorsFromHistory, enrichStandingsFromHistory } from '@/lib/history/enrich';
import { cache } from 'react';
import { getSupabaseClient } from '@/lib/supabase';
import type { Json, SnapshotType } from '@/types/database';
import { logFallback, logSlowQuery, logSupabaseCall, timed } from '@/lib/data/logger';
import { fetchSiteJson } from '@/lib/data/siteUrl';
import {
  CURRENT_SEASON,
  F1_SEASON_MIN,
  getLastFinishedRace,
  isRaceDone,
  type CalendarRace,
} from '@/lib/f1Calendar';
import {
  isCalendarSnapshotStale,
  isRoundSnapshotStale,
  isStandingsSnapshotStale,
} from '@/lib/f1/snapshotStaleness';
import {
  getConstructorSeasonRecords,
  getConstructorStandings,
  getDriverSeasonRecords,
  getDriverStandings,
  getPerDriverRoundStats,
  getPerConstructorRoundStats,
  getDriverPointsByConstructor,
  type TeamPointsShare,
  getDriverCumulativePoints,
  buildSeasonRaceSummaries,
  buildSeasonHighlights,
  type DriverRoundStats,
  type DriverCumulativePoints,
  type SeasonRaceSummary,
  type SeasonHighlights,
  getLastRaceResult,
  getQualifyingPole,
  getRaceWinner,
  getRacesFromCalendar,
  type ConstructorSeasonRecord,
  type ConstructorStandingRow,
  type DriverSeasonRecord,
  type DriverStandingRow,
  type LastRaceRecap,
  type PoleInfo,
} from '@/lib/f1/mrdata';
import { buildSeasonHeadToHead, type TeamHeadToHead } from '@/lib/f1/headToHead';
import { readPublicJson } from '@/lib/data/fs';
import { isRefreshable, scheduleSnapshotRefresh } from '@/lib/data/snapshotRefresh';
import { expirePageSoon } from '@/lib/cache/pageCache';
import { scheduleReadTier } from '@/lib/observe/tier';

/** Ergast/Jolpica envelope — kept as opaque Json; UI consumes the shape directly. */
export type MrData = { MRData?: Record<string, unknown> } & Record<string, unknown>;

/** Season-level snapshot types (round IS NULL). */
type SeasonSnapshotType = Extract<
  SnapshotType,
  'calendar' | 'standings_drivers' | 'standings_constructors'
>;

/** Map a season snapshot type to its Jolpica path suffix (proxy fallback). */
const SEASON_TYPE_TO_PROXY: Record<SeasonSnapshotType, string> = {
  calendar: '', // {year}.json
  standings_drivers: 'driverStandings',
  standings_constructors: 'constructorStandings',
};

/** Map a season snapshot type to its static-file name under public/data/f1/{year}/. */
const SEASON_TYPE_TO_STATIC: Record<SeasonSnapshotType, string> = {
  calendar: 'calendar.json',
  standings_drivers: 'driverStandings.json',
  standings_constructors: 'constructorStandings.json',
};

interface DbSnapshotRow {
  data: Json;
  fetched_at: string;
}

function hasMrData(json: unknown): json is MrData {
  return Boolean(json && typeof json === 'object' && 'MRData' in (json as object));
}

/**
 * A stale row is served as-is (and refreshed in the background) while it is younger
 * than this. Beyond it the refresh path is presumed broken and the read goes live.
 */
export const MAX_SERVE_STALE_MS = 3 * 24 * 60 * 60 * 1000;

function canServeStale(fetchedAt: string, now: number = Date.now()): boolean {
  const t = Date.parse(fetchedAt);
  return Number.isFinite(t) && now - t <= MAX_SERVE_STALE_MS;
}

async function fetchDbSnapshotRow(
  season: number,
  type: SnapshotType,
  round: number | null,
): Promise<DbSnapshotRow | null> {
  try {
    const supabase = getSupabaseClient();
    let query = supabase
      .from('f1_snapshots')
      .select('data, fetched_at')
      .eq('season', season)
      .eq('type', type)
      .order('fetched_at', { ascending: false })
      .limit(1);

    if (round === null) {
      query = query.is('round', null);
    } else {
      query = query.eq('round', round);
    }

    const { result, durationMs } = await timed(async () => query.maybeSingle<DbSnapshotRow>());
    const op = `season=${season} round=${round ?? 'null'} type=${type}`;
    logSupabaseCall('f1_snapshots', op, durationMs);
    logSlowQuery('f1_snapshots', op, durationMs);

    if (!result.error && result.data?.data && hasMrData(result.data.data)) {
      return result.data;
    }
    if (result.error) await expirePageSoon();
  } catch (err) {
    logFallback('supabase f1_snapshots', 'static', (err as Error).message);
    await expirePageSoon();
  }
  return null;
}

/** Calendar races from DB only — breaks staleness recursion. */
async function fetchCalendarRacesFromDb(season: number): Promise<CalendarRace[]> {
  const row = await fetchDbSnapshotRow(season, 'calendar', null);
  if (!row) return [];
  return getRacesFromCalendar(row.data as MrData);
}

/**
 * Short-lived memo for staleness-check calendars. A single page render calls
 * fetchSeasonSnapshotTyped/fetchRoundSnapshot several times (standings, recap,
 * per-round results) and each used to re-query the calendar; sharing one
 * in-flight promise per season collapses that fan-out. The TTL only caches the
 * race schedule (dates), which is safe to hold for a minute.
 */
const STALENESS_RACES_TTL_MS = 60_000;
const stalenessRacesCache = new Map<
  number,
  { promise: Promise<CalendarRace[]>; expiresAt: number }
>();

/** Races for staleness checks: DB calendar → live proxy. */
async function getRacesForStaleness(season: number): Promise<CalendarRace[]> {
  const now = Date.now();
  const cached = stalenessRacesCache.get(season);
  if (cached && cached.expiresAt > now) return cached.promise;

  const promise = (async () => {
    const fromDb = await fetchCalendarRacesFromDb(season);
    if (fromDb.length > 0) return fromDb;

    const proxied = await fetchSiteJson<MrData>(`/api/f1-season?path=${season}`);
    return getRacesFromCalendar(proxied);
  })();

  stalenessRacesCache.set(season, { promise, expiresAt: now + STALENESS_RACES_TTL_MS });
  // An empty result (DB cold + proxy down) shouldn't be pinned for the full TTL.
  promise.then(
    (races) => {
      if (races.length === 0) stalenessRacesCache.delete(season);
    },
    () => stalenessRacesCache.delete(season),
  );
  return promise;
}

function isSeasonSnapshotStale(
  type: SeasonSnapshotType,
  fetchedAt: string,
  races: CalendarRace[],
): boolean {
  if (type === 'calendar') return isCalendarSnapshotStale(fetchedAt, races);
  return isStandingsSnapshotStale(fetchedAt, races);
}

/**
 * Content-validity guard (independent of time-based staleness).
 *
 * The F1DB seed can write a placeholder current-season snapshot whose rows are
 * structurally present but semantically empty — calendar races with a blank
 * `raceName`, or driver-standings rows with no `Constructors[]` block. Those
 * rows pass the freshness check (fetched_at is recent) yet render as "—" in the
 * UI. Treat such a snapshot as unusable so the read path falls through to live
 * Jolpica, which always carries the full shape.
 */
function isSeasonSnapshotContentInvalid(type: SeasonSnapshotType, data: MrData): boolean {
  if (type === 'calendar') {
    const races = getRacesFromCalendar(data);
    if (races.length === 0) return true;
    // Every race lacks a usable name → placeholder calendar.
    return races.every((r) => !(r.raceName ?? '').trim());
  }

  if (type === 'standings_drivers') {
    const list = (
      data.MRData as {
        StandingsTable?: {
          StandingsLists?: Array<{
            DriverStandings?: Array<{ Constructors?: Array<{ name?: string }> }>;
          }>;
        };
      }
    )?.StandingsTable?.StandingsLists?.[0]?.DriverStandings;
    if (!Array.isArray(list) || list.length === 0) return false;
    // No driver row carries a constructor name → team column would be all "—".
    return list.every((row) => !(row.Constructors?.[0]?.name ?? '').trim());
  }

  return false;
}

async function fetchLiveSeasonSnapshot(
  season: number,
  type: SeasonSnapshotType,
  reason: string,
): Promise<MrData | null> {
  logFallback('supabase f1_snapshots (stale)', '/api/f1-season (proxy)', reason);
  const suffix = SEASON_TYPE_TO_PROXY[type];
  const path = suffix ? `/api/f1-season?path=${season}/${suffix}` : `/api/f1-season?path=${season}`;
  const proxied = await fetchSiteJson<MrData>(path);
  return hasMrData(proxied) ? proxied : null;
}

async function fetchLiveRoundSnapshot(
  season: number,
  round: number,
  type: Extract<SnapshotType, 'results' | 'qualifying' | 'sprint' | 'pitstops'>,
  reason: string,
): Promise<MrData | null> {
  logFallback('supabase f1_snapshots (stale)', '/api/f1-season (proxy)', reason);
  const proxied = await fetchSiteJson<MrData>(`/api/f1-season?path=${season}/${round}/${type}`);
  return hasMrData(proxied) ? proxied : null;
}

/**
 * Fetch a season-level snapshot (round IS NULL) by canonical type.
 * DB (staleness-aware) → static → Jolpica proxy.
 */
export const fetchSeasonSnapshotTyped = cache(async function fetchSeasonSnapshotTyped(
  season: number,
  type: SeasonSnapshotType,
): Promise<MrData | null> {
  const row = await fetchDbSnapshotRow(season, type, null);

  if (row && hasMrData(row.data)) {
    if (season >= CURRENT_SEASON) {
      // Content-invalid placeholder (e.g. F1DB seed with empty raceName /
      // missing Constructors) → go live regardless of fetched_at age.
      if (isSeasonSnapshotContentInvalid(type, row.data as MrData)) {
        const live = await fetchLiveSeasonSnapshot(season, type, `${type} content-invalid`);
        if (live) {
          scheduleReadTier(3);
          return live;
        }
      }
      const races = await getRacesForStaleness(season);
      if (isSeasonSnapshotStale(type, row.fetched_at, races)) {
        if (canServeStale(row.fetched_at)) {
          // Stale-while-revalidate: serve now, refresh after the response.
          // Standings are not refreshable here (the cron owns leader-change pushes).
          if (isRefreshable(type)) {
            scheduleSnapshotRefresh({ season, type, round: null });
            await expirePageSoon();
          }
          return row.data as MrData;
        }
        const live = await fetchLiveSeasonSnapshot(season, type, `${type} stale`);
        if (live) {
          scheduleReadTier(3);
          return live;
        }
      }
    }
    return row.data as MrData;
  }

  // 2) static (build-time fallback)
  const staticJson = await readPublicJson<MrData>(
    `data/f1/${season}/${SEASON_TYPE_TO_STATIC[type]}`,
  );
  if (hasMrData(staticJson)) {
    scheduleReadTier(2);
    return staticJson;
  }

  // 3) Jolpica proxy — live seasons only (historical must be in DB)
  if (season >= CURRENT_SEASON) {
    const live = await fetchLiveSeasonSnapshot(season, type, 'db empty');
    if (live) scheduleReadTier(3);
    return live;
  }

  return null;
});

/**
 * Fetch a round-level snapshot (results / qualifying / sprint).
 * DB (staleness-aware) → static → Jolpica proxy (live only).
 */
export async function fetchRoundSnapshot(
  season: number,
  round: number,
  type: Extract<SnapshotType, 'results' | 'qualifying' | 'sprint' | 'pitstops'>,
): Promise<MrData | null> {
  const row = await fetchDbSnapshotRow(season, type, round);

  if (row && hasMrData(row.data)) {
    if (season >= CURRENT_SEASON) {
      const races = await getRacesForStaleness(season);
      if (isRoundSnapshotStale(type, round, row.fetched_at, races)) {
        if (canServeStale(row.fetched_at)) {
          scheduleSnapshotRefresh({ season, type, round });
          await expirePageSoon();
          return row.data as MrData;
        }
        const live = await fetchLiveRoundSnapshot(season, round, type, `${type} r${round} stale`);
        if (live) {
          scheduleReadTier(3);
          return live;
        }
      }
    }
    return row.data as MrData;
  }

  // 2) static
  const staticJson = await readPublicJson<MrData>(
    `data/f1/${season}/rounds/${round}/${type}.json`,
  );
  if (hasMrData(staticJson)) {
    scheduleReadTier(2);
    return staticJson;
  }

  // 3) Jolpica proxy — live only
  if (season >= CURRENT_SEASON) {
    const live = await fetchLiveRoundSnapshot(season, round, type, 'db empty');
    if (live) scheduleReadTier(3);
    return live;
  }

  return null;
}

export interface OnThisDayEntry {
  season: number;
  raceName: string;
  winnerName: string;
  winnerConstructor: string;
  circuitId: string | null;
  /** Jolpica ids of the winner (lowercase) — media keys for the card image. */
  winnerDriverId: string | null;
  winnerConstructorId: string | null;
  p2Name: string | null;
  p3Name: string | null;
}

/** Races on this calendar day (MM-DD) across all seasons with results snapshots. */
export const getOnThisDay = cache(async function getOnThisDay(): Promise<OnThisDayEntry[]> {
  const now = new Date();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  const day = String(now.getUTCDate()).padStart(2, '0');
  const todayMd = `${month}-${day}`;
  // Full ISO prefix we can match against: YYYY-MM-DD, e.g. "2023-05-28"
  // We filter at the Postgres level using a json operator so we never load
  // all result blobs into memory — only rows whose race date MM-DD matches.
  // The pattern '%-MM-DD' is matched with LIKE on the text extracted by ->>.
  // Limit to 80 rows (one per round × ~24 seasons max) as a hard OOM guard.
  const datePattern = `%-${todayMd}`;

  try {
    const supabase = getSupabaseClient();
    // Use a Postgres text filter on the nested JSON race date so the database
    // does the heavy lifting: only rows matching today's MM-DD are transferred.
    // data->'MRData'->'RaceTable'->'Races'->0->>'date'  LIKE '%-MM-DD'
    const { data, error } = await supabase
      .from('f1_snapshots')
      .select('season, data')
      .eq('type', 'results')
      .like("data->MRData->RaceTable->Races->0->>date", datePattern)
      .limit(80)
      .returns<Array<{ season: number; data: Json }>>();

    if (error || !data?.length) return [];

    const entries: OnThisDayEntry[] = [];
    for (const row of data) {
      if (!hasMrData(row.data)) continue;
      const raceTable = (row.data as MrData).MRData?.RaceTable as
        | {
            raceName?: string;
            Races?: Array<{
              date?: string;
              raceName?: string;
              Circuit?: { circuitId?: string; circuitName?: string };
              Results?: Array<{
                position?: string;
                Driver?: { driverId?: string; givenName?: string; familyName?: string };
                Constructor?: { constructorId?: string };
              }>;
            }>;
          }
        | undefined;
      const first = raceTable?.Races?.[0];
      // Double-check in JS (Postgres LIKE is not exact for month-only mis-matches).
      if (!first?.date || first.date.slice(5) !== todayMd) continue;

      const winner = getRaceWinner(row.data as MrData);
      if (!winner) continue;

      const winnerRow = first.Results?.find((x) => x.position === '1') ?? first.Results?.[0];
      const nameAt = (pos: string) => {
        const r = first.Results?.find((x) => x.position === pos);
        if (!r) return null;
        const given = r.Driver?.givenName ?? '';
        const family = r.Driver?.familyName ?? '';
        const full = `${given} ${family}`.trim();
        return full || null;
      };

      const circuitLabel = first.Circuit?.circuitId
        ? first.Circuit.circuitId.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
        : null;
      const raceName =
        [first.raceName, raceTable?.raceName, first.Circuit?.circuitName, circuitLabel]
          .find((s) => s?.trim())
          ?.trim() ?? 'Grand Prix';

      entries.push({
        season: row.season,
        raceName,
        winnerName: winner.driverName,
        winnerConstructor: winner.constructorName,
        circuitId: first.Circuit?.circuitId ?? null,
        winnerDriverId: winnerRow?.Driver?.driverId?.toLowerCase() ?? null,
        winnerConstructorId: winnerRow?.Constructor?.constructorId?.toLowerCase() ?? null,
        p2Name: nameAt('2'),
        p3Name: nameAt('3'),
      });
    }

    return entries.sort((a, b) => b.season - a.season);
  } catch (err) {
    logFallback('getOnThisDay', 'empty', (err as Error).message);
    return [];
  }
});

export interface RoundResultSnapshot {
  round: number;
  data: MrData;
}

/**
 * Batch fetch of `results` snapshots for every finished round on the calendar.
 *
 * Old pattern: N parallel fetchRoundSnapshot calls → N Supabase round-trips.
 * New pattern:
 *   1. Single .in('round', finishedRounds) query → all available rows in one trip.
 *   2. For rounds missing from the batch result (not yet ingested / stale) we
 *      fall back to the existing per-round fetchRoundSnapshot path (which also
 *      handles staleness checks and the static/Jolpica fallback chain).
 *
 * Return type is identical: RoundResultSnapshot[] ordered by round.
 */
export function fetchAllRoundResults(
  season: number,
  races: CalendarRace[],
): Promise<RoundResultSnapshot[]> {
  return fetchFinishedRoundSnapshots(season, races, 'results');
}

/** Batch `qualifying` snapshots for every finished round (teammate H2H). */
export function fetchAllRoundQualifying(
  season: number,
  races: CalendarRace[],
): Promise<RoundResultSnapshot[]> {
  return fetchFinishedRoundSnapshots(season, races, 'qualifying');
}

/**
 * Batch `sprint` snapshots. The single DB query covers every finished round
 * (historical F1DB calendars carry no Sprint slot, so the calendar cannot tell
 * which rounds had one); the per-round live fallback is only attempted for
 * rounds whose calendar entry has a Sprint session, so conventional weekends
 * never trigger a proxy call.
 */
export function fetchAllRoundSprints(
  season: number,
  races: CalendarRace[],
): Promise<RoundResultSnapshot[]> {
  return fetchFinishedRoundSnapshots(season, races, 'sprint', (race) => Boolean(race.Sprint));
}

async function fetchFinishedRoundSnapshots(
  season: number,
  races: CalendarRace[],
  type: Extract<SnapshotType, 'results' | 'qualifying' | 'sprint'>,
  /** Rounds allowed to fall back to the per-round chain (staleness + static + proxy) when absent from the batch. */
  fallbackFor: (race: CalendarRace) => boolean = () => true,
): Promise<RoundResultSnapshot[]> {
  const finishedRaces = races.filter((r) => isRaceDone(r));
  if (finishedRaces.length === 0) return [];
  const fallbackRounds = new Set(
    finishedRaces.filter(fallbackFor).map((r) => Number(r.round)),
  );

  const finishedRounds = finishedRaces
    .map((r) => Number(r.round))
    .filter((n) => Number.isFinite(n) && n > 0);

  // ── 1) Batch DB query ────────────────────────────────────────────────────
  const batchMap = new Map<number, MrData>();
  try {
    const supabase = getSupabaseClient();
    const { data: batchRows, error } = await supabase
      .from('f1_snapshots')
      .select('round, data, fetched_at')
      .eq('season', season)
      .eq('type', type)
      .in('round', finishedRounds)
      .returns<Array<{ round: number; data: Json; fetched_at: string }>>();

    const op = `season=${season} type=${type} in(round,[${finishedRounds.join(',')}])`;
    if (!error && batchRows) {
      logSupabaseCall('f1_snapshots', op, 0); // timing not available for batch
      for (const row of batchRows) {
        if (hasMrData(row.data)) {
          batchMap.set(row.round, row.data as MrData);
        }
      }
    } else if (error) {
      logFallback('f1_snapshots batch', 'per-round fallback', error.message);
      await expirePageSoon();
    }
  } catch (err) {
    logFallback('f1_snapshots batch', 'per-round fallback', (err as Error).message);
    await expirePageSoon();
    // batchMap stays empty → every round falls through to the per-round path below
  }

  // ── 2) Per-round fallback for missing / stale rounds ─────────────────────
  // Rounds absent from the batch (not ingested yet, or excluded due to bad
  // data) are fetched via the full fetchRoundSnapshot path, which handles
  // staleness, static-file fallback, and the Jolpica proxy.
  const results = await Promise.all(
    finishedRounds.map(async (round): Promise<RoundResultSnapshot | null> => {
      const cached = batchMap.get(round);
      if (cached) return { round, data: cached };
      if (!fallbackRounds.has(round)) return null;

      // Not in batch → use the full fallback chain (staleness + static + proxy)
      const data = await fetchRoundSnapshot(season, round, type);
      return data ? { round, data } : null;
    }),
  );

  return results
    .filter((s): s is RoundResultSnapshot => s !== null)
    .sort((a, b) => a.round - b.round);
}

export interface SeasonData {
  year: number;
  standings: DriverStandingRow[];
  constructors: ConstructorStandingRow[];
  races: CalendarRace[];
  recap: LastRaceRecap | null;
  pole: PoleInfo | null;
  driverRecords: DriverSeasonRecord[];
  constructorRecords: ConstructorSeasonRecord[];
  /** Race card key (`round` or `raceName`) closest to today for calendar centering. */
  nearestRaceKey: string | null;
  /** Per-driver wins/podiums from finished rounds (keyed by driver name). */
  driverStats: Record<string, DriverRoundStats>;
  /** Per-constructor wins/podiums from finished rounds (keyed by constructor name). */
  constructorStats?: Record<string, DriverRoundStats>;
  /** Top-5 drivers' cumulative points per round — for evolution chart. */
  evolutionSeries: DriverCumulativePoints[];
  /** Per-round summaries for the season race strip. */
  raceSummaries: SeasonRaceSummary[];
  /** Season micro-stats for highlight bento tiles. */
  highlights: SeasonHighlights;
}

function nearestRaceKeyFromCalendar(races: CalendarRace[], nowMs: number): string | null {
  let key: string | null = null;
  let nearestDist = Infinity;
  for (const race of races) {
    const ms = race.date ? Date.parse(`${race.date}T00:00:00Z`) : NaN;
    if (!Number.isFinite(ms)) continue;
    const dist = Math.abs(ms - nowMs);
    if (dist < nearestDist) {
      nearestDist = dist;
      key = String(race.round ?? race.raceName);
    }
  }
  return key;
}

/**
 * Full season bundle for the archive explorer and API route.
 * Wrapped in React's `cache()` so multiple calls for the same year within one
 * request/render pass (e.g. getDriverProfile + getDriverSeasons + getDriverCareer)
 * share a single underlying fetch instead of re-querying Supabase 3x.
 */
export const getSeasonData = cache(async function getSeasonData(year: number): Promise<SeasonData> {
  const [calendarData, driverData, constructorData] = await Promise.all([
    fetchSeasonSnapshotTyped(year, 'calendar'),
    fetchSeasonSnapshotTyped(year, 'standings_drivers'),
    fetchSeasonSnapshotTyped(year, 'standings_constructors'),
  ]);

  const races = getRacesFromCalendar(calendarData);
  const standings = enrichStandingsFromHistory(year, getDriverStandings(driverData));
  const constructors = enrichConstructorsFromHistory(year, getConstructorStandings(constructorData));

  const lastRace = getLastFinishedRace(races);
  const lastRound = lastRace?.round != null ? Number(lastRace.round) : null;

  const [resultsData, qualiData, allRoundResults, allRoundSprints] = await Promise.all([
    lastRound != null
      ? fetchRoundSnapshot(year, lastRound, 'results')
      : Promise.resolve(null),
    lastRound != null
      ? fetchRoundSnapshot(year, lastRound, 'qualifying')
      : Promise.resolve(null),
    fetchAllRoundResults(year, races),
    fetchAllRoundSprints(year, races),
  ]);

  const recap = getLastRaceResult(resultsData);
  const pole = getQualifyingPole(qualiData);
  const roundData = allRoundResults.map((r) => r.data);

  return {
    year,
    standings,
    constructors,
    races,
    recap,
    pole,
    driverRecords: getDriverSeasonRecords(standings, roundData),
    constructorRecords: getConstructorSeasonRecords(constructors, roundData),
    nearestRaceKey: nearestRaceKeyFromCalendar(races, Date.now()),
    driverStats: getPerDriverRoundStats(roundData),
    constructorStats: getPerConstructorRoundStats(roundData),
    evolutionSeries: getDriverCumulativePoints(roundData, 5, {
      season: year,
      sprintResults: allRoundSprints.map((s) => s.data),
    }),
    raceSummaries: buildSeasonRaceSummaries(races, allRoundResults, (r) => isRaceDone(r)),
    highlights: buildSeasonHighlights(roundData),
  };
});

/**
 * Teammate qualifying/race head-to-head for a season, keyed by `constructorId`
 * (see lib/f1/headToHead.ts for the counting rules). Two batch queries and no
 * upstream call; kept out of `getSeasonData` so only the pages that render it
 * (grid) pay for it. Empty object when the season has no finished rounds.
 */
export const getSeasonHeadToHead = cache(async function getSeasonHeadToHead(
  year: number,
): Promise<Record<string, TeamHeadToHead>> {
  const calendar = await fetchSeasonSnapshotTyped(year, 'calendar');
  const races = getRacesFromCalendar(calendar);
  const [qualifying, results] = await Promise.all([
    fetchAllRoundQualifying(year, races),
    fetchAllRoundResults(year, races),
  ]);
  return buildSeasonHeadToHead(qualifying, results);
});

/** Points per driver per constructor for a season (race + sprint), for drivers who changed seats. */
export const getSeasonDriverTeamPoints = cache(async function getSeasonDriverTeamPoints(
  year: number,
): Promise<Record<string, TeamPointsShare[]>> {
  const calendar = await fetchSeasonSnapshotTyped(year, 'calendar');
  const races = getRacesFromCalendar(calendar);
  const [results, sprints] = await Promise.all([fetchAllRoundResults(year, races), fetchAllRoundSprints(year, races)]);
  return getDriverPointsByConstructor([...results, ...sprints].map((r) => r.data));
});

export { F1_SEASON_MIN };

export type { Json };
