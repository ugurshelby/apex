/**
 * Safe, whitelist-validated system health report reader (Faz 33 §§3–4).
 *
 * - Validates output through a strict Zod whitelist (`z.strictObject` at every level):
 *   any unexpected or injected field is rejected; no free-form error text, stack,
 *   env var name, route path, IP, or key fragment can ever appear.
 * - Reads Redis observability keys in a single pipeline.
 * - Reads snapshot ages in a single Supabase anon-client query (2s timeout).
 * - Uses `evaluateSystemChecks` (`lib/health/checks.ts`) as the single source of truth.
 * - When Redis or DB data is absent, reports `unknown` / omits missing fields —
 *   never fabricates zeros or guesses.
 * - Never throws.
 */

import { z } from 'zod';
import {
  CRON_JOBS,
  CronJobIdSchema,
  CronLastRunSchema,
  cronDayKey,
  cronLastKey,
  type CronJobId,
  type CronLastRun,
} from '@/lib/cron/runRecord';
import { isLiveReplayDisabled, parseOpenF1Credentials } from '@/lib/env';
import { getRacesFromCalendar } from '@/lib/f1/mrdata';
import {
  qualiSyncDueMs,
  raceResultsSyncDueMs,
  sprintSyncDueMs,
  standingsSyncDueMs,
} from '@/lib/f1/syncSchedule';
import {
  CURRENT_SEASON,
  getLiveRace,
  isRaceWeekend,
  type CalendarRace,
} from '@/lib/f1Calendar';
import {
  getObserveRedis,
  utcDateKeys,
  utcHourKeys,
  type ObserveRedisClient,
} from '@/lib/observe/redis';
import { readTierDayKey, readTierHourKey } from '@/lib/observe/tier';
import {
  UPSTREAM_SOURCES,
  UpstreamOutcomesCountSchema,
  UpstreamRunSummarySchema,
  UpstreamSourceSchema,
  upstreamLatestKey,
  type UpstreamRunSummary,
  type UpstreamSource,
} from '@/lib/observe/upstream';
import { getReplayIndex } from '@/lib/replay/index';
import { resolveMode } from '@/lib/replay/mode';
import type { ReplayIndex } from '@/lib/replay/pack';
import { getSupabaseClient } from '@/lib/supabase';
import type { Json } from '@/types/database';
import {
  SystemChecksSchema,
  evaluateSystemChecks,
  getCronJobIntervalsS,
  roundsInStoryCheckWindow,
  type CheckStatus,
} from './checks';

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

const DB_QUERY_TIMEOUT_MS = 2_000;
const HISTORY_DAYS = 30;
// Rolling 24h fallback window at 1-hour resolution: current UTC hour + 23 prior
// UTC hours (24 hourly buckets, covering 23–24h depending on minute-of-hour).
const ROLLING_24H_HOURS = 24;
const ROLLING_24H_MS = ROLLING_24H_HOURS * 60 * 60 * 1_000;
const SNAPSHOT_QUERY_LIMIT = 500;

const CALENDAR_DUE_WEEKEND_MS = 6 * 60 * 60 * 1_000;
const CALENDAR_DUE_OFF_MS = 24 * 60 * 60 * 1_000;
const CALENDAR_LATE_MS = 48 * 60 * 60 * 1_000;
const STANDINGS_LATE_AFTER_DUE_MS = 3 * 60 * 60 * 1_000;
const SESSION_LATE_AFTER_DUE_MS = 6 * 60 * 60 * 1_000;

export const TRACKED_SNAPSHOT_TYPES = [
  'calendar',
  'standings_drivers',
  'standings_constructors',
  'results',
  'qualifying',
  'sprint',
  'pitstops',
] as const;

export type TrackedSnapshotType = (typeof TRACKED_SNAPSHOT_TYPES)[number];

export const TrackedSnapshotTypeSchema = z.enum(TRACKED_SNAPSHOT_TYPES);
export const SnapshotFreshnessStateSchema = z.enum(['fresh', 'due', 'late', 'missing']);
export type SnapshotFreshnessState = z.infer<typeof SnapshotFreshnessStateSchema>;

export const SystemJobDaySchema = z.strictObject({
  date: z.string().regex(DATE_KEY_RE),
  ok: z.number().int().nonnegative(),
  fail: z.number().int().nonnegative(),
});

export const SystemJobSchema = z.strictObject({
  id: CronJobIdSchema,
  everyS: z.number().int().positive(),
  lastOkAt: z.iso.datetime().optional(),
  lastDurationMs: z.number().int().nonnegative().optional(),
  fails: z.number().int().nonnegative().optional(),
  lastErrors: z.number().int().nonnegative().optional(),
  days: z.array(SystemJobDaySchema).max(HISTORY_DAYS),
});

export const SystemSourceSchema = z.strictObject({
  id: UpstreamSourceSchema,
  lastAt: z.iso.datetime().optional(),
  n: z.number().int().positive().optional(),
  p50: z.number().int().nonnegative().optional(),
  p95: z.number().int().nonnegative().optional(),
  max: z.number().int().nonnegative().optional(),
  outcomes: UpstreamOutcomesCountSchema.optional(),
});

export const FallbackBucketSchema = z.strictObject({
  t2: z.number().int().nonnegative(),
  t3: z.number().int().nonnegative(),
});

export const SystemFallbackSchema = z.strictObject({
  last24h: FallbackBucketSchema.optional(),
  last30d: FallbackBucketSchema.optional(),
});

export const SystemSnapshotSchema = z.strictObject({
  type: TrackedSnapshotTypeSchema,
  fetchedAt: z.iso.datetime().optional(),
  state: SnapshotFreshnessStateSchema,
});

export const SystemLiveSchema = z.strictObject({
  mode: z.enum(['live', 'replay', 'fallback']),
  packs: z.number().int().nonnegative().optional(),
  latestPackAt: z.union([z.string().regex(DATE_KEY_RE), z.iso.datetime()]).optional(),
});

export const SystemReportSchema = z.strictObject({
  at: z.iso.datetime(),
  checks: SystemChecksSchema,
  jobs: z.array(SystemJobSchema),
  sources: z.array(SystemSourceSchema),
  fallback: SystemFallbackSchema.optional(),
  snapshots: z.array(SystemSnapshotSchema),
  live: SystemLiveSchema,
});

export type SystemReport = z.infer<typeof SystemReportSchema>;

/** Validates an unknown value against the strict public whitelist schema. */
export function parseSystemReport(input: unknown) {
  return SystemReportSchema.safeParse(input);
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function normalizeIsoTimestamp(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const ms = Date.parse(raw);
  if (!Number.isFinite(ms)) return undefined;
  return new Date(ms).toISOString();
}

function parseNonNegInt(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) {
    return Math.floor(raw);
  }
  if (typeof raw === 'string' && /^\d+$/.test(raw.trim())) {
    const n = Number.parseInt(raw.trim(), 10);
    return Number.isSafeInteger(n) && n >= 0 ? n : 0;
  }
  return 0;
}

function asStringMap(raw: unknown): Map<string, unknown> {
  const map = new Map<string, unknown>();
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      map.set(k, v);
    }
  }
  return map;
}

function latestDueBefore(
  races: readonly CalendarRace[],
  nowMs: number,
  dueOf: (race: CalendarRace) => number | null,
): number | null {
  let latest: number | null = null;
  for (const race of races) {
    const due = dueOf(race);
    if (due !== null && due <= nowMs && (latest === null || due > latest)) {
      latest = due;
    }
  }
  return latest;
}

function evaluateSnapshotState(
  type: TrackedSnapshotType,
  fetchedAt: string | undefined,
  races: readonly CalendarRace[] | null,
  now: Date,
): SnapshotFreshnessState {
  if (!fetchedAt) return 'missing';
  const fetchedMs = Date.parse(fetchedAt);
  if (!Number.isFinite(fetchedMs)) return 'missing';
  const nowMs = now.getTime();

  if (type === 'calendar') {
    const ageMs = Math.max(0, nowMs - fetchedMs);
    if (ageMs > CALENDAR_LATE_MS) return 'late';
    const dueMs =
      races && isRaceWeekend([...races], now)
        ? CALENDAR_DUE_WEEKEND_MS
        : CALENDAR_DUE_OFF_MS;
    return ageMs > dueMs ? 'due' : 'fresh';
  }

  if (!races || races.length === 0) return 'fresh';

  let dueAt: number | null = null;
  let lateAfterDueMs = SESSION_LATE_AFTER_DUE_MS;

  if (type === 'standings_drivers' || type === 'standings_constructors') {
    dueAt = latestDueBefore(races, nowMs, standingsSyncDueMs);
    lateAfterDueMs = STANDINGS_LATE_AFTER_DUE_MS;
  } else if (type === 'results' || type === 'pitstops') {
    dueAt = latestDueBefore(races, nowMs, raceResultsSyncDueMs);
  } else if (type === 'qualifying') {
    dueAt = latestDueBefore(races, nowMs, qualiSyncDueMs);
  } else {
    dueAt = latestDueBefore(races, nowMs, sprintSyncDueMs);
  }

  if (dueAt === null || fetchedMs >= dueAt) return 'fresh';
  return nowMs >= dueAt + lateAfterDueMs ? 'late' : 'due';
}

// ── Default I/O readers (anon Supabase + Redis pipeline + Replay index) ──────

export interface SnapshotAgesQueryResult {
  dbStatus: CheckStatus;
  /** Map from tracked SnapshotType -> latest normalized ISO `fetched_at`. */
  latestByType: Map<TrackedSnapshotType, string>;
}

const TRACKED_TYPE_SET: ReadonlySet<string> = new Set(TRACKED_SNAPSHOT_TYPES);

/**
 * Queries `f1_snapshots` ONCE via the anon client (2s timeout) to measure
 * DB reachability and `max(fetched_at)` per snapshot type for the season.
 */
async function defaultReadSnapshotAges(season: number): Promise<SnapshotAgesQueryResult> {
  let supabase: ReturnType<typeof getSupabaseClient>;
  try {
    supabase = getSupabaseClient();
  } catch {
    return { dbStatus: 'unknown', latestByType: new Map() };
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => {
    ctrl.abort();
  }, DB_QUERY_TIMEOUT_MS);

  try {
    const { data, error } = await supabase
      .from('f1_snapshots')
      .select('type, fetched_at')
      .eq('season', season)
      .order('fetched_at', { ascending: false })
      .limit(SNAPSHOT_QUERY_LIMIT)
      .abortSignal(ctrl.signal);

    if (error) {
      return { dbStatus: 'down', latestByType: new Map() };
    }

    const latestByType = new Map<TrackedSnapshotType, string>();
    for (const row of data) {
      if (!TRACKED_TYPE_SET.has(row.type)) continue;
      const typed = row.type as TrackedSnapshotType;
      const iso = normalizeIsoTimestamp(row.fetched_at);
      if (!iso) continue;
      const existing = latestByType.get(typed);
      if (!existing || Date.parse(iso) > Date.parse(existing)) {
        latestByType.set(typed, iso);
      }
    }

    return { dbStatus: 'ok', latestByType };
  } catch {
    return { dbStatus: 'down', latestByType: new Map() };
  } finally {
    clearTimeout(timer);
  }
}

async function defaultReadCalendarRaces(season: number): Promise<CalendarRace[] | null> {
  let supabase: ReturnType<typeof getSupabaseClient>;
  try {
    supabase = getSupabaseClient();
  } catch {
    return null;
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => {
    ctrl.abort();
  }, DB_QUERY_TIMEOUT_MS);

  try {
    const { data, error } = await supabase
      .from('f1_snapshots')
      .select('data')
      .eq('season', season)
      .eq('type', 'calendar')
      .is('round', null)
      .order('fetched_at', { ascending: false })
      .limit(1)
      .abortSignal(ctrl.signal)
      .maybeSingle<{ data: Json }>();

    if (error || !data?.data || typeof data.data !== 'object') return null;
    return getRacesFromCalendar(data.data as { MRData?: Record<string, unknown> });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function defaultReadPresentStoryRounds(
  season: number,
  dueRounds: readonly number[],
): Promise<ReadonlySet<number> | null> {
  if (dueRounds.length === 0) return new Set<number>();

  let supabase: ReturnType<typeof getSupabaseClient>;
  try {
    supabase = getSupabaseClient();
  } catch {
    return null;
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => {
    ctrl.abort();
  }, DB_QUERY_TIMEOUT_MS);

  try {
    const { data, error } = await supabase
      .from('race_stories')
      .select('round')
      .eq('season', season)
      .eq('session', 'race')
      .in('round', [...dueRounds])
      .abortSignal(ctrl.signal);

    if (error) return null;
    return new Set(data.map((r) => r.round));
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function hasCronDayActivity(hash: Map<string, unknown> | undefined): boolean {
  if (!hash || hash.size === 0) return false;
  for (const job of CRON_JOBS) {
    if (parseNonNegInt(hash.get(`${job}:ok`)) > 0) return true;
    if (parseNonNegInt(hash.get(`${job}:fail`)) > 0) return true;
  }
  return false;
}

function hasTierBucket(hash: Map<string, unknown> | undefined): boolean {
  if (!hash || hash.size === 0) return false;
  return hash.has('t2') || hash.has('t3');
}

function hasCronRunWithinWindow(
  lastRuns: ReadonlyMap<CronJobId, CronLastRun | null>,
  nowMs: number,
  windowMs: number,
): boolean {
  for (const run of lastRuns.values()) {
    if (!run) continue;
    const atMs = Date.parse(run.at);
    if (Number.isFinite(atMs) && atMs <= nowMs && nowMs - atMs <= windowMs) {
      return true;
    }
  }
  return false;
}

interface RedisObservabilityBundle {
  available: boolean;
  lastRuns: Map<CronJobId, CronLastRun | null>;
  dayHashes: Map<string, Map<string, unknown>>;
  sources: Map<UpstreamSource, UpstreamRunSummary | null>;
  tierHashes: Map<string, Map<string, unknown>>;
  tierHourHashes: Map<string, Map<string, unknown>>;
}

async function readRedisObservability(
  redis: ObserveRedisClient | null,
  dateKeys: readonly string[],
  hourKeys: readonly string[],
): Promise<RedisObservabilityBundle> {
  const empty: RedisObservabilityBundle = {
    available: false,
    lastRuns: new Map(),
    dayHashes: new Map(),
    sources: new Map(),
    tierHashes: new Map(),
    tierHourHashes: new Map(),
  };

  if (!redis) return empty;

  try {
    const pipe = redis.pipeline();
    for (const job of CRON_JOBS) {
      pipe.get(cronLastKey(job));
    }
    for (const source of UPSTREAM_SOURCES) {
      pipe.get(upstreamLatestKey(source));
    }
    for (const dateKey of dateKeys) {
      pipe.hgetall(cronDayKey(dateKey));
    }
    for (const dateKey of dateKeys) {
      pipe.hgetall(readTierDayKey(dateKey));
    }
    for (const hourKey of hourKeys) {
      pipe.hgetall(readTierHourKey(hourKey));
    }

    const raw = await pipe.exec();
    let idx = 0;

    const lastRuns = new Map<CronJobId, CronLastRun | null>();
    for (const job of CRON_JOBS) {
      const val = raw.at(idx);
      idx += 1;
      const parsed = CronLastRunSchema.safeParse(val);
      lastRuns.set(job, parsed.success ? parsed.data : null);
    }

    const sources = new Map<UpstreamSource, UpstreamRunSummary | null>();
    for (const source of UPSTREAM_SOURCES) {
      const val = raw.at(idx);
      idx += 1;
      const parsed = UpstreamRunSummarySchema.safeParse(val);
      sources.set(source, parsed.success ? parsed.data : null);
    }

    const dayHashes = new Map<string, Map<string, unknown>>();
    for (const dateKey of dateKeys) {
      const val = raw.at(idx);
      idx += 1;
      dayHashes.set(dateKey, asStringMap(val));
    }

    const tierHashes = new Map<string, Map<string, unknown>>();
    for (const dateKey of dateKeys) {
      const val = raw.at(idx);
      idx += 1;
      tierHashes.set(dateKey, asStringMap(val));
    }

    const tierHourHashes = new Map<string, Map<string, unknown>>();
    for (const hourKey of hourKeys) {
      const val = raw.at(idx);
      idx += 1;
      tierHourHashes.set(hourKey, asStringMap(val));
    }

    return {
      available: true,
      lastRuns,
      dayHashes,
      sources,
      tierHashes,
      tierHourHashes,
    };
  } catch {
    return empty;
  }
}

export interface SystemReportDeps {
  season?: number;
  redis?: ObserveRedisClient | null;
  readSnapshotAges?: (season: number) => Promise<SnapshotAgesQueryResult>;
  readCalendarRaces?: (season: number) => Promise<CalendarRace[] | null>;
  readPresentStoryRounds?: (
    season: number,
    dueRounds: readonly number[],
  ) => Promise<ReadonlySet<number> | null>;
  readReplayIndex?: (season: number) => Promise<ReplayIndex | null>;
  hasOpenF1Credentials?: () => boolean;
  isReplayDisabled?: () => boolean;
}

function buildUnknownReport(now: Date): SystemReport {
  const intervals = getCronJobIntervalsS();
  return SystemReportSchema.parse({
    at: now.toISOString(),
    checks: {
      f1: 'unknown',
      news: 'unknown',
      media: 'unknown',
      db: 'unknown',
      story: 'unknown',
      replay: 'unknown',
    },
    jobs: CRON_JOBS.map((id) => ({
      id,
      everyS: intervals.get(id) ?? 1_800,
      days: [],
    })),
    sources: UPSTREAM_SOURCES.map((id) => ({ id })),
    snapshots: [],
    live: {
      mode: 'fallback',
    },
  });
}

/**
 * Produces the strict, whitelist-validated public system health report.
 * Never throws.
 */
export async function getSystemReport(
  now: Date = new Date(),
  deps?: SystemReportDeps,
): Promise<SystemReport> {
  const safeNow = Number.isFinite(now.getTime()) ? now : new Date();

  try {
    const season = deps?.season ?? CURRENT_SEASON;
    const nowMs = safeNow.getTime();
    const dateKeys = utcDateKeys(safeNow, HISTORY_DAYS);
    const hourKeys = utcHourKeys(safeNow, ROLLING_24H_HOURS);
    const intervals = getCronJobIntervalsS();

    const redis =
      deps && 'redis' in deps ? deps.redis ?? null : getObserveRedis();
    const readSnapshotAges = deps?.readSnapshotAges ?? defaultReadSnapshotAges;
    const readCalendarRaces = deps?.readCalendarRaces ?? defaultReadCalendarRaces;
    const readPresentStoryRounds =
      deps?.readPresentStoryRounds ?? defaultReadPresentStoryRounds;
    const readReplayIndex =
      deps?.readReplayIndex ?? ((s: number) => getReplayIndex(s));

    const [redisBundle, snapshotResult, replayIndex] = await Promise.all([
      readRedisObservability(redis, dateKeys, hourKeys),
      readSnapshotAges(season).catch(
        (): SnapshotAgesQueryResult => ({
          dbStatus: 'down',
          latestByType: new Map(),
        }),
      ),
      readReplayIndex(season).catch(() => null),
    ]);

    const races =
      snapshotResult.dbStatus === 'ok'
        ? await readCalendarRaces(season).catch(() => null)
        : null;

    const dueStoryRounds = races ? roundsInStoryCheckWindow(races, nowMs) : [];
    const presentStoryRounds =
      dueStoryRounds.length > 0
        ? await readPresentStoryRounds(season, dueStoryRounds).catch(() => null)
        : new Set<number>();

    const checks = evaluateSystemChecks({
      nowMs,
      redisAvailable: redisBundle.available,
      lastRuns: redisBundle.lastRuns,
      dbStatus: snapshotResult.dbStatus,
      races,
      presentStoryRounds,
      replayIndex,
      intervalsS: intervals,
    });

    const jobs = CRON_JOBS.map((id) => {
      const everyS = intervals.get(id) ?? 1_800;
      const lastRun = redisBundle.lastRuns.get(id) ?? null;

      const days: Array<{ date: string; ok: number; fail: number }> = [];
      if (redisBundle.available) {
        const okField = `${id}:ok`;
        const failField = `${id}:fail`;
        for (const dateKey of dateKeys) {
          const hash = redisBundle.dayHashes.get(dateKey);
          if (!hash) continue;
          const hasOk = hash.has(okField);
          const hasFail = hash.has(failField);
          if (!hasOk && !hasFail) continue;
          const ok = parseNonNegInt(hash.get(okField));
          const fail = parseNonNegInt(hash.get(failField));
          if (ok > 0 || fail > 0) {
            days.push({ date: dateKey, ok, fail });
          }
        }
      }

      return {
        id,
        everyS,
        ...(lastRun?.okAt ? { lastOkAt: lastRun.okAt } : {}),
        ...(lastRun
          ? {
              lastDurationMs: lastRun.durationMs,
              fails: lastRun.fails,
              lastErrors: lastRun.errorCount,
            }
          : {}),
        days,
      };
    });

    const sources = UPSTREAM_SOURCES.map((id) => {
      const summary = redisBundle.sources.get(id) ?? null;
      if (!summary) return { id };
      return {
        id,
        lastAt: summary.at,
        n: summary.n,
        p50: summary.p50,
        p95: summary.p95,
        max: summary.max,
        outcomes: { ...summary.outcomes },
      };
    });

    let fallback: z.infer<typeof SystemFallbackSchema> | undefined;
    if (redisBundle.available) {
      let t2Last24h = 0;
      let t3Last24h = 0;
      let hasTier24h = false;
      for (const hourKey of hourKeys) {
        const hash = redisBundle.tierHourHashes.get(hourKey);
        if (!hasTierBucket(hash)) continue;
        hasTier24h = true;
        t2Last24h += parseNonNegInt(hash?.get('t2'));
        t3Last24h += parseNonNegInt(hash?.get('t3'));
      }

      const todayKey = dateKeys.at(dateKeys.length - 1);
      const yesterdayKey = dateKeys.at(dateKeys.length - 2);
      const hasCron24h =
        hasCronDayActivity(todayKey ? redisBundle.dayHashes.get(todayKey) : undefined) ||
        (hasCronDayActivity(yesterdayKey ? redisBundle.dayHashes.get(yesterdayKey) : undefined) &&
          hasCronRunWithinWindow(redisBundle.lastRuns, nowMs, ROLLING_24H_MS));

      let t2Total = 0;
      let t3Total = 0;
      let hasTier30d = false;
      let hasCron30d = false;
      for (const dateKey of dateKeys) {
        if (hasCronDayActivity(redisBundle.dayHashes.get(dateKey))) {
          hasCron30d = true;
        }
        const hash = redisBundle.tierHashes.get(dateKey);
        if (!hasTierBucket(hash)) continue;
        hasTier30d = true;
        t2Total += parseNonNegInt(hash?.get('t2'));
        t3Total += parseNonNegInt(hash?.get('t3'));
      }

      const last24h = hasTier24h || hasCron24h ? { t2: t2Last24h, t3: t3Last24h } : undefined;
      const last30d = hasTier30d || hasCron30d ? { t2: t2Total, t3: t3Total } : undefined;
      if (last24h !== undefined || last30d !== undefined) {
        fallback = {
          ...(last24h !== undefined ? { last24h } : {}),
          ...(last30d !== undefined ? { last30d } : {}),
        };
      }
    }

    const snapshots =
      snapshotResult.dbStatus === 'ok'
        ? TRACKED_SNAPSHOT_TYPES.map((type) => {
            const fetchedAt = snapshotResult.latestByType.get(type);
            const state = evaluateSnapshotState(type, fetchedAt, races, safeNow);
            return {
              type,
              ...(fetchedAt ? { fetchedAt } : {}),
              state,
            };
          })
        : [];

    const liveWindow = races ? getLiveRace([...races], safeNow) !== null : false;
    const hasCredentials =
      deps?.hasOpenF1Credentials?.() ?? parseOpenF1Credentials(process.env) !== null;
    const replayDisabled = deps?.isReplayDisabled?.() ?? isLiveReplayDisabled(process.env);
    const modeResult = resolveMode({
      now: nowMs,
      liveWindow,
      hasCredentials,
      upstreamRestricted: false,
      index: replayIndex,
      replayDisabled,
    });

    const packs = replayIndex ? replayIndex.packs : undefined;
    const latestPack = packs ? [...packs].sort((a, b) => b.round - a.round).at(0) : undefined;
    const latestPackAt =
      latestPack &&
      (DATE_KEY_RE.test(latestPack.date) || z.iso.datetime().safeParse(latestPack.date).success)
        ? latestPack.date
        : undefined;

    const candidate = {
      at: safeNow.toISOString(),
      checks,
      jobs,
      sources,
      ...(fallback ? { fallback } : {}),
      snapshots,
      live: {
        mode: modeResult.mode,
        ...(packs !== undefined ? { packs: packs.length } : {}),
        ...(latestPackAt ? { latestPackAt } : {}),
      },
    };

    const parsed = SystemReportSchema.safeParse(candidate);
    return parsed.success ? parsed.data : buildUnknownReport(safeNow);
  } catch {
    return buildUnknownReport(safeNow);
  }
}
