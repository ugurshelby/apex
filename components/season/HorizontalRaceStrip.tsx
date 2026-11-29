'use client';

import type { CSSProperties } from 'react';
import { displayUpper } from '@/lib/i18n/caps';
import { useMemo, useState } from 'react';
import Image from 'next/image';
import { useLocale, useTranslations } from 'next-intl';
import { countryName, formatDate, raceName } from '@/lib/i18n/format';
import { Link } from '@/i18n/routing';
import { circuitIconSrc } from '@/lib/assets/f1-icons';
import { CountryFlag } from '@/components/ui/CountryFlag';
import type { SeasonRaceSummary } from '@/lib/f1/mrdata';

function gpShortName(name: string, locale: string): string {
  return raceName(name, locale).replace(/ Grand Prix$/i, '').toLocaleUpperCase(locale === 'tr' ? 'tr-TR' : 'en-GB');
}

/**
 * Horizontal snap rail of compact race cards + inline micro-summary panel.
 * Selecting a card updates the detail strip without a full page navigation.
 */
export function HorizontalRaceStrip({
  summaries,
  nextRound,
  season,
}: {
  summaries: SeasonRaceSummary[];
  nextRound?: string;
  season: number;
}) {
  const t = useTranslations('ui.season');
  const tc = useTranslations('ui.common');
  const locale = useLocale();
  const defaultRound = useMemo(() => {
    const next = summaries.find((s) => !s.done && s.round === nextRound);
    if (next) return next.round;
    const lastDone = [...summaries].reverse().find((s) => s.done);
    return lastDone?.round ?? summaries[0]?.round ?? '1';
  }, [summaries, nextRound]);

  const [selectedRound, setSelectedRound] = useState(defaultRound);
  const selected = summaries.find((s) => s.round === selectedRound) ?? summaries[0];

  return (
    <div data-capture="race-calendar" className="mb-8 flex w-full max-w-full min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="label-caps text-text-mid">{t('raceCalendar')}</span>
        {selected ? (
          <Link
            href={`/season/${season}/round/${selected.round}`}
            className="apex-cta-glass label-caps min-h-9 px-3.5 py-1.5 text-[11px] text-text-hi"
          >
            {t('fullWeekend')}
          </Link>
        ) : null}
      </div>

      <div className="flex w-full max-w-full min-w-0 snap-x snap-mandatory gap-3 overflow-x-auto pb-2 pr-4 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {summaries.map((race) => {
          const isNext = !race.done && race.round === nextRound;
          const isActive = race.round === selectedRound;
          const tileAmbient = isActive || isNext ? '#ff1801' : '#3a4556';

          return (
            <button
              key={race.round}
              type="button"
              onClick={() => setSelectedRound(race.round)}
              style={{ '--card-ambient': tileAmbient } as CSSProperties}
              className={[
                'apex-data-card snap-start shrink-0 rounded-[var(--radius-lg)] px-4 py-3 text-left transition-[transform,box-shadow,border-color] duration-200',
                'min-h-[86px] w-[176px] min-w-[176px] sm:w-[192px] sm:min-w-[192px]',
                isActive
                  ? 'border-accent/55 shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_10px_28px_-12px_rgba(255,24,1,0.35)]'
                  : isNext
                    ? 'border-accent/35 hover:border-accent/55'
                    : 'hover:border-white/20',
              ].join(' ')}
            >
              <div className="relative z-10 flex items-center justify-between gap-2">
                <span className="data-tabular text-xs text-text-mid">R{race.round}</span>
                <CountryFlag country={race.country} className="text-sm" />
              </div>
              <span
                className="relative z-10 mt-1.5 block truncate font-condensed text-[15px] font-600 leading-tight uppercase text-text-hi"
                style={{ fontFamily: 'var(--font-condensed)' }}
                title={gpShortName(race.raceName, locale)}
              >
                {gpShortName(race.raceName, locale)}
              </span>
              <span className="data-tabular relative z-10 mt-1 block text-xs text-text-mid">
                {race.done && race.winnerCode ? race.winnerCode.toUpperCase() : isNext ? tc('next') : '—'}
              </span>
            </button>
          );
        })}
      </div>

      {selected ? <RaceMicroSummary race={selected} season={season} isNext={!selected.done && selected.round === nextRound} /> : null}
    </div>
  );
}

function RaceMicroSummary({
  race,
  season,
  isNext,
}: {
  race: SeasonRaceSummary;
  season: number;
  isNext: boolean;
}) {
  const t = useTranslations('ui.season');
  const tc = useTranslations('ui.common');
  const locale = useLocale();
  const svg = circuitIconSrc(race.circuitId);

  return (
    <div
      key={race.round}
      data-capture="race-micro-summary"
      style={{ '--card-ambient': isNext ? '#ff1801' : '#3a4659' } as CSSProperties}
      className="apex-data-card relative rounded-[var(--radius-lg)] p-5 sm:p-6 transition-opacity duration-300"
    >
      <div className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <span className="label-caps flex flex-wrap items-center gap-1.5 text-text-mid">
            <CountryFlag country={race.country} />
            {t('roundShort', { round: race.round })} · {countryName(race.country, locale)}
            {isNext ? (
              <span className="inline-flex items-center gap-1 rounded-[var(--radius-pill)] border border-accent/45 bg-accent/15 px-2 py-0.5 text-accent-text">
                <span aria-hidden className="h-1 w-1 animate-pulse rounded-full bg-accent" />
                {tc('next')}
              </span>
            ) : null}
          </span>
          <h3
            lang={locale}
            className="font-condensed text-[clamp(1.5rem,2.2vw+0.8rem,2.25rem)] font-700 uppercase leading-[1.04] tracking-tight text-text-hi [overflow-wrap:anywhere] line-clamp-2"
            style={{ fontFamily: 'var(--font-condensed)' }}
          >
            {displayUpper(raceName(race.raceName, locale), locale)}
          </h3>
          {race.done && race.podium.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {race.podium.map((p) => (
                <span
                  key={p.position}
                  className="data-tabular rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-0.5 text-xs text-text-hi/90"
                >
                  P{p.position} {p.driverCode.toUpperCase()}
                </span>
              ))}
            </div>
          ) : (
            <span className="data-tabular text-sm text-text-mid">
              {race.firstSessionMs !== null
                ? t('firstSession', {
                    when: formatDate(race.firstSessionMs, locale, {
                      weekday: 'short',
                      day: 'numeric',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                      hourCycle: 'h23',
                      timeZone: 'UTC',
                    }),
                  })
                : t('scheduleAvailable')}
            </span>
          )}
          {race.fastestLapDriver ? (
            <span className="label-caps text-text-low">
              {tc('fastestLapShort')} · {race.fastestLapDriver}
              {race.fastestLapTime ? ` · ${race.fastestLapTime}` : ''}
            </span>
          ) : null}
          <Link
            href={`/season/${season}/round/${race.round}`}
            className="apex-cta-glass label-caps mt-1.5 min-h-10 w-fit px-4 py-2 text-xs text-text-hi"
          >
            {t('openRound')}
          </Link>
        </div>
        {svg ? (
          <div className="relative mx-auto h-28 w-44 shrink-0 sm:mx-0 sm:h-32 sm:w-52">
            <Image src={svg} alt="" fill sizes="208px" className="object-contain opacity-85 brightness-0 invert drop-shadow-[0_0_14px_rgba(255,255,255,0.16)]" />
          </div>
        ) : null}
      </div>
    </div>
  );
}
