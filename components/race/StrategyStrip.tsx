'use client';

import { useTranslations } from 'next-intl';
import type { LiveTimingDriverRowV3 } from '@/lib/replay/stateAt';

/**
 * Tyre strategy stint timeline for top runners (Faz 32 / §8.1).
 * Renders each driver's stints proportionally against total race laps using
 * compound colors plus 1-letter labels so colour is never the sole indicator.
 */

export interface StrategyStripProps {
  rows: readonly LiveTimingDriverRowV3[];
  totalLaps: number;
  followedDriver: number | null;
  onSelectDriver?: (driverNumber: number) => void;
  maxDrivers?: number;
}

function compoundStyle(compound: string): { bg: string; fg: string; short: string } {
  switch (compound) {
    case 'SOFT':
      return { bg: '#e2403a', fg: '#ffffff', short: 'S' };
    case 'MEDIUM':
      return { bg: '#f5d33a', fg: '#111111', short: 'M' };
    case 'HARD':
      return { bg: '#f0f0ec', fg: '#111111', short: 'H' };
    case 'INTERMEDIATE':
      return { bg: '#3fae4a', fg: '#ffffff', short: 'I' };
    case 'WET':
      return { bg: '#2f6fc0', fg: '#ffffff', short: 'W' };
    default:
      return { bg: '#71717a', fg: '#ffffff', short: '?' };
  }
}

export function StrategyStrip({
  rows,
  totalLaps,
  followedDriver,
  onSelectDriver,
  maxDrivers = 10,
}: StrategyStripProps) {
  const t = useTranslations('ui.replay');
  const candidates = rows.filter((r) => (r.stints?.length ?? 0) > 0).slice(0, maxDrivers);
  if (candidates.length === 0) return null;

  const scaleLaps = Math.max(1, totalLaps);

  return (
    <section
      aria-label={t('strategyTitle')}
      className="rounded-xl border border-white/[0.08] bg-surface/85 p-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-text-low">
          {t('strategyTitle')}
        </h3>
        <span className="font-mono text-[11px] tabular-nums text-text-low">
          {t('lapsTotal', { total: scaleLaps })}
        </span>
      </div>

      <ul className="flex flex-col gap-2">
        {candidates.map((row) => {
          const isFollowed = row.driverNumber === followedDriver;
          const stints = row.stints ?? [];
          return (
            <li
              key={row.driverNumber}
              className={`flex items-center gap-2.5 rounded-lg px-1.5 py-1 transition-colors ${
                isFollowed ? 'bg-white/[0.08]' : ''
              }`}
            >
              <button
                type="button"
                onClick={
                  onSelectDriver
                    ? () => {
                        onSelectDriver(row.driverNumber);
                      }
                    : undefined
                }
                disabled={!onSelectDriver}
                className="flex w-14 shrink-0 items-center gap-1.5 text-left font-mono text-xs font-bold text-text-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:cursor-default"
              >
                <span
                  aria-hidden="true"
                  className="h-3.5 w-1 shrink-0 rounded-full"
                  style={{ backgroundColor: row.teamColour }}
                />
                <span>{row.code}</span>
              </button>

              <div className="relative flex h-5 flex-1 items-center overflow-hidden rounded bg-white/[0.05]">
                {stints.map((stint, idx) => {
                  const startLap = Math.max(1, stint.fromLap);
                  const endLap = Math.max(startLap, stint.toLap ?? scaleLaps);
                  const span = Math.max(1, endLap - startLap + 1);
                  const leftPct = ((startLap - 1) / scaleLaps) * 100;
                  const widthPct = Math.min(100 - leftPct, (span / scaleLaps) * 100);
                  const style = compoundStyle(stint.compound);

                  return (
                    <span
                      key={`${String(startLap)}-${String(idx)}`}
                      title={`${stint.compound} L${String(startLap)}–L${String(endLap)}`}
                      style={{
                        left: `${String(leftPct)}%`,
                        width: `${String(Math.max(4, widthPct))}%`,
                        backgroundColor: style.bg,
                        color: style.fg,
                      }}
                      className="absolute inset-y-0.5 flex items-center justify-center rounded-sm border-r border-bg/80 font-mono text-[10px] font-bold leading-none"
                    >
                      {widthPct >= 9 ? style.short : ''}
                    </span>
                  );
                })}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
