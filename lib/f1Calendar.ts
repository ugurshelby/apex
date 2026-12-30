/**
 * F1 Temporal Single Source of Truth (no hardcoding).
 *
 * Every season/round/"which season is current" decision flows through here.
 * No other file hardcodes the season year, driver list, or team list.
 *
 * This module is intentionally DEPENDENCY-FREE (a leaf): it does pure temporal
 * reasoning from the system clock and from calendar data PASSED IN by callers.
 * It does not import the data layer, so `lib/data/f1.ts` can depend on it
 * without a cycle.
 */

/** Locale tag + session names kept inline so this module stays dependency-free. */
function intlTag(locale?: string): string {
  return locale === 'tr' ? 'tr-TR' : 'en-GB';
}
function sessionLabel(id: string, fallback: string, locale?: string): string {
  if (locale !== 'tr') return fallback;
  if (id === 'qualifying') return 'Sıralama';
  if (id === 'race') return 'Yarış';
  return fallback;
}

/** Earliest season we backfill (F1DB historical seed lower bound). */
export const F1_SEASON_MIN = 1950;

/** Month (UTC, 0-based) in which the next season takes over: March, when racing starts again. */
const SEASON_ROLLOVER_MONTH = 2;

/**
 * Season shown at a given moment. January and February still belong to the finished season:
 * the new one has no results and often no published calendar yet, so rolling over at New Year
 * would replace full pages with empty ones.
 */
export function seasonAt(date: Date): number {
  const year = date.getUTCFullYear();
  return date.getUTCMonth() < SEASON_ROLLOVER_MONTH ? year - 1 : year;
}

/** Current season, derived from the clock — never hardcoded. */
export const CURRENT_SEASON: number = seasonAt(new Date());

/** Last season with DRS; the 2026 regulations removed it (OpenF1 2026 returns `drs: null`). */
export const DRS_LAST_SEASON = 2025;

export function seasonHasDrs(season: number): boolean {
  return season <= DRS_LAST_SEASON;
}

/** Minimal shape of an Ergast/Jolpica race (only what temporal helpers need). */
export interface CalendarCircuit {
  circuitId?: string;
  circuitName?: string;
  url?: string;
  Location?: {
    lat?: string;
    long?: string;
    locality?: string;
    country?: string;
  };
}

/** Ergast/Jolpica session slot (practice, qualifying, sprint, race). */
export interface SessionSlot {
  date?: string; // YYYY-MM-DD
  time?: string; // HH:mm:ssZ
}

export interface CalendarRace {
  round?: string | number;
  date?: string; // YYYY-MM-DD
  time?: string; // HH:mm:ssZ — race green-light start (Ergast convention)
  raceName?: string;
  Circuit?: CalendarCircuit;
  FirstPractice?: SessionSlot;
  SecondPractice?: SessionSlot;
  ThirdPractice?: SessionSlot;
  Qualifying?: SessionSlot;
  Sprint?: SessionSlot;
}

export interface WeekendSessionChip {
  id: string;
  label: string;
  /** UTC-formatted fallback ("Friday 04:30") — used for SSR paint before the client swaps to visitor-local time. */
  when: string;
  /** UTC epoch ms — client components convert this to the viewer's own timezone. */
  startMs: number;
}

function formatSessionWhen(slot: SessionSlot, locale?: string): string | null {
  if (!slot.date) return null;
  const iso = slot.time ? `${slot.date}T${slot.time}` : `${slot.date}T12:00:00Z`;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  const d = new Date(t);
  const weekday = d.toLocaleDateString(intlTag(locale), { weekday: 'long', timeZone: 'UTC' });
  const clock = d.toLocaleTimeString(intlTag(locale), {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'UTC',
  });
  return `${weekday} ${clock}`;
}

/** Practice / quali / race chips for the homepage weekend telemetry bar. */
export function weekendSessionChips(race: CalendarRace | null | undefined, locale?: string): WeekendSessionChip[] {
  if (!race) return [];
  const slots: Array<[string, string, SessionSlot | undefined]> = [
    ['fp1', 'FP1', race.FirstPractice],
    ['fp2', 'FP2', race.SecondPractice],
    ['fp3', 'FP3', race.ThirdPractice],
    ['qualifying', 'Qualifying', race.Qualifying],
    ['sprint', 'Sprint', race.Sprint],
    ['race', 'Race', { date: race.date, time: race.time }],
  ];
  const out: WeekendSessionChip[] = [];
  for (const [id, label, slot] of slots) {
    if (!slot) continue;
    const when = formatSessionWhen(slot, locale);
    const startMs = sessionStartMs(slot);
    if (!when || startMs === null) continue;
    out.push({ id, label: sessionLabel(id, label, locale), when, startMs });
  }
  // Chronological: on sprint weekends qualifying can come after the sprint or before it, depending on the format year.
  return out.sort((a, b) => a.startMs - b.startMs);
}

/** UTC epoch ms for a session start, or null when the slot is unusable. */
export function sessionStartMs(slot: SessionSlot | undefined): number | null {
  if (!slot?.date) return null;
  const iso = slot.time ? `${slot.date}T${slot.time}` : `${slot.date}T12:00:00Z`;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
}

/** Race green-light start (Ergast `date` + `time`). */
export function raceStartMs(race: CalendarRace): number | null {
  if (!race?.date) return null;
  const iso = race.time ? `${race.date}T${race.time}` : `${race.date}T12:00:00Z`;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
}

/** @deprecated Ergast `time` is race start, not end — prefer `raceStartMs` + buffers in syncSchedule. */
function raceEnd(race: CalendarRace): number {
  const start = raceStartMs(race);
  return start ?? NaN;
}

/**
 * Has this race finished as of `now`? Mirrors the legacy `isRaceDone` guard so
 * ingestion never fetches round data before the race is over.
 */
export function isRaceDone(race: CalendarRace, now: Date = new Date()): boolean {
  const end = raceEnd(race);
  if (Number.isNaN(end)) return false;
  return end < now.getTime();
}

/**
 * Are we within a race weekend? Heuristic: the race date is within ±2 days of
 * `now` (covers practice Fri → race Sun). Requires a calendar; without one we
 * conservatively return false.
 */
const RACE_WEEKEND_WINDOW_MS = 2 * 24 * 60 * 60 * 1000;

/** True when `now` is within ±2 days of this race's scheduled date. */
export function isRoundWeekend(
  race: CalendarRace,
  now: Date = new Date(),
): boolean {
  if (!race.date) return false;
  const dayStart = new Date(`${race.date}T00:00:00Z`).getTime();
  if (Number.isNaN(dayStart)) return false;
  return Math.abs(dayStart - now.getTime()) <= RACE_WEEKEND_WINDOW_MS;
}

export function isRaceWeekend(
  races: CalendarRace[] | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!races?.length) return false;
  return races.some((r) => isRoundWeekend(r, now));
}

/** Duration after race start during which the UI treats the race as "live". */
export const RACE_LIVE_WINDOW_MS = 4 * 60 * 60 * 1000;

/** Typical live session windows by weekend slot (includes red-flag/post-session buffer). */
export function getSessionDurationMs(sessionId: string): number {
  switch (sessionId) {
    case 'race':
      return RACE_LIVE_WINDOW_MS;
    case 'qualifying':
    case 'sprint':
      return 90 * 60 * 1000;
    case 'fp1':
    case 'fp2':
    case 'fp3':
    default:
      return 75 * 60 * 1000;
  }
}

export type WeekendSessionState = 'done' | 'live' | 'next' | 'upcoming';

export interface WeekendSessionStatus extends WeekendSessionChip {
  state: WeekendSessionState;
  endMs: number;
}

/**
 * Classifies every chronological session chip in a Grand Prix weekend as
 * `done`, `live`, `next`, or `upcoming` relative to `nowMs`. Works identically
 * across Practice (FP1–FP3), Sprint, Qualifying, and Race for any round.
 */
export function getWeekendSessionsWithState(
  chips: WeekendSessionChip[],
  nowMs: number,
  options?: { isHistorical?: boolean },
): WeekendSessionStatus[] {
  const isHistorical = options?.isHistorical === true;
  let nextAssigned = false;

  return chips.map((chip) => {
    const endMs = chip.startMs + getSessionDurationMs(chip.id);
    if (isHistorical) {
      return { ...chip, endMs, state: 'done' };
    }
    if (nowMs >= chip.startMs && nowMs < endMs) {
      return { ...chip, endMs, state: 'live' };
    }
    if (nowMs >= endMs) {
      return { ...chip, endMs, state: 'done' };
    }
    if (!nextAssigned) {
      nextAssigned = true;
      return { ...chip, endMs, state: 'next' };
    }
    return { ...chip, endMs, state: 'upcoming' };
  });
}

/** Returns whichever weekend session (FP1–FP3, Sprint, Qualifying, Race) is currently live. */
export function getActiveWeekendSession(
  chips: WeekendSessionChip[],
  nowMs: number,
  options?: { isHistorical?: boolean },
): WeekendSessionStatus | null {
  return getWeekendSessionsWithState(chips, nowMs, options).find((s) => s.state === 'live') ?? null;
}

export type RaceCountdownPhase = 'countdown' | 'live' | 'completed';

/** Countdown UI phase relative to race start and the live window. */
export function getRaceCountdownPhase(
  targetMs: number,
  nowMs: number,
): RaceCountdownPhase {
  if (!Number.isFinite(targetMs)) return 'completed';
  if (nowMs < targetMs) return 'countdown';
  if (nowMs < targetMs + RACE_LIVE_WINDOW_MS) return 'live';
  return 'completed';
}

/** Race currently in the live window, if any (latest by round). */
export function getLiveRace(
  races: CalendarRace[] | null | undefined,
  now: Date = new Date(),
): CalendarRace | null {
  if (!races?.length) return null;
  const nowMs = now.getTime();
  const live = races
    .filter((r) => {
      const start = raceStartMs(r);
      return start != null && getRaceCountdownPhase(start, nowMs) === 'live';
    })
    .sort((a, b) => Number(b.round ?? 0) - Number(a.round ?? 0));
  return live[0] ?? null;
}

/** Live race when in the post-start window; otherwise the next upcoming race. */
export function getLiveOrNextRace(
  races: CalendarRace[] | null | undefined,
  now: Date = new Date(),
): CalendarRace | null {
  return getLiveRace(races, now) ?? getNextRace(races, now);
}

/** Next not-yet-finished race (earliest by round) from a calendar. */
export function getNextRace(
  races: CalendarRace[] | null | undefined,
  now: Date = new Date(),
): CalendarRace | null {
  if (!races?.length) return null;
  const upcoming = races
    .filter((r) => !isRaceDone(r, now))
    .sort((a, b) => Number(a.round ?? 0) - Number(b.round ?? 0));
  return upcoming[0] ?? null;
}

/** Most recent finished race (latest by round) from a calendar. */
export function getLastFinishedRace(
  races: CalendarRace[] | null | undefined,
  now: Date = new Date(),
): CalendarRace | null {
  if (!races?.length) return null;
  const done = races
    .filter((r) => isRaceDone(r, now))
    .sort((a, b) => Number(b.round ?? 0) - Number(a.round ?? 0));
  return done[0] ?? null;
}
