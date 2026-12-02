import { useTranslations } from 'next-intl';

/**
 * Honest mode & OpenF1 CC BY-NC-SA 4.0 attribution header (Faz 32 / Contract S11.1).
 *
 * Replay mode NEVER shows a "LIVE" indicator — always neutral "REPLAY · <Race> <Year>"
 * paired with explicit OpenF1 license attribution.
 */
export interface ModeLabelProps {
  mode: 'live' | 'replay';
  raceName: string;
  season: number;
  compact?: boolean;
}

export function ModeLabel({ mode, raceName, season, compact = false }: ModeLabelProps) {
  const t = useTranslations('ui.replay');

  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {mode === 'live' ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#ff1801]/55 bg-[#ff1801]/18 px-2.5 py-1 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-white">
            <span
              aria-hidden="true"
              className="h-2 w-2 animate-pulse rounded-full bg-[#ff1801] motion-reduce:animate-none"
            />
            {t('modeLive')}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-1 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-text-hi">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-text-mid" />
            {t('modeReplay', { race: raceName, season })}
          </span>
        )}
      </div>

      {!compact ? (
        <span className="font-mono text-[11px] text-text-low">
          {t('dataAttribution')}
        </span>
      ) : null}
    </div>
  );
}
