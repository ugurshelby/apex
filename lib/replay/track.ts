/**
 * Track centerline normalization, 2048-entry arc-length LUT, and progress <-> (x, y)
 * projection (Faz 32 / Contract S11.4).
 *
 * All track coordinates are normalized to a `[0, 1000]` box with preserved aspect
 * ratio and safe visual padding so SVG and Canvas overlays align pixel-for-pixel.
 */

export const TRACK_BOX_SIZE = 1000;
export const TRACK_PADDING = 56;
export const TRACK_LUT_SIZE = 2048;

export type TrackPoint = readonly [number, number];

export interface TrackLut {
  readonly size: number;
  readonly xs: Float32Array;
  readonly ys: Float32Array;
  readonly totalLength: number;
}

/** Uniformly downsamples a closed polyline to at most `maxPoints` vertices. */
export function downsamplePoints(points: readonly TrackPoint[], maxPoints: number): Array<[number, number]> {
  if (points.length <= maxPoints) {
    return points.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]);
  }
  const out: Array<[number, number]> = [];
  const step = points.length / maxPoints;
  for (let i = 0; i < maxPoints; i++) {
    const idx = Math.min(points.length - 1, Math.floor(i * step));
    const pt = points.at(idx);
    if (pt) out.push([Math.round(pt[0] * 10) / 10, Math.round(pt[1] * 10) / 10]);
  }
  return out;
}

/** Normalizes arbitrary `(x, y)` coordinates into the `0..1000` square preserving aspect ratio. */
export function normalizeTrackPoints(
  rawPoints: readonly TrackPoint[],
  maxPoints = 360,
): Array<[number, number]> {
  const filtered = rawPoints.filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
  if (filtered.length < 4) return [];

  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const [x, y] of filtered) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  const spanX = Math.max(1e-6, maxX - minX);
  const spanY = Math.max(1e-6, maxY - minY);
  const inner = TRACK_BOX_SIZE - TRACK_PADDING * 2;
  const scale = inner / Math.max(spanX, spanY);
  const offsetX = (TRACK_BOX_SIZE - spanX * scale) / 2;
  const offsetY = (TRACK_BOX_SIZE - spanY * scale) / 2;

  const normalized: Array<[number, number]> = filtered.map(([x, y]) => [
    Math.round(((x - minX) * scale + offsetX) * 10) / 10,
    Math.round(((y - minY) * scale + offsetY) * 10) / 10,
  ]);

  return downsamplePoints(normalized, maxPoints);
}

/**
 * Builds a fixed 2048-entry arc-length lookup table for a closed track loop.
 * Progress `0` and `1` both map seamlessly to the start/finish line (`points[0]`).
 */
export function buildTrackLut(points: readonly TrackPoint[], size: number = TRACK_LUT_SIZE): TrackLut {
  const n = points.length;
  const xs = new Float32Array(size);
  const ys = new Float32Array(size);
  if (n < 2) {
    return { size, xs, ys, totalLength: 0 };
  }

  // Closed loop cumulative distances (includes segment from last point back to points[0]).
  const cum = new Float64Array(n + 1);
  let total = 0;
  for (let i = 0; i < n; i++) {
    const a = points.at(i);
    const b = points.at((i + 1) % n);
    if (!a || !b) continue;
    total += Math.hypot(b[0] - a[0], b[1] - a[1]);
    cum[i + 1] = total;
  }

  if (total <= 1e-6) {
    const p0 = points.at(0) ?? [500, 500];
    xs.fill(p0[0]);
    ys.fill(p0[1]);
    return { size, xs, ys, totalLength: 0 };
  }

  let seg = 0;
  for (let i = 0; i < size; i++) {
    const target = (i / size) * total;
    while (seg < n - 1 && (cum.at(seg + 1) ?? total) < target) {
      seg += 1;
    }
    const d0 = cum.at(seg) ?? 0;
    const d1 = cum.at(seg + 1) ?? total;
    const segLen = Math.max(1e-6, d1 - d0);
    const frac = Math.min(1, Math.max(0, (target - d0) / segLen));
    const a = points.at(seg) ?? [500, 500];
    const b = points.at((seg + 1) % n) ?? a;
    xs.set([a[0] + (b[0] - a[0]) * frac], i);
    ys.set([a[1] + (b[1] - a[1]) * frac], i);
  }

  return { size, xs, ys, totalLength: total };
}

/** O(1) interpolated `(x, y)` lookup along the closed track loop with start/finish wrap-around. */
export function progressToPoint(lut: TrackLut, progress01: number): { x: number; y: number } {
  const wrapped = ((progress01 % 1) + 1) % 1;
  const f = wrapped * lut.size;
  const i0 = Math.floor(f) % lut.size;
  const i1 = (i0 + 1) % lut.size;
  const t = f - Math.floor(f);
  const x0 = lut.xs.at(i0) ?? 0;
  const y0 = lut.ys.at(i0) ?? 0;
  const x1 = lut.xs.at(i1) ?? x0;
  const y1 = lut.ys.at(i1) ?? y0;
  return {
    x: x0 + (x1 - x0) * t,
    y: y0 + (y1 - y0) * t,
  };
}

/** Projects a normalized `(x, y)` point onto the nearest centerline progress in `[0, 1)`. */
export function projectPointToProgress(lut: TrackLut, x: number, y: number): { progress: number; dist: number } {
  let bestIdx = 0;
  let bestDistSq = Number.POSITIVE_INFINITY;
  for (let i = 0; i < lut.size; i++) {
    const dx = (lut.xs.at(i) ?? 0) - x;
    const dy = (lut.ys.at(i) ?? 0) - y;
    const dSq = dx * dx + dy * dy;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestIdx = i;
    }
  }
  return {
    progress: bestIdx / lut.size,
    dist: Math.sqrt(bestDistSq),
  };
}

/** Generates a smooth closed SVG path string from normalized `0..1000` track points. */
export function trackPointsToSvgPath(points: readonly TrackPoint[]): string {
  if (points.length < 2) return '';
  const parts: string[] = [];
  for (let i = 0; i < points.length; i++) {
    const pt = points.at(i);
    if (!pt) continue;
    parts.push(`${i === 0 ? 'M' : 'L'}${pt[0].toFixed(1)},${pt[1].toFixed(1)}`);
  }
  parts.push('Z');
  return parts.join(' ');
}
