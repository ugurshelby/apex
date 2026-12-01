'use client';

import type { LiveTyre, TyreCompound } from '@/lib/live/types';

/**
 * Tyre compound badge for the live timing tower.
 * Uses the exact sidewall colours from `data/glossary/tyres.ts` — no brand logos.
 */

const COMPOUND_META: Record<
  TyreCompound,
  { letter: string; color: string; labelEn: string; labelTr: string }
> = {
  SOFT: { letter: 'S', color: '#e2403a', labelEn: 'Soft', labelTr: 'Yumuşak' },
  MEDIUM: { letter: 'M', color: '#f5d33a', labelEn: 'Medium', labelTr: 'Orta' },
  HARD: { letter: 'H', color: '#f0f0ec', labelEn: 'Hard', labelTr: 'Sert' },
  INTERMEDIATE: { letter: 'I', color: '#3fae4a', labelEn: 'Intermediate', labelTr: 'Geçiş' },
  WET: { letter: 'W', color: '#2f6fc0', labelEn: 'Wet', labelTr: 'Yağmur' },
};

export interface TyreChipProps {
  tyre: LiveTyre;
  locale?: string;
  compact?: boolean;
}

export function TyreChip({ tyre, locale = 'en', compact = false }: TyreChipProps) {
  const meta = COMPOUND_META[tyre.compound];
  const isTr = locale === 'tr';
  const compoundLabel = isTr ? meta.labelTr : meta.labelEn;
  const lapUnit = isTr ? 'T' : 'L';
  const ariaLabel = isTr
    ? `${compoundLabel} lastik, ${String(tyre.ageLaps)} tur, ${String(tyre.stops)} pit`
    : `${compoundLabel} tyre, ${String(tyre.ageLaps)} laps old, ${String(tyre.stops)} stops`;

  return (
    <span
      className="inline-flex items-center gap-1.5 font-mono tabular-nums"
      aria-label={ariaLabel}
      title={ariaLabel}
    >
      <span
        aria-hidden
        className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#0a0b0e] text-[10px] font-extrabold leading-none text-white"
        style={{
          border: `2px solid ${meta.color}`,
          boxShadow: `0 0 8px color-mix(in oklab, ${meta.color} 28%, transparent)`,
        }}
      >
        {meta.letter}
      </span>
      <span className={compact ? 'text-[11px] text-text-mid' : 'text-xs text-text-mid'}>
        {tyre.ageLaps}
        <span className="text-text-low">{lapUnit}</span>
      </span>
    </span>
  );
}
