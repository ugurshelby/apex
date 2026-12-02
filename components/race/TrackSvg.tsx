import { buildTrackLut, progressToPoint, trackPointsToSvgPath, type TrackPoint } from '@/lib/replay/track';

/**
 * Static SVG circuit outline, sector boundary ticks, and start/finish line
 * rendered in a shared `0 0 1000 1000` coordinate system (Faz 32 / S11.4).
 *
 * Server-component safe so the opening frame draws immediately without JS.
 */
export interface TrackSvgProps {
  points: readonly TrackPoint[];
  sectors: readonly [number, number];
  className?: string;
}

export function TrackSvg({ points, sectors, className = '' }: TrackSvgProps) {
  const pathD = trackPointsToSvgPath(points);
  const lut = buildTrackLut(points);
  const startPt = progressToPoint(lut, 0);
  const s1Pt = progressToPoint(lut, sectors[0]);
  const s2Pt = progressToPoint(lut, sectors[1]);

  return (
    <svg
      viewBox="0 0 1000 1000"
      aria-hidden="true"
      className={`h-full w-full select-none ${className}`}
    >
      {/* Subtle track casing for depth against the dark surface */}
      <path
        d={pathD}
        fill="none"
        stroke="rgba(255,255,255,0.08)"
        strokeWidth="24"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Primary track centerline */}
      <path
        d={pathD}
        fill="none"
        stroke="rgba(255,255,255,0.28)"
        strokeWidth="7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Sector 1 & Sector 2 boundary markers */}
      <circle cx={s1Pt.x} cy={s1Pt.y} r="9" fill="#0a0a0a" stroke="rgba(255,255,255,0.55)" strokeWidth="3" />
      <circle cx={s2Pt.x} cy={s2Pt.y} r="9" fill="#0a0a0a" stroke="rgba(255,255,255,0.55)" strokeWidth="3" />

      {/* Start / Finish marker */}
      <circle cx={startPt.x} cy={startPt.y} r="11" fill="#ff1801" stroke="#ffffff" strokeWidth="3" />
    </svg>
  );
}
