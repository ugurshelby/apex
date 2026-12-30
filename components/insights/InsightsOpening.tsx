import type { DriverCar } from '@/lib/insights/schema';
import {
  formatDecade,
  formatInteger,
  formatPercent,
  formatPercentRange,
  pickOpeningEras,
} from './helpers';
import type { InsightsTranslator } from './types';

interface InsightsOpeningProps {
  data: DriverCar;
  locale: string;
  t: InsightsTranslator;
}

export function InsightsOpening({ data, locale, t }: InsightsOpeningProps) {
  const { earliest, latest } = pickOpeningEras(data.eras);
  const [firstSeason, lastSeason] = data.meta.seasons;
  const seasonSpan = lastSeason - firstSeason + 1;

  const answerText =
    earliest && latest
      ? t('opening.answer', {
          latestDecade: formatDecade(latest.decade, locale, 'loc'),
          latestCar: formatPercent(latest.shares.car.est, locale),
          latestInterval: formatPercentRange(
            latest.shares.car.lo,
            latest.shares.car.hi,
            locale,
          ),
          earliestDecade: formatDecade(earliest.decade, locale, 'loc'),
          earliestCar: formatPercent(earliest.shares.car.est, locale),
          earliestInterval: formatPercentRange(
            earliest.shares.car.lo,
            earliest.shares.car.hi,
            locale,
          ),
        })
      : '';

  return (
    <header className="mb-8 md:mb-10">
      <p className="font-mono text-xs uppercase tracking-[0.1em] tabular-nums text-text-low">
        {t('opening.eyebrow', {
          first: firstSeason,
          last: lastSeason,
          seasons: formatInteger(seasonSpan, locale),
          races: formatInteger(data.meta.races, locale),
          observations: formatInteger(data.meta.observations, locale),
        })}
      </p>

      <h1
        className="mt-3 font-condensed font-700 uppercase tracking-[-0.02em] text-text-hi"
        style={{
          fontFamily: 'var(--font-condensed)',
          fontSize: 'clamp(2.5rem, 6.2vw, 4.75rem)',
          lineHeight: 0.94,
        }}
      >
        {t('opening.title')}
      </h1>

      {answerText ? (
        <p
          data-insights-answer="true"
          className="body-lg mt-4 max-w-3xl text-text"
        >
          {answerText}
        </p>
      ) : null}
    </header>
  );
}
