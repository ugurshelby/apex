/**
 * Scheduled cron run recording (Contract S5 / Faz 26 §4.1 & Faz 33 §2).
 *
 * Writes per authorised cron run in a single atomic Lua `EVAL`:
 * - `apex:sync:last:<job>` = `{ at, ok, okAt?, fails, durationMs, errorCount }` (EX 14d)
 *   Atomically preserves `okAt` and increments consecutive `fails` on failure
 *   (no read-modify-write race), or resets `fails` to 0 on success.
 * - `apex:obs:day:<yyyy-mm-dd>` hash fields `<job>:ok` / `<job>:fail` (EX 45d)
 *
 * Redis cost per run: 1 `EVAL` command (success or failure).
 * Recording runs via Next.js `after()` in a request scope so it never holds
 * the HTTP response, and falls back to an awaited write capped at 1.5 s outside
 * a request scope. Never throws and never alters a route's response or status.
 */

import { after } from 'next/server';
import { z } from 'zod';
import { getObserveRedis, utcDateKey, type ObserveRedisClient } from '@/lib/observe/redis';
import {
  createRunObserver,
  runWithObserver,
  type RunObserver,
} from '@/lib/observe/upstream';

export const CRON_JOBS = [
  'sync-f1',
  'sync-news',
  'sync-media',
  'notify-sessions',
] as const;

export type CronJobId = (typeof CRON_JOBS)[number];

export const CronJobIdSchema = z.enum(CRON_JOBS);

export const CronLastRunSchema = z.strictObject({
  at: z.iso.datetime(),
  ok: z.boolean(),
  okAt: z.iso.datetime().optional(),
  fails: z.number().int().nonnegative(),
  durationMs: z.number().int().nonnegative(),
  errorCount: z.number().int().nonnegative(),
});

export type CronLastRun = z.infer<typeof CronLastRunSchema>;

/** 14 days in seconds (`apex:sync:last:<job>` TTL). */
export const CRON_LAST_TTL_S = 14 * 24 * 3_600;
/** 45 days in seconds (`apex:obs:day:<yyyy-mm-dd>` TTL). */
export const CRON_DAY_TTL_S = 45 * 24 * 3_600;
/** Hard cap (ms) for recording when `after()` is unavailable outside a request scope. */
export const CRON_RECORD_TIMEOUT_MS = 1_500;

/**
 * Atomic Lua script for recording a cron run and daily counter together.
 *
 * KEYS[1]: `apex:sync:last:<job>`
 * KEYS[2]: `apex:obs:day:<yyyy-mm-dd>`
 * ARGV[1]: ISO timestamp (`at`)
 * ARGV[2]: `'1'` on success, `'0'` on failure
 * ARGV[3]: `durationMs`
 * ARGV[4]: `errorCount`
 * ARGV[5]: `CRON_LAST_TTL_S`
 * ARGV[6]: `<job>:ok` | `<job>:fail`
 * ARGV[7]: `CRON_DAY_TTL_S`
 */
export const RECORD_CRON_RUN_LUA = `
local lastKey = KEYS[1]
local dayKey = KEYS[2]
local at = ARGV[1]
local isOk = ARGV[2] == '1'
local durationMs = tonumber(ARGV[3]) or 0
local errorCount = tonumber(ARGV[4]) or 0
local lastTtl = tonumber(ARGV[5])
local dayField = ARGV[6]
local dayTtl = tonumber(ARGV[7])

local okAt = nil
local fails = 0

if isOk then
  okAt = at
  fails = 0
else
  local raw = redis.call('GET', lastKey)
  if raw then
    local okDecode, prev = pcall(cjson.decode, raw)
    if okDecode and type(prev) == 'table' then
      if type(prev['okAt']) == 'string' then
        okAt = prev['okAt']
      end
      local pf = tonumber(prev['fails'])
      if pf and pf >= 0 then
        fails = math.floor(pf)
      end
    end
  end
  fails = fails + 1
end

local rec = {
  at = at,
  ok = isOk,
  fails = fails,
  durationMs = durationMs,
  errorCount = errorCount,
}
if okAt then
  rec['okAt'] = okAt
end

local encoded = cjson.encode(rec)
redis.call('SET', lastKey, encoded, 'EX', lastTtl)
redis.call('HINCRBY', dayKey, dayField, 1)
redis.call('EXPIRE', dayKey, dayTtl)
return encoded
`.trim();

export function cronLastKey(job: CronJobId): string {
  return `apex:sync:last:${job}`;
}

export function cronDayKey(dateKey: string): string {
  return `apex:obs:day:${dateKey}`;
}

export interface CronRunOutcome {
  ok: boolean;
  durationMs: number;
  errorCount?: number;
}

export interface RecordCronRunOptions {
  now?: Date;
  redis?: ObserveRedisClient | null;
}

export interface RecordCronRunResult {
  written: boolean;
  commands: number;
  record?: CronLastRun;
}

function parseEvalRecord(raw: unknown): CronLastRun | undefined {
  try {
    const decoded = typeof raw === 'string' ? (JSON.parse(raw) as unknown) : raw;
    const parsed = CronLastRunSchema.safeParse(decoded);
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Records a completed cron run in Redis atomically via one `EVAL` command.
 * Never throws.
 */
export async function recordCronRun(
  job: CronJobId,
  outcome: CronRunOutcome,
  opts?: RecordCronRunOptions,
): Promise<RecordCronRunResult> {
  const redis = opts && 'redis' in opts ? opts.redis : getObserveRedis();
  if (!redis) {
    return { written: false, commands: 0 };
  }

  const now = opts?.now ?? new Date();
  const at = now.toISOString();
  const durationMs = Number.isFinite(outcome.durationMs)
    ? Math.max(0, Math.round(outcome.durationMs))
    : 0;
  const errorCount = Number.isFinite(outcome.errorCount)
    ? Math.max(0, Math.round(outcome.errorCount ?? 0))
    : 0;

  const dayKey = cronDayKey(utcDateKey(now));
  const dayField = `${job}:${outcome.ok ? 'ok' : 'fail'}`;

  try {
    const rawResult = await redis.eval(
      RECORD_CRON_RUN_LUA,
      [cronLastKey(job), dayKey],
      [
        at,
        outcome.ok ? '1' : '0',
        durationMs,
        errorCount,
        CRON_LAST_TTL_S,
        dayField,
        CRON_DAY_TTL_S,
      ],
    );
    const record = parseEvalRecord(rawResult);
    return { written: true, commands: 1, ...(record ? { record } : {}) };
  } catch {
    return { written: false, commands: 0 };
  }
}

async function raceWithTimeout(promise: Promise<void>, timeoutMs: number): Promise<void> {
  const cap = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : CRON_RECORD_TIMEOUT_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      promise,
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, cap);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export interface CronRunContext {
  readonly observer: RunObserver;
  setErrorCount(count: number): void;
  setOk(ok: boolean): void;
}

export interface WithCronRunOptions {
  now?: () => Date;
  redis?: ObserveRedisClient | null;
  /** Override for unit tests; defaults to `after` from `next/server`. */
  schedule?: (cb: () => void | Promise<void>) => void;
  /** Hard cap (ms) when `after()` is unavailable; defaults to `CRON_RECORD_TIMEOUT_MS` (1.5 s). */
  timeoutMs?: number;
}

/**
 * Wraps the AUTHORISED body of a cron route handler.
 *
 * - Installs a RunObserver via AsyncLocalStorage for the run.
 * - Schedules upstream observation flush and cron run recording via `after()`
 *   when inside a Next.js request scope so the response is never held.
 * - Outside a request scope, awaits recording with a hard 1.5 s cap.
 * - A recording or Redis failure never alters the handler's response or status.
 */
export async function withCronRun<T extends Response>(
  job: CronJobId,
  handler: (ctx: CronRunContext) => Promise<T>,
  opts?: WithCronRunOptions,
): Promise<T> {
  const nowFn = opts?.now ?? (() => new Date());
  const startedMs = nowFn().getTime();
  const observer = createRunObserver();

  let explicitOk: boolean | undefined;
  let errorCount = 0;

  const ctx: CronRunContext = {
    observer,
    setErrorCount(count: number) {
      if (Number.isFinite(count) && count >= 0) {
        errorCount = Math.round(count);
      }
    },
    setOk(ok: boolean) {
      explicitOk = ok;
    },
  };

  let response: T | undefined;
  let thrown = false;

  try {
    response = await runWithObserver(observer, () => handler(ctx));
    return response;
  } catch (err) {
    thrown = true;
    throw err;
  } finally {
    const endDate = nowFn();
    const durationMs = Math.max(0, endDate.getTime() - startedMs);
    const ok = thrown
      ? false
      : explicitOk ?? (response !== undefined && response.status >= 200 && response.status < 300);
    const finalErrorCount = !ok && errorCount === 0 ? 1 : errorCount;

    const recordOpts: RecordCronRunOptions =
      opts && 'redis' in opts ? { now: endDate, redis: opts.redis } : { now: endDate };
    const flushOpts =
      opts && 'redis' in opts ? { now: endDate, redis: opts.redis } : { now: endDate };

    const persist = (): Promise<void> =>
      Promise.allSettled([
        recordCronRun(job, { ok, durationMs, errorCount: finalErrorCount }, recordOpts),
        observer.flush(flushOpts),
      ]).then(() => undefined);

    const scheduleFn = opts?.schedule ?? after;
    let scheduled = false;
    try {
      scheduleFn(() => persist());
      scheduled = true;
    } catch {
      scheduled = false;
    }

    if (!scheduled) {
      await raceWithTimeout(persist(), opts?.timeoutMs ?? CRON_RECORD_TIMEOUT_MS);
    }
  }
}
