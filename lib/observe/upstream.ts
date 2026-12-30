/**
 * Upstream latency and outcome observer for scheduled cron runs (Faz 33 §2).
 *
 * - Fixed source set (no endpoint detail stored):
 *   jolpica | openf1 | f1db | open-meteo | rss | llm | wikimedia
 * - Buffered in memory per run via AsyncLocalStorage (or passed explicitly),
 *   then flushed ONCE at run end in a single Redis pipeline:
 *     1. SET apex:obs:up:<source> <summary> EX 14d
 *     2. LPUSH apex:obs:up:<source>:runs <summary>
 *     3. LTRIM apex:obs:up:<source>:runs 0 47
 *   = exactly 3 Redis commands per observed source, 0 for untouched sources.
 * - Outside a cron run, `observe()` is a pure no-op.
 * - Never throws.
 */

import { AsyncLocalStorage } from 'node:async_hooks';
import { z } from 'zod';
import { getObserveRedis, type ObserveRedisClient } from './redis';

export const UPSTREAM_SOURCES = [
  'jolpica',
  'openf1',
  'f1db',
  'open-meteo',
  'rss',
  'llm',
  'wikimedia',
] as const;

export type UpstreamSource = (typeof UPSTREAM_SOURCES)[number];

export const UpstreamSourceSchema = z.enum(UPSTREAM_SOURCES);

export const UPSTREAM_OUTCOMES = ['ok', 'http_error', 'timeout', 'invalid'] as const;
export type UpstreamOutcome = (typeof UPSTREAM_OUTCOMES)[number];

export const UpstreamOutcomeSchema = z.enum(UPSTREAM_OUTCOMES);

export const UpstreamOutcomesCountSchema = z.strictObject({
  ok: z.number().int().nonnegative(),
  http_error: z.number().int().nonnegative(),
  timeout: z.number().int().nonnegative(),
  invalid: z.number().int().nonnegative(),
});

export type UpstreamOutcomesCount = z.infer<typeof UpstreamOutcomesCountSchema>;

export const UpstreamRunSummarySchema = z.strictObject({
  at: z.iso.datetime(),
  n: z.number().int().positive(),
  p50: z.number().int().nonnegative(),
  p95: z.number().int().nonnegative(),
  max: z.number().int().nonnegative(),
  outcomes: UpstreamOutcomesCountSchema,
});

export type UpstreamRunSummary = z.infer<typeof UpstreamRunSummarySchema>;

/** 14 days in seconds (`apex:obs:up:<source>` TTL). */
export const UPSTREAM_TTL_S = 14 * 24 * 3_600;
/** Keep the latest 48 run summaries per source (`LTRIM 0 47`). */
export const UPSTREAM_RUNS_MAX = 48;
/** Cap per-source in-memory latency samples per run to bound memory. */
const MAX_SAMPLES_PER_SOURCE = 1_000;

const SOURCE_SET: ReadonlySet<string> = new Set(UPSTREAM_SOURCES);
const OUTCOME_SET: ReadonlySet<string> = new Set(UPSTREAM_OUTCOMES);

export function upstreamLatestKey(source: UpstreamSource): string {
  return `apex:obs:up:${source}`;
}

export function upstreamRunsKey(source: UpstreamSource): string {
  return `apex:obs:up:${source}:runs`;
}

/**
 * Nearest-rank percentiles over non-empty latency samples (ms).
 * Guarantees `min <= p50 <= p95 <= max`.
 */
export function computePercentiles(samples: readonly number[]): {
  p50: number;
  p95: number;
  max: number;
} {
  if (samples.length === 0) {
    return { p50: 0, p95: 0, max: 0 };
  }
  const sorted = samples
    .map((v) => (Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0))
    .sort((a, b) => a - b);

  const atPercentile = (p: number): number => {
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
    return sorted.at(idx) ?? 0;
  };

  return {
    p50: atPercentile(0.5),
    p95: atPercentile(0.95),
    max: sorted.at(sorted.length - 1) ?? 0,
  };
}

interface SourceBucket {
  latencies: number[];
  outcomes: UpstreamOutcomesCount;
  total: number;
}

export interface FlushResult {
  flushed: boolean;
  sources: number;
  commands: number;
}

export interface RunObserver {
  observe(source: UpstreamSource, ms: number, outcome: UpstreamOutcome): void;
  summarize(now?: Date): Map<UpstreamSource, UpstreamRunSummary>;
  flush(opts?: { now?: Date; redis?: ObserveRedisClient | null }): Promise<FlushResult>;
}

/** Creates an in-memory observer for one scheduled run. Never throws. */
export function createRunObserver(): RunObserver {
  const buckets = new Map<UpstreamSource, SourceBucket>();
  let didFlush = false;

  const observeRecord = (source: UpstreamSource, ms: number, outcome: UpstreamOutcome): void => {
    try {
      if (!SOURCE_SET.has(source) || !OUTCOME_SET.has(outcome)) return;
      const cleanMs = Number.isFinite(ms) ? Math.max(0, Math.round(ms)) : 0;

      let bucket = buckets.get(source);
      if (!bucket) {
        bucket = {
          latencies: [],
          outcomes: { ok: 0, http_error: 0, timeout: 0, invalid: 0 },
          total: 0,
        };
        buckets.set(source, bucket);
      }

      if (bucket.latencies.length < MAX_SAMPLES_PER_SOURCE) {
        bucket.latencies.push(cleanMs);
      }
      bucket.total += 1;
      if (outcome === 'ok') bucket.outcomes.ok += 1;
      else if (outcome === 'http_error') bucket.outcomes.http_error += 1;
      else if (outcome === 'timeout') bucket.outcomes.timeout += 1;
      else bucket.outcomes.invalid += 1;
    } catch {
      // Observability must never throw into callers.
    }
  };

  const summarize = (now: Date = new Date()): Map<UpstreamSource, UpstreamRunSummary> => {
    const at = now.toISOString();
    const result = new Map<UpstreamSource, UpstreamRunSummary>();
    for (const [source, bucket] of buckets.entries()) {
      if (bucket.total === 0) continue;
      const { p50, p95, max } = computePercentiles(bucket.latencies);
      result.set(source, {
        at,
        n: bucket.total,
        p50,
        p95,
        max,
        outcomes: { ...bucket.outcomes },
      });
    }
    return result;
  };

  const flush = async (opts?: {
    now?: Date;
    redis?: ObserveRedisClient | null;
  }): Promise<FlushResult> => {
    if (didFlush) {
      return { flushed: false, sources: 0, commands: 0 };
    }
    didFlush = true;

    const summaries = summarize(opts?.now);
    if (summaries.size === 0) {
      return { flushed: false, sources: 0, commands: 0 };
    }

    const redis = opts && 'redis' in opts ? opts.redis : getObserveRedis();
    if (!redis) {
      return { flushed: false, sources: 0, commands: 0 };
    }

    try {
      const pipe = redis.pipeline();
      let commands = 0;
      for (const [source, summary] of summaries.entries()) {
        // Exactly 3 commands per observed source in one pipeline.
        pipe.set(upstreamLatestKey(source), summary, { ex: UPSTREAM_TTL_S });
        pipe.lpush(upstreamRunsKey(source), summary);
        pipe.ltrim(upstreamRunsKey(source), 0, UPSTREAM_RUNS_MAX - 1);
        commands += 3;
      }
      await pipe.exec();
      return { flushed: true, sources: summaries.size, commands };
    } catch {
      // Redis error never propagates out of observability.
      return { flushed: false, sources: 0, commands: 0 };
    }
  };

  return {
    observe: observeRecord,
    summarize,
    flush,
  };
}

/** Explicit-observer recording helper (Contract S5 / Faz 33 §2). Never throws. */
export function observeUpstream(
  observer: RunObserver | null | undefined,
  source: UpstreamSource,
  ms: number,
  outcome: UpstreamOutcome,
): void {
  if (!observer) return;
  observer.observe(source, ms, outcome);
}

// ── AsyncLocalStorage propagation for cron runs ──────────────────────────────
// Lets shared fetch helpers (jolpica, openf1, rss) report into the active cron
// run without threading an extra parameter through 25+ fetcher signatures, and
// stays a zero-cost no-op outside a cron run.

const observerStorage = new AsyncLocalStorage<RunObserver>();

/** Runs `fn` with `observer` bound as the active run observer. */
export function runWithObserver<T>(observer: RunObserver, fn: () => Promise<T>): Promise<T> {
  return observerStorage.run(observer, fn);
}

/** Returns the active cron run's observer, or undefined outside a cron run. */
export function getActiveObserver(): RunObserver | undefined {
  return observerStorage.getStore();
}

/**
 * Records an upstream observation into the active cron run's observer.
 * Pure no-op when called outside a cron run. Never throws.
 */
export function observe(source: UpstreamSource, ms: number, outcome: UpstreamOutcome): void {
  const active = observerStorage.getStore();
  if (!active) return;
  active.observe(source, ms, outcome);
}
