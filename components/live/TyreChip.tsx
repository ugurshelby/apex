'use client';

import { useTranslations } from 'next-intl';
import type { LiveTyre, TyreCompound } from '@/lib/live/types';

/**
 * Tyre compound badge for the live timing tower.
 * Uses the exact sidewall colours from `data/glossary/tyres.ts` — no brand logos.
 * Visual elements are `aria-hidden` paired with an `sr-only` localized description
 * for ARIA 1.2 compliance.
 */

  const COMPOUND_VISUAL: Record<TyreCompound, { letter: string; color: string }> = {
    SOFT: { letter: 'S', color: '#e2403a' },
    MEDIUM: { letter: 'M', color: '#f5d33a' },
    HARD: { letter: 'H', color: '#f0f0ec' },
    INTERMEDIATE: { letter: 'I', color: '#3fae4a' },
    WET: { letter: 'W', color: '#2f6fc0' },
  };

function visualFor(compound: TyreCompound) {
  switch (compound) {
    case 'SOFT':
      return COMPOUND_VISUAL.SOFT;
    case 'MEDIUM':
      return COMPOUND_VISUAL.MEDIUM;
    case 'HARD':
      return COMPOUND_VISUAL.HARD;
    case 'INTERMEDIATE':
      return COMPOUND_VISUAL.INTERMEDIATE;
    case 'WET':
      return COMPOUND_VISUAL.WET;
  }
}

export interface TyreChipProps {
  tyre: LiveTyre;
  compact?: boolean;
}

  export function TyreChip({ tyre, compact = false }: TyreChipProps) {
    const t = useTranslations('ui.home.live');
    const visual = visualFor(tyre.compound);
    const compoundLabel = t(`tyre.${tyre.compound}`);
    const lapUnit = t('tyreAgeUnit');
    const description = t('tyreAria', {
      compound: compoundLabel,
      laps: tyre.ageLaps,
      stops: tyre.stops,
    });

    return (
        <span className="inline-flex items-center gap-1 font-mono tabular-nums" title={description}>
          <span
            aria-hidden="true"
            className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-bg text-[10px] font-extrabold leading-none text-white"
            style={{
              border: `2px solid ${visual.color}`,
              boxShadow: `0 0 8px color-mix(in oklab, ${visual.color} 28%, transparent)`,
            }}
          >
            {visual.letter}
          </span>
            <span
              aria-hidden="true"
              className={compact ? 'text-[11px] text-text-mid' : 'text-xs text-text-mid'}
            >
              {tyre.ageLaps}
              <span className="text-text-low">{lapUnit}</span>
            </span>
            <span className="sr-only">{description}</span>
          </span>
          );
}
