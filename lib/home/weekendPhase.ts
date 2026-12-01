/**
 * Pure weekend phase resolver for the home page (Faz 21.6).
 *
 * Keeps the hero, season completion counter, winner card, and live panel on
 * ONE definition of race completion — never incrementing completed races or
 * replacing the previous winner with "results pending" while a race is still
 * inside its live window.
 *
 * Ingestion (`sync-f1`) keeps using `lib/f1Calendar.ts`'s `isRaceDone` so cron
 * timing is unchanged.
 */

import { RACE_LIVE_WINDOW_MS, raceStartMs, type CalendarRace } from '@/lib/f1Calendar';

/** How long after race finish the hero stays in the post-race story (`after`) phase. */
export const AFTER_RACE_WINDOW_MS = 72 * 60 * 60 * 1000;

export type WeekendPhase = 'before' | 'live' | 'after' | 'idle';

export interface WeekendPhaseOptions {
  /** Round numbers whose official/provisional race classification is already published. */
  publishedRounds?: ReadonlySet<number>;
}

export interface WeekendPhaseResult {
  phase: WeekendPhase;
  /** Primary race for the active phase (live race, just-finished race in `after`, or next upcoming race in `before`). */
  race: CalendarRace | null;
  /** Next race that has not completed yet, if any remain in the calendar. */
  nextRace: CalendarRace | null;
  /** Most recently completed race (past start + RACE_LIVE_WINDOW_MS, or with published classification after start). */
  lastCompletedRace: CalendarRace | null;
  /** Number of completed races in the calendar. */
  completedCount: number;
}

function roundNumberOf(race: CalendarRace): number | null {
  const n = Number(race.round);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/**
 * True when the race has finished from the viewer's perspective:
 * either the 4-hour live window after lights-out has elapsed, or a race
 * classification has already been published after lights-out.
 */
export function isRaceCompleted(
  race: CalendarRace,
  nowMs: number,
  options?: WeekendPhaseOptions,
): boolean {
  const start = raceStartMs(race);
  if (start === null) return false;
  if (nowMs >= start + RACE_LIVE_WINDOW_MS) return true;
  if (nowMs >= start) {
    const r = roundNumberOf(race);
    if (r !== null && options?.publishedRounds?.has(r)) return true;
  }
  return false;
}

/**
 * Resolves the home hero phase (`before` | `live` | `after` | `idle`) and the
 * matching races from the clock and season calendar. Pure and deterministic.
 */
export function weekendPhase(
  now: Date | number,
  calendar: readonly CalendarRace[] | null | undefined,
  options?: WeekendPhaseOptions,
): WeekendPhaseResult {
  const nowMs = typeof now === 'number' ? now : now.getTime();
  if (!calendar || calendar.length === 0) {
    return { phase: 'idle', race: null, nextRace: null, lastCompletedRace: null, completedCount: 0 };
  }

  const sorted = [...calendar].sort((a, b) => Number(a.round ?? 0) - Number(b.round ?? 0));
  const completed: CalendarRace[] = [];
  let liveRace: CalendarRace | null = null;
  let nextRace: CalendarRace | null = null;

  for (const race of sorted) {
    const start = raceStartMs(race);
    if (start === null) continue;
    if (isRaceCompleted(race, nowMs, options)) {
      completed.push(race);
      continue;
    }
    if (nowMs >= start && nowMs < start + RACE_LIVE_WINDOW_MS) {
      liveRace = race;
      continue;
    }
    if (!nextRace && nowMs < start) {
      nextRace = race;
    }
  }

  const lastCompletedRace = completed.length > 0 ? completed[completed.length - 1] : null;
  const completedCount = completed.length;

  if (liveRace) {
    return {
      phase: 'live',
      race: liveRace,
      nextRace: nextRace ?? liveRace,
      lastCompletedRace,
      completedCount,
    };
  }

  if (lastCompletedRace) {
    const lastStart = raceStartMs(lastCompletedRace);
    if (lastStart !== null) {
      const finishMs = Math.min(nowMs, lastStart + RACE_LIVE_WINDOW_MS);
      const elapsedSinceFinish = nowMs - finishMs;
      // Only treat as `after` within 72h of race finish (and before the next race's lights-out).
      if (elapsedSinceFinish >= 0 && elapsedSinceFinish <= AFTER_RACE_WINDOW_MS) {
        return {
          phase: 'after',
          race: lastCompletedRace,
          nextRace,
          lastCompletedRace,
          completedCount,
        };
      }
    }
  }

  if (nextRace) {
    return {
      phase: 'before',
      race: nextRace,
      nextRace,
      lastCompletedRace,
      completedCount,
    };
  }

  return {
    phase: 'idle',
    race: lastCompletedRace,
    nextRace: null,
    lastCompletedRace,
    completedCount,
  };
}
