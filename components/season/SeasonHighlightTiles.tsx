import { useLocale, useTranslations } from 'next-intl';
import { BentoCard } from '@/components/bento/BentoCard';
import type { SeasonHighlights } from '@/lib/f1/mrdata';
import { formatPercent } from '@/lib/i18n/format';

const TELEMETRY_PURPLE = '#b356fe';
const TELEMETRY_PURPLE_TEXT = '#d39bff';

/**
 * Sculpted editorial highlight tiles — Fastest Lap King (F1 Telemetry Purple)
 * and Season Hardship (segmented finish vs. retirement telemetry bar).
 */
export function SeasonHighlightTiles({
  highlights,
}: {
  highlights: SeasonHighlights;
}) {
  const t = useTranslations('ui.season');
  const locale = useLocale();
  const fl = highlights.fastestLapKing;

  const dnfPct = Math.max(0, Math.min(100, highlights.dnfRatePercent));
  const finishPct = Math.max(0, 100 - dnfPct);
  const estimatedRounds =
    highlights.starterCount > 0 ? Math.max(1, Math.round(highlights.starterCount / 20)) : 20;
  const flSharePct = fl ? Math.max(12, Math.min(100, Math.round((fl.count / estimatedRounds) * 100))) : 0;

  return (
    <>
      <BentoCard
        span={4}
        ambientColor={TELEMETRY_PURPLE}
        captureId="season-highlights"
        className="relative flex flex-col justify-between gap-4 overflow-hidden"
      >
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-[2px]"
          style={{
            background: `linear-gradient(90deg, ${TELEMETRY_PURPLE} 0%, ${TELEMETRY_PURPLE_TEXT} 45%, transparent 100%)`,
          }}
        />

        <div className="flex items-center justify-between gap-2">
          <span className="label-caps text-white/85">{t('fastestLapKing')}</span>
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-[#b356fe]/35 bg-[#b356fe]/15 text-[#d39bff]">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
              <circle cx="12" cy="13" r="8" />
              <path d="M12 9v4l2.5 2.5M9 2h6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
        </div>

        {fl ? (
          <div className="flex flex-col gap-3">
            <div className="flex items-baseline gap-3">
              <span
                className="hero-number text-[3.25rem] leading-none tabular-nums"
                style={{ color: TELEMETRY_PURPLE_TEXT }}
              >
                {fl.count}
              </span>
              <div className="flex min-w-0 flex-col">
                <span
                  lang="en"
                  className="truncate font-condensed text-2xl font-700 uppercase leading-none text-white"
                  style={{ fontFamily: 'var(--font-condensed)' }}
                >
                  {fl.driverName.split(' ').pop()}
                </span>
                <span className="mt-1 font-mono text-[11px] text-text-mid">
                  {t('fastestLaps')}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-1.5 pt-1">
              <div className="h-[3px] w-full overflow-hidden rounded-full bg-white/[0.07]">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${String(flSharePct)}%`,
                    background: `linear-gradient(90deg, color-mix(in oklab, ${TELEMETRY_PURPLE} 55%, transparent), ${TELEMETRY_PURPLE}, ${TELEMETRY_PURPLE_TEXT})`,
                    boxShadow: `0 0 10px color-mix(in oklab, ${TELEMETRY_PURPLE} 55%, transparent)`,
                  }}
                />
              </div>
              <span lang="en" className="truncate font-mono text-[10.5px] text-text-low">
                {fl.driverName}
              </span>
            </div>
          </div>
        ) : (
          <span className="data-tabular text-text-low">{t('noData')}</span>
        )}
      </BentoCard>

      <BentoCard
        span={4}
        ambientColor="#d97706"
        className="relative flex flex-col justify-between gap-4 overflow-hidden"
      >
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-[2px]"
          style={{
            background: 'linear-gradient(90deg, #f59e0b 0%, rgba(255,255,255,0.22) 45%, transparent 100%)',
          }}
        />

        <span className="label-caps text-white/85">{t('hardship')}</span>

        <div className="flex flex-col gap-3">
          <div className="flex items-baseline gap-2.5">
            <span className="hero-number text-[3.25rem] leading-none tabular-nums text-white">
              {formatPercent(dnfPct, locale, 0)}
            </span>
            <span className="font-mono text-xs text-text-mid">{t('dnfRate')}</span>
          </div>

          <div className="flex flex-col gap-1.5 pt-1">
            <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-white/[0.07]">
              <div
                className="h-full bg-emerald-400/75"
                style={{ width: `${String(finishPct)}%` }}
              />
              <div
                className="h-full bg-amber-400"
                style={{
                  width: `${String(dnfPct)}%`,
                  boxShadow: '0 0 10px rgba(245, 158, 11, 0.55)',
                }}
              />
            </div>
            <span className="font-mono text-[11px] tabular-nums text-text-low">
              {t('retirements', { dnf: highlights.dnfCount, starters: highlights.starterCount })}
            </span>
          </div>
        </div>
      </BentoCard>
    </>
  );
}
