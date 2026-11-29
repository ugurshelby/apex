import type { CSSProperties } from 'react';
import Image from 'next/image';
import { displayUpper } from '@/lib/i18n/caps';
import { useLocale, useTranslations } from 'next-intl';
import { countryName, formatDate, raceName as localRaceName } from '@/lib/i18n/format';
import { ApexFallback } from '@/components/media/ApexFallback';
import { Link } from '@/i18n/routing';
import { Countdown } from '@/components/home/Countdown';
import { CountryFlag } from '@/components/ui/CountryFlag';
import { getCircuitFacts } from '@/data/circuits/facts';
import { CURRENT_SEASON, raceStartMs, seasonHasDrs, type CalendarRace } from '@/lib/f1Calendar';
import type { CircuitCard } from '@/lib/data/circuits';

import type { MediaResult } from '@/lib/media/read';
import { MediaAssetView } from '@/components/media/MediaAssetView';

function formatRaceDate(date: string, locale: string): string {
  if (!date || date === '—') return '';
  const t = Date.parse(`${date}T12:00:00Z`);
  if (!Number.isFinite(t)) return date;
  return formatDate(t, locale, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
}

/**
 * Full-width "Next Grand Prix" split hero — typography + countdown left,
 * atmospheric cover + floating track map right. Pulls the upcoming race out of
 * the card grid so the list below can stay a uniform 3-column scan.
 */
export function NextCircuitHero({
  card,
  race,
  totalRounds,
  media,
}: {
  card: CircuitCard;
  race: CalendarRace;
  totalRounds: number;
  media?: MediaResult | null;
}) {
  const t = useTranslations('ui.circuit');
  const locale = useLocale();
  const facts = getCircuitFacts(card.circuitId, locale);
  const targetMs = raceStartMs(race);
  const raceName = localRaceName(race.raceName ?? 'Grand Prix', locale);
  const round = card.round;

  const stats = [
    facts?.lengthKm != null ? { label: t('length'), value: t('km', { value: facts.lengthKm }) } : null,
    facts?.corners != null ? { label: t('corners'), value: String(facts.corners) } : null,
    facts?.drsZones != null && seasonHasDrs(CURRENT_SEASON) ? { label: t('drs'), value: t('zones', { count: facts.drsZones }) } : null,
    facts?.lapRecord ? { label: t('lapRecordShort'), value: facts.lapRecord } : null,
  ].filter((s): s is { label: string; value: string } => s !== null);

  const ambient = media?.status === 'image' && media.image.dominantColor ? media.image.dominantColor : '#ff1801';

  return (
    <section
      data-capture="next-circuit-hero"
      style={{ '--card-ambient': ambient } as CSSProperties}
      className="apex-featured-card relative -mx-5 mb-8 rounded-[var(--radius-lg)] md:-mx-8 lg:-mx-16"
    >
      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(280px,46%)]">
        <div className="flex flex-col gap-5 p-5 sm:p-6 md:gap-6 md:p-8 lg:p-10">
          <div className="flex flex-wrap items-center gap-2">
            <span className="label-caps text-text-mid">
              {t('roundOf', { round, total: totalRounds })}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] border border-accent/45 bg-accent/15 px-2.5 py-1 text-xs font-medium text-accent-text">
              <span aria-hidden className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />
              <span className="label-caps text-accent-text">{t('upcoming')}</span>
            </span>
          </div>

          <div className="flex flex-col gap-2">
            <p className="data-tabular flex items-center gap-1.5 text-text-mid">
              <CountryFlag country={card.country} />
              {countryName(card.country, locale)}
              <span aria-hidden className="text-text-low">·</span>
              {formatRaceDate(card.date, locale)}
            </p>
            <p className="label-caps text-accent-text">{displayUpper(raceName, locale)}</p>
            <h2
              lang="en"
              className="font-condensed text-[clamp(2rem,3.2vw+1rem,3.15rem)] font-700 uppercase leading-[0.98] tracking-tight text-text-hi [overflow-wrap:anywhere]"
              style={{ fontFamily: 'var(--font-condensed)' }}
            >
              {card.circuitName}
            </h2>
          </div>

          {targetMs ? (
            <div className="flex flex-col gap-2">
              <span className="label-caps text-text-low">{t('raceStart')}</span>
              <Countdown targetMs={targetMs} />
            </div>
          ) : null}

          {stats.length > 0 ? (
            <dl className="grid grid-cols-2 gap-3 border-t border-white/[0.1] pt-4 sm:grid-cols-4">
              {stats.map((s) => (
                <div key={s.label} className="flex flex-col gap-0.5">
                  <dt className="label-caps text-text-low">{s.label}</dt>
                  <dd className="data-tabular text-sm text-text-hi">{s.value}</dd>
                </div>
              ))}
            </dl>
          ) : null}

          <div className="flex flex-wrap gap-3 pt-1">
            <Link
              href={`/circuits/${card.circuitId}`}
              className="apex-cta-glass label-caps min-h-11 px-5 py-2.5 text-text-hi"
            >
              {t('guide')}
              <span aria-hidden>→</span>
            </Link>
            {round !== '—' ? (
              <Link
                href={`/season/${CURRENT_SEASON}/round/${round}`}
                className="label-caps inline-flex min-h-11 items-center rounded-[var(--radius-pill)] border border-white/12 bg-white/[0.03] px-5 py-2.5 text-text-mid transition-colors hover:border-white/25 hover:text-text-hi"
              >
                {t('weekend')}
              </Link>
            ) : null}
          </div>
        </div>

        <div className="relative min-h-[260px] overflow-hidden lg:min-h-[380px] bg-surface-raised">
          {media?.status === 'image' ? (
            <MediaAssetView
              type="circuit"
              entityKey={card.circuitId}
              initialResult={media}
              alt={card.circuitName}
              name={card.circuitName}
              objectFit="cover"
              sizes="(max-width: 1024px) 100vw, 50vw"
              priority
              className="h-full w-full object-cover [filter:contrast(1.06)_saturate(0.95)] transition-transform duration-700 ease-out hover:scale-105"
              showAttribution={false}
            />
          ) : (
            <ApexFallback kind="circuit" label="" />
          )}

          {/* Progressive blur + seamless directional ambient bleed into the hero surface */}
          <span aria-hidden className="apex-progressive-blur" />
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0"
            style={{
              background: `linear-gradient(to top, color-mix(in oklab, var(--bg) 92%, ${ambient} 8%) 0%, rgba(10,10,10,0.35) 45%, transparent 100%)`,
            }}
          />
          <span
            aria-hidden
            className="pointer-events-none absolute inset-y-0 left-0 hidden w-28 lg:block"
            style={{
              background: 'linear-gradient(to right, color-mix(in oklab, var(--surface) 92%, transparent), transparent)',
            }}
          />

          {card.svgSrc ? (
            <div className="absolute inset-0 z-10 flex items-center justify-center p-6 pb-16 md:p-8 md:pb-20">
              <div className="relative h-full w-full max-h-52 max-w-md drop-shadow-[0_4px_24px_rgba(0,0,0,0.85)] md:max-h-64">
                <Image
                  src={card.svgSrc}
                  alt=""
                  fill
                  sizes="(max-width: 1024px) 80vw, 400px"
                  className="object-contain opacity-95 brightness-0 invert drop-shadow-[0_0_16px_rgba(255,255,255,0.3)]"
                />
              </div>
            </div>
          ) : null}

          {facts?.signatureCorner || facts?.character ? (
            <div className="absolute bottom-4 left-4 right-4 z-20 flex flex-wrap gap-2">
              {facts.signatureCorner ? (
                <span className="label-caps rounded-full border border-white/15 bg-black/55 px-3 py-1 text-text-hi backdrop-blur-md shadow-sm">
                  {facts.signatureCorner}
                </span>
              ) : null}
              {facts.character ? (
                <span className="label-caps rounded-full border border-white/15 bg-black/55 px-3 py-1 text-text/90 backdrop-blur-md shadow-sm">
                  {facts.character}
                </span>
              ) : null}
            </div>
          ) : null}

          {media?.status === 'image' && media.attribution?.text ? (
            <div className="absolute top-3 right-3 z-20">
              <span className="rounded-full border border-white/15 bg-black/55 px-2.5 py-0.5 text-[10px] font-mono text-text-mid backdrop-blur-md">
                {media.attribution.text}
              </span>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
