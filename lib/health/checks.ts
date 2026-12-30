/**
 * Shared system health status evaluators (Contract S5 / Faz 26 §4.2 & Faz 33 §3).
 *
 * Single source of truth for check thresholds so `getSystemReport` and
 * `/api/health` always produce identical check statuses for the same inputs.
 * Pure functions — no I/O, never throw.
 */

import { z } from 'zod';
import { QSTASH_SCHEDULES, runsPerDay } from '@/lib/cron/qstashSchedules';
import { CRON_JOBS, type CronJobId, type CronLastRun } from '@/lib/cron/runRecord';
import { RACE_LIVE_WINDOW_MS, raceStartMs, type CalendarRace } from '@/lib/f1Calendar';
import type { ReplayIndex } from '@/lib/replay/pack';
import { evaluateReplayHealth } from '@/lib/watch/replay';

export const CHECK_STATUSES = ['ok', 'late', 'down', 'unknown'] as const;
export type CheckStatus = (typeof CHECK_STATUSES)[number];

export const CheckStatusSchema = z.enum(CHECK_STATUSES);

export const SystemChecksSchema = z.strictObject({
  f1: CheckStatusSchema,
  news: CheckStatusSchema,
  media: CheckStatusSchema,
  db: CheckStatusSchema,
  story: CheckStatusSchema,
  replay: CheckStatusSchema,
});

export type SystemChecks = z.infer<typeof SystemChecksSchema>;

/** Story watchdog window: missing race_stories between race finish + 2h and + 72h -> down. */
export const STORY_CHECK_AFTER_FINISH_MS = 2 * 60 * 60 * 1_000;
export const STORY_CHECK_UNTIL_FINISH_MS = 72 * 60 * 60 * 1_000;

/** Consecutive failed runs threshold for marking a cron job `down`. */
export const JOB_DOWN_FAILS = 3;
/** Age multiplier of schedule interval after which a job is `late`. */
export const JOB_LATE_MULTIPLIER = 2;
/** Age multiplier of schedule interval after which a job is `down`. */
export const JOB_DOWN_MULTIPLIER = 6;

/**
 * Derives each cron job's expected interval (seconds) from `QSTASH_SCHEDULES`.
 * Public job labels are the schedule ids with the `apex-` prefix removed
 * (never route paths).
 */
export function getCronJobIntervalsS(): Map<CronJobId, number> {
  const map = new Map<CronJobId, number>();
  const allowed = new Set<string>(CRON_JOBS);

  for (const schedule of QSTASH_SCHEDULES) {
    const label = schedule.id.startsWith('apex-')
      ? schedule.id.slice('apex-'.length)
      : schedule.id;
    if (!allowed.has(label)) continue;
    const perDay = runsPerDay(schedule.cron);
    if (perDay > 0) {
      map.set(label as CronJobId, Math.round(86_400 / perDay));
    }
  }
  return map;
}

/**
 * Evaluates a scheduled cron job's health:
 * - Redis unavailable or no recorded run -> `unknown`
 * - `fails >= 3` -> `down`
 * - No recorded `okAt` -> `unknown`
 * - `now - okAt > 6 * everyS` -> `down`
 * - `now - okAt > 2 * everyS` -> `late`
 * - Otherwise -> `ok`
 */
export function evaluateJobCheck(
  lastRun: CronLastRun | null,
  everyS: number | undefined,
  nowMs: number,
  redisAvailable: boolean,
): CheckStatus {
  if (!redisAvailable || !lastRun || !everyS || everyS <= 0) {
    return 'unknown';
  }
  if (lastRun.fails >= JOB_DOWN_FAILS) {
    return 'down';
  }
  if (!lastRun.okAt) {
    return 'unknown';
  }
  const okMs = Date.parse(lastRun.okAt);
  if (!Number.isFinite(okMs)) {
    return 'unknown';
  }
  const ageMs = Math.max(0, nowMs - okMs);
  const everyMs = everyS * 1_000;
  if (ageMs > JOB_DOWN_MULTIPLIER * everyMs) return 'down';
  if (ageMs > JOB_LATE_MULTIPLIER * everyMs) return 'late';
  return 'ok';
}

/** Returns rounds whose race finished between 2h and 72h ago at `nowMs`. */
export function roundsInStoryCheckWindow(
  races: readonly CalendarRace[],
  nowMs: number,
): number[] {
  const due: number[] = [];
  for (const race of races) {
    const round = Number(race.round);
    const start = raceStartMs(race);
    if (!Number.isInteger(round) || round <= 0 || start === null) continue;
    const finishMs = start + RACE_LIVE_WINDOW_MS;
    const elapsed = nowMs - finishMs;
    if (elapsed >= STORY_CHECK_AFTER_FINISH_MS && elapsed <= STORY_CHECK_UNTIL_FINISH_MS) {
      due.push(round);
    }
  }
  return due;
}

/**
 * Evaluates the `story` check (Faz 26 §4.2):
 * Missing `race_stories` row for any race in `[finish + 2h, finish + 72h]` -> `down`,
 * otherwise `ok`. Returns `unknown` when calendar or story presence cannot be read.
 */
export function evaluateStoryCheck(
  races: readonly CalendarRace[] | null,
  presentStoryRounds: ReadonlySet<number> | null,
  nowMs: number,
): CheckStatus {
  if (races === null) return 'unknown';
  const dueRounds = roundsInStoryCheckWindow(races, nowMs);
  if (dueRounds.length === 0) return 'ok';
  if (presentStoryRounds === null) return 'unknown';
  return dueRounds.every((round) => presentStoryRounds.has(round)) ? 'ok' : 'down';
}

export interface EvaluateSystemChecksInput {
  nowMs: number;
  redisAvailable: boolean;
  lastRuns: ReadonlyMap<CronJobId, CronLastRun | null>;
  dbStatus: CheckStatus;
  races: readonly CalendarRace[] | null;
  presentStoryRounds: ReadonlySet<number> | null;
  replayIndex: ReplayIndex | null;
  intervalsS?: ReadonlyMap<CronJobId, number>;
}

/**
 * Computes all six public health checks using the single shared threshold set.
 */
export function evaluateSystemChecks(input: EvaluateSystemChecksInput): SystemChecks {
  const intervals = input.intervalsS ?? getCronJobIntervalsS();

  const f1 = evaluateJobCheck(
    input.lastRuns.get('sync-f1') ?? null,
    intervals.get('sync-f1'),
    input.nowMs,
    input.redisAvailable,
  );
  const news = evaluateJobCheck(
    input.lastRuns.get('sync-news') ?? null,
    intervals.get('sync-news'),
    input.nowMs,
    input.redisAvailable,
  );
  const media = evaluateJobCheck(
    input.lastRuns.get('sync-media') ?? null,
    intervals.get('sync-media'),
    input.nowMs,
    input.redisAvailable,
  );

  const story = evaluateStoryCheck(input.races, input.presentStoryRounds, input.nowMs);
  const replay: CheckStatus =
    input.races === null
      ? 'unknown'
      : evaluateReplayHealth({
          races: input.races,
          index: input.replayIndex,
          nowMs: input.nowMs,
        }).status;

  return {
    f1,
    news,
    media,
    db: input.dbStatus,
    story,
    replay,
  };
}
