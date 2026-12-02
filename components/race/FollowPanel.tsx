'use client';

import { useTranslations } from 'next-intl';
import type { LiveTimingDriverRowV3 } from '@/lib/replay/stateAt';

/**
 * Single-driver Follow Mode panel (Faz 32 / §8.1).
 * Shows gap ahead/behind, stint chips, lap times, and pit stops for the
 * selected driver, with an accessible close control.
 */

export interface FollowPanelProps {
  driver: LiveTimingDriverRowV3;
  carAhead: LiveTimingDriverRowV3 | null;
  carBehind: LiveTimingDriverRowV3 | null;
  onClose: () => void;
}

function compoundColor(compound: string): string {
  switch (compound) {
    case 'SOFT':
      return '#e2403a';
    case 'MEDIUM':
      return '#f5d33a';
    case 'HARD':
      return '#f0f0ec';
    case 'INTERMEDIATE':
      return '#3fae4a';
    case 'WET':
      return '#2f6fc0';
    default:
      return '#d4d4d8';
  }
}

export function FollowPanel({ driver, carAhead, carBehind, onClose }: FollowPanelProps) {
  const t = useTranslations('ui.replay');

  return (
    <section
      aria-label={t('followTitle', { name: driver.fullName })}
      className="relative overflow-hidden rounded-xl border border-white/15 bg-surface/95 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
    >
      <span
        aria-hidden="true"
        className="absolute inset-y-0 left-0 w-1"
        style={{ backgroundColor: driver.teamColour }}
      />

      <div className="flex items-start justify-between gap-3 pl-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-bold text-text-low">P{driver.position}</span>
            <span className="font-mono text-sm font-bold text-white">{driver.code}</span>
            <span lang="en" className="truncate text-sm text-text-mid">
              {driver.fullName}
            </span>
          </div>
          <p lang="en" className="mt-0.5 font-mono text-[11px] text-text-low">
            {driver.teamName} · #{driver.driverNumber}
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label={t('closeFollow')}
          className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-white/15 bg-white/[0.06] font-mono text-xs text-text-hi hover:bg-white/[0.12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          ✕
        </button>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 pl-2 sm:grid-cols-4">
        <div className="rounded-lg border border-white/[0.06] bg-bg/60 px-2.5 py-2">
          <span className="block font-mono text-[10px] uppercase tracking-wider text-text-low">
            {t('ahead')}
          </span>
          <span className="font-mono text-xs font-semibold tabular-nums text-white">
            {carAhead ? `${carAhead.code} (${driver.interval ?? '—'})` : '—'}
          </span>
        </div>
        <div className="rounded-lg border border-white/[0.06] bg-bg/60 px-2.5 py-2">
          <span className="block font-mono text-[10px] uppercase tracking-wider text-text-low">
            {t('behind')}
          </span>
          <span className="font-mono text-xs font-semibold tabular-nums text-white">
            {carBehind ? `${carBehind.code} (${carBehind.interval ?? '—'})` : '—'}
          </span>
        </div>
        <div className="rounded-lg border border-white/[0.06] bg-bg/60 px-2.5 py-2">
          <span className="block font-mono text-[10px] uppercase tracking-wider text-text-low">
            {t('lastLap')}
          </span>
          <span className="font-mono text-xs font-semibold tabular-nums text-white">
            {driver.lastLap ?? '—'}
          </span>
        </div>
        <div className="rounded-lg border border-white/[0.06] bg-bg/60 px-2.5 py-2">
          <span className="block font-mono text-[10px] uppercase tracking-wider text-text-low">
            {t('bestLap')}
          </span>
          <span className="font-mono text-xs font-semibold tabular-nums text-white">
            {driver.bestLap ?? '—'}
          </span>
        </div>
      </div>

      {driver.stints && driver.stints.length > 0 ? (
        <div className="mt-3 flex flex-wrap items-center gap-1.5 pl-2">
          <span className="font-mono text-[10px] uppercase tracking-wider text-text-low">
            {t('stints')}:
          </span>
          {driver.stints.map((s, idx) => (
            <span
              key={`${String(s.fromLap)}-${String(idx)}`}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-bg/70 px-2 py-0.5 font-mono text-[11px] tabular-nums text-text-hi"
            >
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: compoundColor(s.compound) }}
              />
              <span>{s.compound.slice(0, 1)}</span>
              <span className="text-text-low">
                L{s.fromLap}–{s.toLap ?? '…'}
              </span>
            </span>
          ))}
        </div>
      ) : null}
    </section>
  );
}
