import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/routing';
import type { ReplayIndexEntry } from '@/lib/replay/pack';

/**
 * Horizontal season strip listing every completed race available for replay
 * (Faz 32 / §8.1). Links directly to `/live/[year]/[round]`.
 */
export interface SeasonStripProps {
  season: number;
  packs: readonly ReplayIndexEntry[];
  activeRound?: number;
}

export function SeasonStrip({ season, packs, activeRound }: SeasonStripProps) {
  const t = useTranslations('ui.replay');
  if (packs.length === 0) return null;

  const sorted = [...packs].sort((a, b) => a.round - b.round);

  return (
    <nav aria-label={t('seasonStripLabel', { season })} className="-mx-1 overflow-x-auto pb-1">
      <ul className="flex items-center gap-2 px-1">
        {sorted.map((entry) => {
          const active = entry.round === activeRound;
          const shortName = entry.name.replace(/\s*Grand Prix$/i, '');
          return (
            <li key={entry.packId} className="shrink-0">
              <Link
                href={`/live/${String(season)}/${String(entry.round)}`}
                aria-current={active ? 'page' : undefined}
                className={[
                  'inline-flex min-h-11 items-center gap-2 rounded-xl border px-3 py-1.5 font-mono text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white',
                  active
                    ? 'border-white/30 bg-white/[0.11] text-white'
                    : 'border-white/[0.08] bg-surface/80 text-text-mid hover:border-white/20 hover:text-text-hi',
                ].join(' ')}
              >
                <span className="text-[11px] font-bold text-text-low">R{entry.round}</span>
                <span className="font-semibold">{shortName}</span>
                <span className="rounded bg-white/[0.07] px-1.5 py-0.5 text-[10px] font-bold text-text-hi">
                  {entry.winnerCode}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
