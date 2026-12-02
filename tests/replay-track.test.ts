import { describe, expect, it } from 'vitest';
import {
  buildTrackLut,
  normalizeTrackPoints,
  progressToPoint,
  projectPointToProgress,
  TRACK_LUT_SIZE,
  trackPointsToSvgPath,
} from '@/lib/replay/track';

describe('Replay track geometry & LUT (S11.4)', () => {
  const square: Array<[number, number]> = [
    [0, 0],
    [100, 0],
    [100, 100],
    [0, 100],
  ];

  it('normalizes arbitrary coordinates into 0..1000 preserving aspect ratio', () => {
    const norm = normalizeTrackPoints(square, 100);
    expect(norm).toHaveLength(4);
    for (const [x, y] of norm) {
      expect(x).toBeGreaterThanOrEqual(50);
      expect(x).toBeLessThanOrEqual(950);
      expect(y).toBeGreaterThanOrEqual(50);
      expect(y).toBeLessThanOrEqual(950);
    }
    expect(trackPointsToSvgPath(norm)).toMatch(/^M.*Z$/);
  });

  it('wraps progress seamlessly across the start/finish line and projects points accurately', () => {
    const norm = normalizeTrackPoints(square, 100);
    const lut = buildTrackLut(norm);
    expect(lut.size).toBe(TRACK_LUT_SIZE);
    expect(lut.totalLength).toBeGreaterThan(0);

    const p0 = progressToPoint(lut, 0);
    const p1 = progressToPoint(lut, 1);
    const pNeg = progressToPoint(lut, -0.0001);
    expect(Math.hypot(p0.x - p1.x, p0.y - p1.y)).toBeLessThan(1);
    expect(Math.hypot(p0.x - pNeg.x, p0.y - pNeg.y)).toBeLessThan(2);

    const pMid = progressToPoint(lut, 0.5);
    const projected = projectPointToProgress(lut, pMid.x, pMid.y);
    expect(projected.progress).toBeCloseTo(0.5, 2);
    expect(projected.dist).toBeLessThan(2);
  });
});
