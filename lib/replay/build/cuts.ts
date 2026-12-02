import { classifyRaceControlSignal } from '@/lib/pulse/raceControl';
import type { RawLiveLap, RawLiveRaceControl } from '@/lib/live/source';
import type { ReplayChapter, ReplayCut } from '@/lib/replay/pack';

/**
 * Pure red-flag cut compression and chapter derivation (Faz 32 / Contract S11.2 §4.2).
 *
 * - Red-flag suspensions longer than 60 seconds are compressed down to 60 seconds
 *   so replay viewers never wait 35 minutes on a frozen pit lane.
 * - Chapters mark key race phases on the scrubber (`start`, `sc`, `vsc`, `red`,
 *   `restart`, `final_laps`, `finish`).
 */

export const MAX_RED_FLAG_HOLD_S = 60;
export const PRE_LIGHTS_OUT_S = 120;
export const START_OFFSET_BEFORE_LIGHTS_S = 10;

interface RawCutInterval {
  rawStartMs: number;
  rawEndMs: number;
  removedMs: number;
  packAtS: number;
}

function parseMs(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Detects red-flag intervals exceeding `MAX_RED_FLAG_HOLD_S` and computes
 * both public `manifest.cuts` and internal mapping intervals.
 */
export function detectRedFlagCuts(
  raceControl: readonly RawLiveRaceControl[],
  t0RawMs: number,
): { cuts: ReplayCut[]; intervals: RawCutInterval[] } {
  const sorted = [...raceControl]
    .map((m) => ({ msg: m, ms: parseMs(m.date) }))
    .filter((x): x is { msg: RawLiveRaceControl; ms: number } => x.ms !== null)
    .sort((a, b) => a.ms - b.ms);

  const intervals: RawCutInterval[] = [];
  const cuts: ReplayCut[] = [];
  let cumulativeRemovedMs = 0;
  let redStartMs: number | null = null;

  for (const { msg, ms } of sorted) {
    const kind = classifyRaceControlSignal({
      date: msg.date,
      lap: msg.lap_number,
      category: msg.category,
      flag: msg.flag,
      message: msg.message,
    });
    if (kind === 'red_flag' && redStartMs === null) {
      redStartMs = ms;
      continue;
    }
    if (redStartMs !== null && kind === 'restart') {
      const holdMs = MAX_RED_FLAG_HOLD_S * 1000;
      const totalSpanMs = ms - redStartMs;
      if (totalSpanMs > holdMs) {
        const cutStartRawMs = redStartMs + holdMs;
        const removedMs = Math.floor((totalSpanMs - holdMs) / 1000) * 1000;
        if (removedMs >= 1000) {
          const packAtS = Math.max(0, Math.round((cutStartRawMs - t0RawMs - cumulativeRemovedMs) / 1000));
          const removedS = Math.round(removedMs / 1000);
          intervals.push({
            rawStartMs: cutStartRawMs,
            rawEndMs: cutStartRawMs + removedMs,
            removedMs,
            packAtS,
          });
          cuts.push({ at: packAtS, removedS });
          cumulativeRemovedMs += removedMs;
        }
      }
      redStartMs = null;
    }
  }

  return { cuts, intervals };
}

/** Maps a raw UTC timestamp (ms) into cut-adjusted pack time (ms since `t = 0`). */
export function mapRawTimeToPackMs(
  rawMs: number,
  t0RawMs: number,
  intervals: readonly RawCutInterval[],
): number {
  let removedBefore = 0;
  for (const cut of intervals) {
    if (rawMs <= cut.rawStartMs) break;
    if (rawMs >= cut.rawEndMs) {
      removedBefore += cut.removedMs;
    } else {
      // Timestamps inside the removed slice collapse to the cut boundary.
      removedBefore += rawMs - cut.rawStartMs;
      break;
    }
  }
  return Math.round(rawMs - t0RawMs - removedBefore);
}

/** Derives sorted scrubber chapters from race control, laps, and race bounds. */
export function deriveChapters(opts: {
  raceControl: readonly RawLiveRaceControl[];
  laps: readonly RawLiveLap[];
  t0RawMs: number;
  startT: number;
  durationS: number;
  totalLaps: number;
  intervals: readonly RawCutInterval[];
}): ReplayChapter[] {
  const { raceControl, laps, t0RawMs, startT, durationS, totalLaps, intervals } = opts;
  const chapters: ReplayChapter[] = [{ id: 'start', t: startT, kind: 'start', lap: 1 }];

  const sortedRc = [...raceControl]
    .map((msg) => ({ msg, ms: parseMs(msg.date) }))
    .filter((x): x is { msg: RawLiveRaceControl; ms: number } => x.ms !== null)
    .sort((a, b) => a.ms - b.ms);

  let scCount = 0;
  let vscCount = 0;
  let redCount = 0;
  let restartCount = 0;
  let finishChapterAdded = false;
  let inRed = false;

  for (const { msg, ms } of sortedRc) {
    const kind = classifyRaceControlSignal({
      date: msg.date,
      lap: msg.lap_number,
      category: msg.category,
      flag: msg.flag,
      message: msg.message,
    });
    const tS = Math.min(durationS, Math.max(0, Math.round(mapRawTimeToPackMs(ms, t0RawMs, intervals) / 1000)));
    const lap = typeof msg.lap_number === 'number' && msg.lap_number > 0 ? msg.lap_number : undefined;

    if (kind === 'sc_deployed') {
      scCount += 1;
      chapters.push({ id: `sc-${String(scCount)}`, t: tS, kind: 'sc', ...(lap ? { lap } : {}) });
    } else if (kind === 'vsc_deployed') {
      vscCount += 1;
      chapters.push({ id: `vsc-${String(vscCount)}`, t: tS, kind: 'vsc', ...(lap ? { lap } : {}) });
    } else if (kind === 'red_flag') {
      inRed = true;
      redCount += 1;
      chapters.push({ id: `red-${String(redCount)}`, t: tS, kind: 'red', ...(lap ? { lap } : {}) });
    } else if (kind === 'restart' && inRed) {
      inRed = false;
      restartCount += 1;
      chapters.push({
        id: `restart-${String(restartCount)}`,
        t: tS,
        kind: 'restart',
        ...(lap ? { lap } : {}),
      });
    } else if (kind === 'chequered' && !finishChapterAdded) {
      finishChapterAdded = true;
      chapters.push({ id: 'finish', t: tS, kind: 'finish', ...(lap ? { lap } : {}) });
    }
  }

  // Final 5 laps chapter when lap data reaches `totalLaps - 4`.
  const finalLapTarget = Math.max(2, totalLaps - 4);
  const finalLapCandidates = laps
    .filter((l) => l.lap_number === finalLapTarget && l.date_start)
    .map((l) => parseMs(l.date_start))
    .filter((ms): ms is number => ms !== null)
    .sort((a, b) => a - b);
  const firstFinalLapMs = finalLapCandidates.at(0);
  if (firstFinalLapMs !== undefined) {
    const tS = Math.min(
      durationS,
      Math.max(0, Math.round(mapRawTimeToPackMs(firstFinalLapMs, t0RawMs, intervals) / 1000)),
    );
    chapters.push({ id: 'final-laps', t: tS, kind: 'final_laps', lap: finalLapTarget });
  }

  if (!finishChapterAdded) {
    chapters.push({ id: 'finish', t: Math.max(startT, durationS - 60), kind: 'finish', lap: totalLaps });
  }

  // Deduplicate close chapters of the same kind and sort ascending by `t`.
  chapters.sort((a, b) => a.t - b.t || a.id.localeCompare(b.id));
  const deduped: ReplayChapter[] = [];
  for (const ch of chapters) {
    const prev = deduped.at(-1);
    if (prev && prev.kind === ch.kind && Math.abs(ch.t - prev.t) < 20) continue;
    deduped.push(ch);
  }
  return deduped;
}
