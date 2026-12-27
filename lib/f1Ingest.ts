/**
 * Source-agnostic F1 ingestion core.
 *
 * Responsibilities:
 *  - `roundSuffixToSnapshotType`: normalise free-form path suffixes to the
 *    kanonik SnapshotType set enforced by the DB CHECK constraint.
 *  - `upsertF1Snapshot`: single write path — takes (season, round, type, data, source)
 *    and upserts into `f1_snapshots`. No caller cares which source filled it.
 *  - `runBounded`: in-house bounded concurrency (replaces p-limit dependency).
 *    Keeps at most `concurrency` promises in flight at once.
 *
 * Anti-pattern guards (Karar D):
 *  - No disk I/O: data flows memory → DB only.
 *  - No anon fallback: getSupabaseAdmin() throws if service key is absent.
 *  - No free-form `type` strings: roundSuffixToSnapshotType maps everything or
 *    returns null (skip) — nothing outside the CHECK set ever reaches the DB.
 */

import type { SnapshotType, SnapshotSource } from '@/types/database';
import { getSupabaseAdmin } from '@/lib/supabase';
import type { Json } from '@/types/database';

// ── Canonical type normaliser ──────────────────────────────────────────────

const SUFFIX_MAP: Record<string, SnapshotType> = {
  // Calendar
  calendar: 'calendar',
  // Driver standings
  driverstandings: 'standings_drivers',
  standings_drivers: 'standings_drivers',
  driver_standings: 'standings_drivers',
  // Constructor standings
  constructorstandings: 'standings_constructors',
  standings_constructors: 'standings_constructors',
  constructor_standings: 'standings_constructors',
  // Race results
  results: 'results',
  // Qualifying
  qualifying: 'qualifying',
  // Sprint
  sprint: 'sprint',
  // Circuit
  circuit: 'circuit',
  // Pit stops
  pitstops: 'pitstops',
  pit_stops: 'pitstops',
};

/**
 * Map an arbitrary path suffix/key to a canonical SnapshotType.
 * Returns null if the input does not match any kanonik type — caller should skip.
 *
 * Examples:
 *   "driverStandings" → "standings_drivers"
 *   "results"         → "results"
 *   "results-1"       → null  (old disk-path artefact, never written to DB)
 *   "qualifying-1"    → null
 */
export function roundSuffixToSnapshotType(suffix: string): SnapshotType | null {
  const key = suffix.toLowerCase().replace(/[-\s]/g, '_');
  // Reject any suffixed variants like "results_1", "qualifying_1"
  if (/_([\d]+)$/.test(key)) return null;
  return SUFFIX_MAP[key] ?? null;
}

// ── Upsert ─────────────────────────────────────────────────────────────────

export interface UpsertResult {
  upserted: number;
  skipped: number;
  errors: string[];
}

/**
 * Upsert a single F1 snapshot into the DB.
 * - onConflict('season,round,type'): update data + source + fetched_at.
 * - round=null for season-level rows (calendar, standings).
 */
export async function upsertF1Snapshot(
  season: number,
  round: number | null,
  type: SnapshotType,
  data: Json,
  source: SnapshotSource,
): Promise<void> {
  const db = getSupabaseAdmin();
  const row = {
    season,
    round: round ?? null,
    type,
    data,
    source,
    fetched_at: new Date().toISOString(),
  };

  // Season-level rows (round IS NULL): PostgreSQL treats each NULL as distinct
  // in UNIQUE constraints, so a plain .upsert() can produce duplicate inserts
  // and violate idx_f1_snapshots_season_type_no_round. The old update-first
  // pattern had a race condition: two concurrent containers both see 0 updated
  // rows and both fall through to INSERT, causing a unique-index violation.
  //
  // Fix: attempt INSERT first (atomic); if a concurrent caller already inserted
  // the row we catch the unique-violation (Postgres code 23505) and fall back
  // to UPDATE. Exactly one container wins the INSERT; the other succeeds on
  // the subsequent UPDATE. No TOCTOU window.
  if (round === null) {
    const { error: insertError } = await db.from('f1_snapshots').insert(row);

    if (!insertError) return; // fast path: new row inserted cleanly

    // Unique violation (23505) → another container just inserted; update instead.
    const pgCode = (insertError as { code?: string }).code;
    if (pgCode !== '23505') {
      throw new Error(`upsertF1Snapshot(${season},${round},${type}): ${insertError.message}`);
    }

    const { error: updateError } = await db.from('f1_snapshots')
      .update({ data: row.data, source: row.source, fetched_at: row.fetched_at })
      .eq('season', season)
      .is('round', null)
      .eq('type', type);

    if (updateError) {
      throw new Error(`upsertF1Snapshot(${season},${round},${type}): ${updateError.message}`);
    }
    return;
  }

  const { error } = await db.from('f1_snapshots').upsert(row, {
    onConflict: 'season,round,type',
  });
  if (error) {
    throw new Error(`upsertF1Snapshot(${season},${round},${type}): ${error.message}`);
  }
}

// ── Fetch-time index (idempotent re-sync) ─────────────────────────────────

/** `fetched_at` (epoch ms) of Jolpica-sourced snapshots, keyed by `snapshotKey`. */
export type SnapshotFetchTimes = Map<string, number>;

export function snapshotKey(round: number | null, type: SnapshotType): string {
  return `${round ?? 'season'}|${type}`;
}

/**
 * One query: when was each Jolpica-sourced snapshot of `season` last fetched?
 * Only `source = 'jolpica'` rows count — an F1DB seed placeholder must never
 * make a round look settled. Fails OPEN (empty map): if the DB cannot be read
 * the caller simply re-fetches everything, exactly as before this index existed.
 */
export async function loadSnapshotFetchTimes(season: number): Promise<SnapshotFetchTimes> {
  const times: SnapshotFetchTimes = new Map();
  try {
    const db = getSupabaseAdmin();
    const { data, error } = await db.from('f1_snapshots')
      .select('round, type, fetched_at, refreshed:data->pageRefreshed')
      .eq('season', season)
      .eq('source', 'jolpica');
    if (error || !Array.isArray(data)) return times;
    for (const row of data as Array<{ round: number | null; type: SnapshotType; fetched_at: string; refreshed?: Json }>) {
      // Not settled until sync-f1 has stored it itself and dropped the pages (PAGE_REFRESH_KEY).
      if (row.refreshed === true) continue;
      const ms = Date.parse(row.fetched_at);
      if (Number.isFinite(ms)) times.set(snapshotKey(row.round, row.type), ms);
    }
  } catch {
    // fail open — see above
  }
  return times;
}

// ── Bounded concurrency ────────────────────────────────────────────────────

/**
 * Run an array of async thunks with at most `concurrency` in flight at once.
 * Collects results (resolved values or Error objects) preserving order.
 * No external dependency required.
 */
export async function runBounded<T>(
  tasks: Array<() => Promise<T>>,
  concurrency: number,
): Promise<Array<T | Error>> {
  const results: Array<T | Error> = new Array(tasks.length);
  let nextIdx = 0;

  async function worker(): Promise<void> {
    while (nextIdx < tasks.length) {
      const idx = nextIdx++;
      try {
        results[idx] = await tasks[idx]();
      } catch (err) {
        results[idx] = err instanceof Error ? err : new Error(String(err));
      }
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, tasks.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

// ── Ingest helpers (used by cron routes) ──────────────────────────────────

export interface IngestStats {
  upserted: number;
  /** Rows whose stored content was replaced by different content (a re-fetch of the same data does not count). */
  changed?: number;
  skipped: number;
  errors: string[];
}

/** Top-level key on a row written by a page refresh; sync-f1 has not dropped the cached pages for it yet. */
export const PAGE_REFRESH_KEY = 'pageRefreshed';

/** JSON text with sorted object keys: Postgres `jsonb` does not keep the key order it was given. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v !== null && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  );
}

/** Does the stored row differ from `data`? An unreadable row counts as different, so pages are never left stale. */
export async function storedDataDiffers(season: number, round: number | null, type: SnapshotType, data: Json): Promise<boolean> {
  try {
    const query = getSupabaseAdmin().from('f1_snapshots').select('data').eq('season', season).eq('type', type);
    const { data: row, error } = await (round === null ? query.is('round', null) : query.eq('round', round)).maybeSingle();
    if (error || !row) return true;
    return canonicalJson(row.data) !== canonicalJson(data);
  } catch {
    return true;
  }
}

/** Ingest a season-level snapshot (round=null). Returns stats delta. */
export async function ingestSeasonSnapshot(
  season: number,
  type: SnapshotType,
  data: Json,
  source: SnapshotSource,
  stats: IngestStats,
): Promise<void> {
  try {
    const changed = await storedDataDiffers(season, null, type, data);
    await upsertF1Snapshot(season, null, type, data, source);
    stats.upserted++;
    if (changed) stats.changed = (stats.changed ?? 0) + 1;
  } catch (err) {
    stats.errors.push(`${type} ${season}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/** Ingest a round-level snapshot. Returns stats delta. */
export async function ingestRoundSnapshot(
  season: number,
  round: number,
  type: SnapshotType,
  data: Json,
  source: SnapshotSource,
  stats: IngestStats,
): Promise<void> {
  try {
    const changed = await storedDataDiffers(season, round, type, data);
    await upsertF1Snapshot(season, round, type, data, source);
    stats.upserted++;
    if (changed) stats.changed = (stats.changed ?? 0) + 1;
  } catch (err) {
    stats.errors.push(
      `${type} ${season}/${round}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}
