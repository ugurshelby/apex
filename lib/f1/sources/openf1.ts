/**
 * OpenF1 adapter — team_radio audio moments and the
 * home-page live tracker (/api/live-timing).
 *
 * OpenF1 API: https://api.openf1.org/v1
 * - Historical data needs no auth. While a live session runs, OpenF1 answers
 *   401 to every unauthenticated request (past sessions included) — surfaced
 *   as OpenF1RestrictedError so callers can degrade instead of failing.
 * - Optional auth: when OPENF1_USERNAME and OPENF1_PASSWORD are set
 *   (server env only, never sent to the browser), a bearer token is fetched
 *   from POST /token (form fields `username`, `password`; `expires_in` 3600 s,
 *   https://openf1.org/auth.html), kept in memory until shortly before expiry
 *   and refreshed once on a 401. Without them the adapter behaves as before.
 * - Rate limit: 3 req/s, 30 req/min.
 *
 * This adapter enforces a per-instance token bucket: at most 3 concurrent
 * requests with a 350 ms inter-request floor so we never exceed 3/s.
 *
 * Returns raw team_radio rows which sync-radio maps to `radio_moments` inserts.
 */

import { parseOpenF1Credentials } from '@/lib/env';
import { observe, type UpstreamOutcome } from '@/lib/observe/upstream';
import { OpenF1RestrictedError } from './openf1Errors';

const OPENF1_BASE = 'https://api.openf1.org/v1';
const OPENF1_TOKEN_URL = 'https://api.openf1.org/token';
/** Refresh this long before the token's stated expiry. */
const TOKEN_EXPIRY_MARGIN_MS = 5 * 60 * 1000;

// Rate-limit: 3 req/s strict, 30 req/min advisory.
// Floor: one request per 350 ms ≈ 2.86 req/s — comfortably under the cap.
const INTER_REQUEST_FLOOR_MS = 350;
const REQUEST_TIMEOUT_MS = 10_000;
const LIVE_REQUEST_TIMEOUT_MS = 4_000;
const TOKEN_TIMEOUT_MS = 4_000;
const MAX_TOKEN_LIFETIME_S = 86_400;
const MAX_RETRIES = 4;
const TOKEN_INVALID_CHARS = /[\s\u0000-\u001f\u007f]/;

let _nextSlotAt = 0;

async function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function openf1Credentials(): { username: string; password: string } | null {
  return parseOpenF1Credentials(process.env);
}

let _token: { value: string; expiresAt: number } | null = null;
let _tokenInflight: Promise<string | null> | null = null;

/**
 * Bearer token for OpenF1, or null when no credentials are configured or the
 * token endpoint fails (callers then fall back to unauthenticated requests).
 * Passing `forceOrFailedToken` as the rejected token string avoids redundant
 * refreshes when a concurrent request already obtained a newer token.
 * Never logs the credentials or the token.
 */
export async function getOpenF1Token(
  forceOrFailedToken: boolean | string = false,
): Promise<string | null> {
  const creds = openf1Credentials();
  if (!creds) return null;
  const now = Date.now();
  if (typeof forceOrFailedToken === 'string') {
    if (_token && _token.value !== forceOrFailedToken && now < _token.expiresAt) {
      return _token.value;
    }
  } else if (!forceOrFailedToken && _token && now < _token.expiresAt) {
    return _token.value;
  }
  if (_tokenInflight) return _tokenInflight;

  _tokenInflight = (async () => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      ctrl.abort();
    }, TOKEN_TIMEOUT_MS);
    try {
      const res = await fetch(OPENF1_TOKEN_URL, {
        method: 'POST',
        signal: ctrl.signal,
        cache: 'no-store',
        redirect: 'error',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: new URLSearchParams({ username: creds.username, password: creds.password }).toString(),
      });
      if (!res.ok) {
        void res.body?.cancel();
        console.warn(`  openf1 token request failed (${String(res.status)})`);
        _token = null;
        return null;
      }
      const json = (await res.json()) as { access_token?: unknown; expires_in?: string | number };
      if (
        typeof json.access_token !== 'string' ||
        json.access_token.length === 0 ||
        TOKEN_INVALID_CHARS.test(json.access_token)
      ) {
        _token = null;
        return null;
      }
      const rawSec = Number(json.expires_in);
      const boundedSec = Number.isFinite(rawSec) && rawSec > 0 ? Math.min(rawSec, MAX_TOKEN_LIFETIME_S) : 3600;
      const lifetimeMs = boundedSec * 1000;
      _token = { value: json.access_token, expiresAt: Date.now() + Math.max(60_000, lifetimeMs - TOKEN_EXPIRY_MARGIN_MS) };
      return _token.value;
    } catch {
      console.warn('  openf1 token request failed (network)');
      return null;
    } finally {
      clearTimeout(timer);
      _tokenInflight = null;
    }
  })();
  return _tokenInflight;
}

async function openf1Fetch<T>(
  path: string,
  params?: Record<string, string | number>,
  comparisons?: ReadonlyArray<{ field: 'date' | 'date_start'; op: '>' | '>=' | '<='; value: string }>,
  options?: { maxRetries?: number; timeoutMs?: number },
): Promise<T[]> {
  const cleanPath = path.replace(/^\//, '');
  const parts: string[] = [];
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
    }
  }
  if (comparisons) {
    for (const cmp of comparisons) {
      parts.push(`${cmp.field}${cmp.op}${encodeURIComponent(cmp.value)}`);
    }
  }
  const urlString = `${OPENF1_BASE}/${cleanPath}${parts.length > 0 ? `?${parts.join('&')}` : ''}`;

  let token = await getOpenF1Token();
  let refreshedAfter401 = false;
  let lastStatus = 0;
  const maxRetries = options?.maxRetries ?? MAX_RETRIES;
  const timeoutMs = options?.timeoutMs ?? REQUEST_TIMEOUT_MS;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    // Synchronously reserve the next rate-limit slot before awaiting so concurrent calls serialize cleanly.
    const now = Date.now();
    const slot = Math.max(now, _nextSlotAt);
    _nextSlotAt = slot + INTER_REQUEST_FLOOR_MS;
    if (slot > now) await sleep(slot - now);

    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      ctrl.abort();
    }, timeoutMs);

    const attemptStart = Date.now();
    let observed = false;
    const recordAttempt = (outcome: UpstreamOutcome) => {
      if (!observed) {
        observed = true;
        observe('openf1', Date.now() - attemptStart, outcome);
      }
    };

    try {
      const res = await fetch(urlString, {
        signal: ctrl.signal,
        cache: 'no-store',
        redirect: 'error',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'apex-f1/1.0',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });

      lastStatus = res.status;
      if (res.status === 404) {
        void res.body?.cancel();
        recordAttempt('ok');
        return [];
      }

      if (res.status === 401) {
        void res.body?.cancel();
        recordAttempt('http_error');
        // A stale token gets one refresh; otherwise clear only if unchanged and surface OpenF1's lock.
        if (token && !refreshedAfter401) {
          refreshedAfter401 = true;
          const nextToken = await getOpenF1Token(token);
          if (nextToken) {
            token = nextToken;
            attempt = Math.max(-1, attempt - 1);
            continue;
          }
        }
        if (token && _token?.value === token) {
          _token = null;
        }
        throw new OpenF1RestrictedError(path);
      }

      if (res.status === 429 || res.status >= 500) {
        void res.body?.cancel();
        recordAttempt('http_error');
        if (attempt === maxRetries) {
          const err = new Error(`OpenF1 ${String(res.status)} for ${path}`) as Error & { status?: number };
          err.status = res.status;
          throw err;
        }
        const backoff = 1_000 * 2 ** attempt;
        console.warn(`  openf1 retry ${path} (${String(res.status)}) in ${String(backoff)}ms`);
        await sleep(backoff);
        continue;
      }

      if (!res.ok) {
        void res.body?.cancel();
        recordAttempt('http_error');
        const err = new Error(`OpenF1 ${String(res.status)} for ${path}`) as Error & {
          status?: number;
          nonRetryable?: boolean;
        };
        err.status = res.status;
        err.nonRetryable = res.status >= 400 && res.status < 500;
        throw err;
      }

      let body: unknown;
      try {
        body = await res.json();
      } catch (parseErr) {
        recordAttempt('invalid');
        throw parseErr;
      }
      if (!Array.isArray(body)) {
        recordAttempt('invalid');
        return [];
      }
      recordAttempt('ok');
      return body as T[];
    } catch (err) {
      recordAttempt(ctrl.signal.aborted ? 'timeout' : 'http_error');
      if (err instanceof OpenF1RestrictedError) throw err;
      const typedErr = err as { status?: number; nonRetryable?: boolean };
      if (typedErr.status === 429 || typedErr.nonRetryable) throw err;
      if (attempt === maxRetries) {
        if (err instanceof Error && err.message.startsWith('OpenF1 ')) throw err;
        throw new Error(`OpenF1 network error ${path}: ${String(err)}`);
      }
      await sleep(500 * 2 ** attempt);
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error(`OpenF1 exhausted retries (${String(lastStatus)}) for ${path}`);
}

// ── Public types ──────────────────────────────────────────────────────────────

export interface OpenF1Session {
  session_key: number;
  meeting_key: number;
  session_name: string; // "Race", "Qualifying", etc.
  session_type: string;
  date_start: string;
  date_end: string;
  year: number;
  circuit_key: number;
  circuit_short_name: string;
  country_name: string;
  location: string;
}

export interface OpenF1Meeting {
  meeting_key: number;
  meeting_name: string;
  meeting_official_name: string;
  year: number;
  country_name: string;
  location: string;
  date_start: string;
  circuit_key: number;
  circuit_short_name: string;
}

export interface OpenF1Driver {
  driver_number: number;
  broadcast_name: string;
  full_name: string;
  name_acronym: string; // 3-letter code, e.g. "VER"
  first_name?: string | null;
  last_name?: string | null;
  team_name: string;
  team_colour: string;
  session_key: number;
  meeting_key: number;
  headshot_url: string | null;
}

// ── Fetchers ──────────────────────────────────────────────────────────────────

/** All race sessions for a year. */
export async function fetchRaceSessions(year: number): Promise<OpenF1Session[]> {
  return openf1Fetch<OpenF1Session>('sessions', { year, session_type: 'Race' });
}

/** Driver roster for a session (for name/team lookup). */
export async function fetchSessionDrivers(sessionKey: number): Promise<OpenF1Driver[]> {
  return openf1Fetch<OpenF1Driver>('drivers', { session_key: sessionKey });
}

/** Meeting metadata (GP name, round, etc.) */
export async function fetchMeeting(meetingKey: number): Promise<OpenF1Meeting | null> {
  const results = await openf1Fetch<OpenF1Meeting>('meetings', { meeting_key: meetingKey });
  return results[0] ?? null;
}

// ── Live timing (session_key=latest) ────────────────────────────────────────
// Used by /api/live-timing for the in-progress-session tracker. OpenF1 treats
// "latest" as the most recently started session regardless of whether it has
// finished, so callers must check date_start/date_end against now themselves.

export interface OpenF1Position {
  date: string;
  driver_number: number;
  meeting_key: number;
  position: number;
  session_key: number;
}

export interface OpenF1Interval {
  date: string;
  driver_number: number;
  gap_to_leader: number | string | null;
  interval: number | string | null;
  session_key: number;
}

const LIVE_FETCH_OPTS = { maxRetries: 0, timeoutMs: LIVE_REQUEST_TIMEOUT_MS } as const;

/** The most recently started session (may already be finished). */
export async function fetchLatestSession(liveNoRetry = false): Promise<OpenF1Session | null> {
  const results = await openf1Fetch<OpenF1Session>(
    'sessions',
    { session_key: 'latest' },
    undefined,
    liveNoRetry ? LIVE_FETCH_OPTS : undefined,
  );
  return results[results.length - 1] ?? null;
}

/** Position time-series for a session (incremental `date>` when `sinceIso` is provided). */
export async function fetchLivePositions(
  sessionKey: number | 'latest' = 'latest',
  sinceIso?: string,
  liveNoRetry = false,
): Promise<OpenF1Position[]> {
  return openf1Fetch<OpenF1Position>(
    'position',
    { session_key: sessionKey },
    sinceIso ? [{ field: 'date', op: '>', value: sinceIso }] : undefined,
    liveNoRetry ? LIVE_FETCH_OPTS : undefined,
  );
}

/** Interval/gap time-series for a session (incremental `date>` when `sinceIso` is provided). */
export async function fetchLiveIntervals(
  sessionKey: number | 'latest' = 'latest',
  sinceIso?: string,
  liveNoRetry = false,
): Promise<OpenF1Interval[]> {
  return openf1Fetch<OpenF1Interval>(
    'intervals',
    { session_key: sessionKey },
    sinceIso ? [{ field: 'date', op: '>', value: sinceIso }] : undefined,
    liveNoRetry ? LIVE_FETCH_OPTS : undefined,
  );
}

/** Driver roster for a session (name/team/color lookup). */
export async function fetchLiveDrivers(
  sessionKey: number | 'latest' = 'latest',
  liveNoRetry = false,
): Promise<OpenF1Driver[]> {
  return openf1Fetch<OpenF1Driver>(
    'drivers',
    { session_key: sessionKey },
    undefined,
    liveNoRetry ? LIVE_FETCH_OPTS : undefined,
  );
}

// ── Post-session results & championship (free tier, after the session ends) ──
// OpenF1 publishes these a few minutes after the official
// classification, usually well before Jolpica (R17 2026: results + standings
// available ~1 h after the flag while Jolpica still had none).

export interface OpenF1SessionResult {
  position: number | null;
  driver_number: number;
  number_of_laps: number | null;
  points: number | null;
  dnf: boolean;
  dns: boolean;
  dsq: boolean;
  /** Race: total time in seconds (winner) — may be null for non-finishers. Qualifying: [Q1, Q2, Q3] lap times, null where the driver did not run. */
  duration: number | Array<number | null> | null;
  /** Race: seconds behind the winner, or a string such as "+1 LAP". */
  gap_to_leader: number | string | number[] | null;
  meeting_key: number;
  session_key: number;
}

export interface OpenF1ChampionshipDriver {
  driver_number: number;
  position_start: number | null;
  position_current: number | null;
  points_start: number | null;
  points_current: number | null;
  meeting_key: number;
  session_key: number;
}

export interface OpenF1ChampionshipTeam {
  team_name: string;
  position_start: number | null;
  position_current: number | null;
  points_start: number | null;
  points_current: number | null;
  meeting_key: number;
  session_key: number;
}

/** Race sessions of a season (one row per Grand Prix). */
export async function fetchRaceSessionsOfYear(year: number): Promise<OpenF1Session[]> {
  return openf1Fetch<OpenF1Session>('sessions', { year, session_name: 'Race' });
}

/** Qualifying or Sprint sessions of a season (one row per Grand Prix weekend that has one). */
export async function fetchSessionsOfYear(year: number, sessionName: 'Qualifying' | 'Sprint'): Promise<OpenF1Session[]> {
  return openf1Fetch<OpenF1Session>('sessions', { year, session_name: sessionName });
}

/** Final classification of a session (empty until OpenF1 has published it). */
export async function fetchSessionResult(sessionKey: number): Promise<OpenF1SessionResult[]> {
  return openf1Fetch<OpenF1SessionResult>('session_result', { session_key: sessionKey });
}

/** Drivers' championship during/after a race session (beta endpoint, race sessions only). */
export async function fetchChampionshipDrivers(sessionKey: number): Promise<OpenF1ChampionshipDriver[]> {
  return openf1Fetch<OpenF1ChampionshipDriver>('championship_drivers', { session_key: sessionKey });
}

/** Teams' championship during/after a race session (beta endpoint, race sessions only). */
export async function fetchChampionshipTeams(sessionKey: number): Promise<OpenF1ChampionshipTeam[]> {
  return openf1Fetch<OpenF1ChampionshipTeam>('championship_teams', { session_key: sessionKey });
}

// ── Race events: race control messages and lap-by-lap order ──────────────────

export interface OpenF1RaceControl {
  date: string;
  driver_number: number | null;
  lap_number: number | null;
  /** "Flag", "SafetyCar", "SessionStatus", "Other", "Drs"… */
  category: string;
  flag: string | null;
  scope: string | null;
  sector: number | null;
  message: string;
  meeting_key: number;
  session_key: number;
}

export interface OpenF1Lap {
  driver_number: number;
  lap_number: number;
  /** Null on some first laps and laps OpenF1 could not time. */
  date_start: string | null;
  lap_duration: number | null;
  is_pit_out_lap: boolean | null;
  session_key: number;
}

export interface OpenF1Stint {
  driver_number: number;
  stint_number: number;
  lap_start: number;
  lap_end: number | null;
  compound: string | null;
  tyre_age_at_start: number | null;
}

export interface OpenF1Pit {
  driver_number: number;
  lap_number: number;
  date: string;
  pit_duration: number | null;
}

export interface OpenF1Weather {
  date: string;
  air_temperature: number;
  track_temperature: number;
  rainfall: number;
}

/** Race control messages of a session: flags, safety car, stewards' decisions. */
export async function fetchRaceControl(
  sessionKey: number,
  sinceIso?: string,
  liveNoRetry = false,
): Promise<OpenF1RaceControl[]> {
  return openf1Fetch<OpenF1RaceControl>(
    'race_control',
    { session_key: sessionKey },
    sinceIso ? [{ field: 'date', op: '>', value: sinceIso }] : undefined,
    liveNoRetry ? LIVE_FETCH_OPTS : undefined,
  );
}

/** Every lap of every driver in a session (start time and duration). */
export async function fetchLaps(
  sessionKey: number,
  sinceDateStartIso?: string,
  liveNoRetry = false,
): Promise<OpenF1Lap[]> {
  return openf1Fetch<OpenF1Lap>(
    'laps',
    { session_key: sessionKey },
    sinceDateStartIso ? [{ field: 'date_start', op: '>', value: sinceDateStartIso }] : undefined,
    liveNoRetry ? LIVE_FETCH_OPTS : undefined,
  );
}

/** Tyre stints for a session. */
export async function fetchLiveStints(sessionKey: number): Promise<OpenF1Stint[]> {
  return openf1Fetch<OpenF1Stint>('stints', { session_key: sessionKey }, undefined, LIVE_FETCH_OPTS);
}

/** Pit stop events for a session. */
export async function fetchLivePit(sessionKey: number): Promise<OpenF1Pit[]> {
  return openf1Fetch<OpenF1Pit>('pit', { session_key: sessionKey }, undefined, LIVE_FETCH_OPTS);
}

/** Track weather readings for a session. */
export async function fetchLiveWeather(sessionKey: number): Promise<OpenF1Weather[]> {
  return openf1Fetch<OpenF1Weather>('weather', { session_key: sessionKey }, undefined, LIVE_FETCH_OPTS);
}
