import { expirePageSoon, setPageCache } from '@/lib/cache/pageCache';
import { circuitIconSrc } from '@/lib/assets/f1-icons';
import { fetchAllRoundResults, fetchRoundSnapshot, fetchSeasonSnapshotTyped } from '@/lib/data/f1';
import { logSupabaseCall, timed } from '@/lib/data/logger';
import {
  findRaceByCircuitId,
  getCircuitIdsFromRaces,
  getLastRaceResult,
  getRaceWinner,
  getRacesFromCalendar,
  type CircuitWinnerEntry,
  type LastRaceRecap,
} from '@/lib/f1/mrdata';
import { CURRENT_SEASON, isRaceDone, raceStartMs, type CalendarRace } from '@/lib/f1Calendar';
import { getSupabaseClient } from '@/lib/supabase';
import type { Json } from '@/types/database';

const WINNER_HISTORY_SEASONS = 5;

export interface CircuitCard {
  circuitId: string;
  circuitName: string;
  country: string;
  round: string;
  date: string;
  svgSrc: string | null;
  done: boolean;
}

export interface CircuitEditorial {
  lapLengthKm: string | null;
  drsZones: string | null;
}

export interface CircuitDetail {
  circuitId: string;
  circuitName: string;
  country: string;
  locality: string;
  round: string;
  date: string;
  raceName: string;
  svgSrc: string | null;
  laps: string | null;
  editorial: CircuitEditorial;
  winners: CircuitWinnerEntry[];
  /** Rounds in the current calendar. */
  totalRounds: number;
  /** Race start (ms) from the calendar, for the countdown. */
  startMs: number | null;
  /** done = raced this season; next = the first race not yet run; upcoming = later. */
  status: 'done' | 'next' | 'upcoming';
}

export interface CircuitWeather {
  /** Air temperature in °C. */
  temperatureC: number;
  /** Apparent ("feels like") temperature in °C. */
  apparentC: number | null;
  /** Wind speed in km/h. */
  windKmh: number | null;
  /** WMO weather interpretation code (0 = clear … 95+ = thunderstorm). */
  weatherCode: number;
  /** Human-readable summary derived from the WMO code. */
  summary: string;
  /** Whether it is currently day (1) or night (0) at the circuit. */
  isDay: boolean;
}

// Minimal WMO weather-code → label map (Open-Meteo current.weather_code).
const WMO_SUMMARY: Record<number, string> = {
  0: 'Clear sky',
  1: 'Mainly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Fog',
  48: 'Rime fog',
  51: 'Light drizzle',
  53: 'Drizzle',
  55: 'Heavy drizzle',
  56: 'Freezing drizzle',
  57: 'Freezing drizzle',
  61: 'Light rain',
  63: 'Rain',
  65: 'Heavy rain',
  66: 'Freezing rain',
  67: 'Freezing rain',
  71: 'Light snow',
  73: 'Snow',
  75: 'Heavy snow',
  77: 'Snow grains',
  80: 'Rain showers',
  81: 'Rain showers',
  82: 'Violent rain showers',
  85: 'Snow showers',
  86: 'Snow showers',
  95: 'Thunderstorm',
  96: 'Thunderstorm w/ hail',
  99: 'Thunderstorm w/ hail',
};

/**
 * Live fetch from Open-Meteo (no API key). Used ONLY by the sync-f1 cron to
 * populate `circuit_weather` — page requests never call this directly (that
 * would mean every visitor triggers an outbound fetch; see project rule on
 * DB-backed reads). Returns null on any failure so the cron step degrades
 * gracefully rather than failing the whole sync run.
 */
export async function fetchLiveCircuitWeather(
  lat: number | undefined | null,
  lon: number | undefined | null,
): Promise<CircuitWeather | null> {
  if (lat == null || lon == null || !Number.isFinite(lat) || !Number.isFinite(lon)) {
    return null;
  }

  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&current=temperature_2m,apparent_temperature,wind_speed_10m,weather_code,is_day`;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);
    if (!res.ok) return null;

    const json = (await res.json()) as {
      current?: {
        temperature_2m?: number;
        apparent_temperature?: number;
        wind_speed_10m?: number;
        weather_code?: number;
        is_day?: number;
      };
    };
    const c = json.current;
    if (!c || typeof c.temperature_2m !== 'number') return null;

    const code = typeof c.weather_code === 'number' ? c.weather_code : 0;
    return {
      temperatureC: Math.round(c.temperature_2m),
      apparentC:
        typeof c.apparent_temperature === 'number' ? Math.round(c.apparent_temperature) : null,
      windKmh: typeof c.wind_speed_10m === 'number' ? Math.round(c.wind_speed_10m) : null,
      weatherCode: code,
      summary: WMO_SUMMARY[code] ?? 'Unknown',
      isDay: c.is_day !== 0,
    };
  } catch {
    return null;
  }
}

/** "Current" weather on a page is at most this old. */
const WEATHER_MAX_AGE_S = 3600;

/**
 * DB-backed weather read for a circuit — pages read from here, never from
 * Open-Meteo directly (avoids every visitor triggering an outbound fetch).
 * A row only exists for the upcoming/current race weekend's circuit; the
 * sync-f1 cron writes it and deletes it once that race has finished, so
 * there is never a "yesterday's weather" row to accidentally serve.
 */
export async function getCircuitWeather(circuitId: string): Promise<CircuitWeather | null> {
  try {
    const supabase = getSupabaseClient();
    const { result, durationMs } = await timed(async () =>
      supabase
        .from('circuit_weather')
        .select('data')
        .eq('circuit_id', circuitId)
        .order('fetched_at', { ascending: false })
        .limit(1)
        .maybeSingle<{ data: Json }>(),
    );
    logSupabaseCall('circuit_weather', `circuit_id=${circuitId}`, durationMs);
    if (result.error) await expirePageSoon();
    if (result.error || !result.data?.data) return null;
    await setPageCache({ maxAge: WEATHER_MAX_AGE_S });
    return result.data.data as unknown as CircuitWeather;
  } catch {
    await expirePageSoon();
    return null;
  }
}

export async function getCurrentSeasonRaces(): Promise<CalendarRace[]> {
  const calendarData = await fetchSeasonSnapshotTyped(CURRENT_SEASON, 'calendar');
  return getRacesFromCalendar(calendarData);
}

export function raceToCircuitCard(race: CalendarRace): CircuitCard | null {
  const circuitId = race.Circuit?.circuitId?.trim();
  if (!circuitId) return null;

  return {
    circuitId,
    circuitName: race.Circuit?.circuitName ?? race.raceName ?? circuitId,
    country: race.Circuit?.Location?.country ?? '—',
    round: String(race.round ?? '—'),
    date: race.date ?? '—',
    svgSrc: circuitIconSrc(circuitId),
    done: isRaceDone(race),
  };
}

export interface CircuitCounts {
  all: number;
  upcoming: number;
  done: number;
  countries: number;
}

/** Tab and header counts over the whole calendar, the featured next race included. */
export function circuitCounts(cards: Pick<CircuitCard, 'done' | 'country'>[]): CircuitCounts {
  const done = cards.filter((c) => c.done).length;
  const countries = new Set(cards.map((c) => c.country).filter((c) => c && c !== '—'));
  return { all: cards.length, upcoming: cards.length - done, done, countries: countries.size };
}

export async function getCurrentSeasonCircuitCards(): Promise<CircuitCard[]> {
  const races = await getCurrentSeasonRaces();
  return races
    .map(raceToCircuitCard)
    .filter((card): card is CircuitCard => card !== null);
}

export async function getCircuitIdsForSitemap(): Promise<string[]> {
  const races = await getCurrentSeasonRaces();
  return getCircuitIdsFromRaces(races);
}

export async function getCircuitEditorial(circuitId: string): Promise<CircuitEditorial> {
  const empty: CircuitEditorial = { lapLengthKm: null, drsZones: null };
  try {
    const supabase = getSupabaseClient();
    const { result, durationMs } = await timed(async () =>
      supabase
        .from('circuits')
        .select('data')
        .eq('id', circuitId)
        .maybeSingle<{ data: Json }>(),
    );
    logSupabaseCall('circuits', `id=${circuitId}`, durationMs);
    if (result.error) await expirePageSoon();
    if (result.error || !result.data?.data || typeof result.data.data !== 'object') {
      return empty;
    }
    const data = result.data.data as Record<string, unknown>;
    const lapLength = data.lap_length_km ?? data.lapLengthKm;
    const drs = data.drs_zones ?? data.drsZones;
    return {
      lapLengthKm: lapLength != null ? String(lapLength) : null,
      drsZones: drs != null ? String(drs) : null,
    };
  } catch {
    await expirePageSoon();
    return empty;
  }
}

async function getWinnerForSeason(
  circuitId: string,
  season: number,
): Promise<CircuitWinnerEntry | null> {
  const calendarData = await fetchSeasonSnapshotTyped(season, 'calendar');
  const races = getRacesFromCalendar(calendarData);
  const race = findRaceByCircuitId(races, circuitId);
  if (!race?.round) return null;

  const round = Number(race.round);
  if (!Number.isFinite(round)) return null;

  const resultsData = await fetchRoundSnapshot(season, round, 'results');
  const winner = getRaceWinner(resultsData);
  if (!winner) return null;

  return {
    season,
    raceName: race.raceName ?? 'Grand Prix',
    driverName: winner.driverName,
    constructorName: winner.constructorName,
  };
}

export async function getCircuitWinners(
  circuitId: string,
  fromSeason = CURRENT_SEASON - WINNER_HISTORY_SEASONS + 1,
  toSeason = CURRENT_SEASON,
): Promise<CircuitWinnerEntry[]> {
  const seasons = Array.from(
    { length: toSeason - fromSeason + 1 },
    (_, i) => fromSeason + i,
  ).reverse();

  const entries = await Promise.all(
    seasons.map((season) => getWinnerForSeason(circuitId, season)),
  );

  return entries.filter((e): e is CircuitWinnerEntry => e !== null);
}

/** One finished round's podium recap, for the "Results" scroll panel on the circuit detail page. */
export type SeasonRoundResult = LastRaceRecap;

/**
 * All finished rounds of the current season as podium recaps, newest first —
 * powers the circuit detail page's "Results" panel (replaces the old Driver
 * Standings sidebar, which duplicated /season and had no circuit relevance).
 */
export async function getCurrentSeasonResults(): Promise<SeasonRoundResult[]> {
  const races = await getCurrentSeasonRaces();
  const roundSnapshots = await fetchAllRoundResults(CURRENT_SEASON, races);
  return roundSnapshots
    .map((s) => getLastRaceResult(s.data))
    .filter((r): r is LastRaceRecap => r !== null)
    .sort((a, b) => Number(b.round) - Number(a.round));
}

export async function getCircuitDetail(circuitId: string): Promise<CircuitDetail | null> {
  const races = await getCurrentSeasonRaces();
  const race = findRaceByCircuitId(races, circuitId);
  if (!race) return null;

  const round = race.round != null ? Number(race.round) : null;
  const [resultsData, editorial, winners] = await Promise.all([
    round != null && Number.isFinite(round)
      ? fetchRoundSnapshot(CURRENT_SEASON, round, 'results')
      : Promise.resolve(null),
    getCircuitEditorial(circuitId),
    getCircuitWinners(circuitId),
  ]);

  const winner = getRaceWinner(resultsData);
  const done = isRaceDone(race);
  const next = races.find((r) => !isRaceDone(r));

  return {
    circuitId,
    circuitName: race.Circuit?.circuitName ?? race.raceName ?? circuitId,
    country: race.Circuit?.Location?.country ?? '—',
    locality: race.Circuit?.Location?.locality ?? '—',
    round: String(race.round ?? '—'),
    date: race.date ?? '—',
    raceName: race.raceName ?? 'Grand Prix',
    svgSrc: circuitIconSrc(circuitId),
    laps: winner?.laps ?? null,
    editorial,
    winners,
    totalRounds: races.length,
    startMs: raceStartMs(race),
    status: done ? 'done' : next === race ? 'next' : 'upcoming',
  };
}

/**
 * Index of the next upcoming race in the card list (first with `done === false`).
 * Used to pull that race into the page hero instead of an oversized grid cell.
 */
export function nextCircuitIndex(cards: Pick<CircuitCard, 'done'>[]): number {
  return cards.findIndex((c) => !c.done);
}

export interface CircuitLocation {
  lat: number;
  lon: number;
  locality?: string;
  country?: string;
}

/** Parse the Jolpica/Ergast `Circuit.Location` (string lat/long) into numbers; null if unusable. */
export function circuitLocationFromCalendar(
  circuit: { Location?: { lat?: string; long?: string; locality?: string; country?: string } } | undefined | null,
): CircuitLocation | null {
  const loc = circuit?.Location;
  const lat = Number(loc?.lat);
  const lon = Number(loc?.long);
  if (!loc || loc.lat == null || loc.long == null || !Number.isFinite(lat) || !Number.isFinite(lon)) {
    return null;
  }
  return { lat, lon, locality: loc.locality, country: loc.country };
}

/**
 * Look up an IANA time zone (e.g. "Asia/Kuala_Lumpur") from coordinates.
 * Open-Meteo's `timezone=auto` resolves it — free, keyless, and works for any
 * circuit added to the calendar in the future. Used ONLY by the sync-f1 cron.
 * Returns null on any failure.
 */
export async function fetchTimeZoneForCoords(lat: number, lon: number): Promise<string | null> {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    const res = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&timezone=auto&forecast_days=1&current=temperature_2m`,
      { signal: controller.signal },
    );
    clearTimeout(timeout);
    if (!res.ok) return null;
    const json = (await res.json()) as { timezone?: string };
    return typeof json.timezone === 'string' && json.timezone ? json.timezone : null;
  } catch {
    return null;
  }
}

/** DB-backed circuit location (written by sync-f1 into circuits.data.location). */
export async function getCircuitLocation(
  circuitId: string,
): Promise<(CircuitLocation & { timeZone?: string }) | null> {
  try {
    const supabase = getSupabaseClient();
    const { result, durationMs } = await timed(async () =>
      supabase.from('circuits').select('data').eq('id', circuitId).maybeSingle<{ data: Json }>(),
    );
    logSupabaseCall('circuits', `location id=${circuitId}`, durationMs);
    const data = result.data?.data;
    if (result.error) await expirePageSoon();
    if (result.error || !data || typeof data !== 'object' || Array.isArray(data)) return null;
    const loc = (data as Record<string, unknown>).location as
      | (CircuitLocation & { timeZone?: string })
      | undefined;
    return loc && Number.isFinite(loc.lat) && Number.isFinite(loc.lon) ? loc : null;
  } catch {
    await expirePageSoon();
    return null;
  }
}
