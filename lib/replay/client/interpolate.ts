import {
  decodeMotionValue,
  MOTION_MISSING,
  type DecodedMotionChunk,
} from '@/lib/replay/motionCodec';
import { progressToPoint, type TrackLut } from '@/lib/replay/track';

/**
 * Pure car-position interpolator for 60 fps Canvas rendering (Faz 32 / Contract S11.4).
 *
 * - Samples at `renderT = max(0, playerT - 0.5 * speed)` so interpolation always
 *   brackets two real samples without extrapolation jitter.
 * - Handles start/finish wrap-around (`0.98 -> 0.02`) along the shortest forward arc.
 * - On `0xFFFF` missing sample, holds last known position for up to 3 seconds and
 *   marks `stale: true` so the canvas dims the marker gracefully.
 */

export interface InterpolatedCar {
  driverNumber: number;
  x: number;
  y: number;
  progress: number;
  offLine: boolean;
  drs: boolean;
  stale: boolean;
}

const MISSING_HOLD_MS = 3_000;

/** Interpolates progress on `[0, 1)` along the shortest modular arc (handles lap wrap-around). */
export function lerpWrappedProgress(p0: number, p1: number, alpha: number): number {
  let diff = p1 - p0;
  if (diff < -0.5) diff += 1;
  else if (diff > 0.5) diff -= 1;
  return (((p0 + diff * alpha) % 1) + 1) % 1;
}

function readSampleAt(
  chunks: ReadonlyMap<number, DecodedMotionChunk>,
  chunkS: number,
  carIndex: number,
  sampleTimeMs: number,
): { raw: number; dtMs: number; alpha: number; nextRaw: number } | null {
  const chunkIdx = Math.max(0, Math.floor(sampleTimeMs / (chunkS * 1000)));
  const chunk = chunks.get(chunkIdx);
  if (!chunk || carIndex < 0 || carIndex >= chunk.carCount) return null;

  const localMs = Math.max(0, sampleTimeMs - chunk.t0Ms);
  const exactIdx = localMs / chunk.dtMs;
  const i0 = Math.min(chunk.sampleCount - 1, Math.floor(exactIdx));
  const alpha = Math.min(1, Math.max(0, exactIdx - i0));
  const raw = chunk.values.at(i0 * chunk.carCount + carIndex) ?? MOTION_MISSING;

  let nextRaw = raw;
  if (i0 + 1 < chunk.sampleCount) {
    nextRaw = chunk.values.at((i0 + 1) * chunk.carCount + carIndex) ?? MOTION_MISSING;
  } else {
    const nextChunk = chunks.get(chunkIdx + 1);
    if (nextChunk && carIndex < nextChunk.carCount) {
      nextRaw = nextChunk.values.at(carIndex) ?? MOTION_MISSING;
    }
  }

  return { raw, dtMs: chunk.dtMs, alpha, nextRaw };
}

export function interpolateCarsAt(opts: {
  cars: readonly number[];
  chunks: ReadonlyMap<number, DecodedMotionChunk>;
  chunkS: number;
  lut: TrackLut;
  playerT: number;
  speed: number;
  reducedMotion?: boolean;
}): InterpolatedCar[] {
  const { cars, chunks, chunkS, lut, playerT, speed, reducedMotion = false } = opts;
  const effectiveT = reducedMotion
    ? Math.floor(playerT)
    : Math.max(0, playerT - 0.5 * speed);
  const renderMs = effectiveT * 1000;

  const out: InterpolatedCar[] = [];
  for (let ci = 0; ci < cars.length; ci++) {
    const driverNumber = cars.at(ci);
    if (driverNumber === undefined) continue;

    const sample = readSampleAt(chunks, chunkS, ci, renderMs);
    if (!sample) continue;

    const d0 = decodeMotionValue(sample.raw);
    const d1 = decodeMotionValue(sample.nextRaw);

    if (d0 && d1) {
      const progress = reducedMotion
        ? d0.progress
        : lerpWrappedProgress(d0.progress, d1.progress, sample.alpha);
      const pt = progressToPoint(lut, progress);
      out.push({
        driverNumber,
        x: pt.x,
        y: pt.y,
        progress,
        offLine: d0.offLine,
        drs: d0.drs,
        stale: false,
      });
      continue;
    }

    if (d0) {
      const pt = progressToPoint(lut, d0.progress);
      out.push({
        driverNumber,
        x: pt.x,
        y: pt.y,
        progress: d0.progress,
        offLine: d0.offLine,
        drs: d0.drs,
        stale: false,
      });
      continue;
    }

    // Missing sample (`0xFFFF`): look back up to 3s for last known valid sample.
    let foundStale = false;
    for (let backMs = 500; backMs <= MISSING_HOLD_MS; backMs += 500) {
      if (renderMs - backMs < 0) break;
      const prev = readSampleAt(chunks, chunkS, ci, renderMs - backMs);
      const dp = prev ? decodeMotionValue(prev.raw) : null;
      if (dp) {
        const pt = progressToPoint(lut, dp.progress);
        out.push({
          driverNumber,
          x: pt.x,
          y: pt.y,
          progress: dp.progress,
          offLine: dp.offLine,
          drs: false,
          stale: true,
        });
        foundStale = true;
        break;
      }
    }
    if (!foundStale) continue;
  }

  return out;
}
