import type { CSSProperties } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { ApexImage } from '@/components/media/ApexImage';
import { formatDate, raceName } from '@/lib/i18n/format';
import { resolveTeamUiColor } from '@/config/team-colors';
import type { OnThisDayEntry } from '@/lib/data/f1';
import { MediaCredit } from '@/components/media/MediaCredit';
import type { OnThisDayImage } from '@/lib/home/onThisDayImage';

export function OnThisDayCard({ entries, image }: { entries: OnThisDayEntry[]; image?: OnThisDayImage | null }) {
  const t = useTranslations('ui.home.otd');
  const locale = useLocale();
  if (entries.length === 0) return null;

  const featured = entries[0];
  const dateLabel = formatDate(new Date(), locale, { day: 'numeric', month: 'long', timeZone: 'UTC' });
  const featuredRace = raceName(featured.raceName, locale);
  const isGp = /grand prix/i.test(featured.raceName);
  const teamAmbient = resolveTeamUiColor(undefined, featured.winnerConstructor, featured.season);

  return (
    <article
      data-capture="on-this-day-card"
      style={{ '--card-ambient': teamAmbient } as CSSProperties}
      className="apex-data-card group relative grid overflow-hidden rounded-[var(--radius-lg)] md:grid-cols-12 md:items-stretch"
    >
      {/* Left Media Area — dissolves directly into the continuous card ambient gradient without a vertical seam */}
      <div className="relative z-10 min-h-[230px] overflow-hidden md:col-span-5 md:min-h-[290px]">
        <div className="absolute inset-0 md:[mask-image:linear-gradient(to_right,black_0%,black_58%,rgba(0,0,0,0.45)_82%,transparent_100%)]">
          {image ? (
            <ApexImage
              src={image.image.src}
              variants={image.image.variants}
              alt=""
              fill
              kind={image.type === 'circuit' ? 'circuit' : 'media'}
              sizes="(max-width: 768px) 100vw, 42vw"
              className="object-cover object-[50%_35%] [filter:contrast(1.06)_saturate(0.92)] transition-transform duration-700 ease-out group-hover:scale-105"
            />
          ) : (
            <span aria-hidden className="absolute inset-0 bg-surface-raised" />
          )}

          {/* Progressive blur + ambient color bleed: right-edge on desktop, bottom-edge on mobile */}
          <span aria-hidden="true" className="apex-progressive-blur-right hidden md:block" />
          <span aria-hidden="true" className="apex-progressive-blur md:hidden" />
          <span aria-hidden="true" className="apex-ambient-bleed md:hidden" />
        </div>

        {/* Floating Date Badge */}
        <div className="absolute left-4 top-4 z-10 inline-flex items-center gap-2 rounded-full border border-white/15 bg-black/55 px-3 py-1 font-mono text-[11px] uppercase tracking-wider text-white shadow-sm backdrop-blur-md">
          <span className="h-1.5 w-1.5 rounded-full bg-accent animate-pulse" />
          <span className="font-semibold text-accent-text">{locale === 'tr' ? 'F1 ARŞİVİ' : 'F1 ARCHIVE'}</span>
          <span className="text-white/30">/</span>
          <span>{dateLabel}</span>
        </div>

        {/* Historical Year Watermark */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-2 left-4 select-none font-condensed text-7xl font-700 tabular-nums leading-none text-white/[0.08] md:text-8xl"
          style={{ fontFamily: 'var(--font-condensed)' }}
        >
          {featured.season}
        </span>

        {image ? (
          <MediaCredit attribution={image.attribution} className="absolute bottom-2 right-3 z-10 max-w-[70%] md:right-6" />
        ) : null}
      </div>

      {/* Right Content Area */}
      <div className="relative z-10 flex flex-col justify-between gap-5 p-5 sm:p-7 md:col-span-7 md:p-8">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-[var(--radius-pill)] border border-accent/40 bg-accent/15 px-2.5 py-0.5 font-mono text-[10px] font-700 uppercase tracking-widest text-accent-text">
              {locale === 'tr' ? 'TARİHTE BUGÜN' : 'ON THIS DAY'}
            </span>
            <span className="font-mono text-xs uppercase tracking-widest text-text-mid">
              {'// '}F1 {featured.season}
            </span>
          </div>

          <h2
            className="font-condensed text-[clamp(1.625rem,2.4vw+0.8rem,2.5rem)] font-700 uppercase italic leading-[1.04] tracking-tight text-white [overflow-wrap:anywhere]"
            style={{ fontFamily: 'var(--font-condensed)' }}
          >
            {featured.season} · {featuredRace}
          </h2>

          {/* Podium Finisher Badges */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/30 bg-amber-400/10 px-2.5 py-1 font-mono text-xs font-bold text-amber-300">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
              P1 {featured.winnerName}
            </span>
            {featured.p2Name ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-300/30 bg-white/[0.05] px-2.5 py-1 font-mono text-xs text-slate-200">
                <span className="h-1.5 w-1.5 rounded-full bg-slate-300" />
                P2 {featured.p2Name}
              </span>
            ) : null}
            {featured.p3Name ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-700/30 bg-amber-700/10 px-2.5 py-1 font-mono text-xs text-amber-500">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-600" />
                P3 {featured.p3Name}
              </span>
            ) : null}
          </div>

          <p className="max-w-prose text-sm leading-relaxed text-text-mid/90 sm:text-base">
            {t(isGp ? 'wonGp' : 'wonAt', {
              winner: featured.winnerName,
              race: featuredRace,
              team: featured.winnerConstructor,
              season: featured.season,
            })}
          </p>
        </div>

        {/* Additional Anniversaries */}
        {entries.length > 1 ? (
          <div className="flex flex-wrap items-center gap-2 border-t border-hairline/60 pt-3 font-mono text-xs">
            <span className="uppercase tracking-wider text-text-low">
              {t('also')}
            </span>
            <div className="flex flex-wrap gap-1.5">
              {entries.slice(1, 5).map((e) => (
                <span
                  key={`${e.season}-${e.raceName}`}
                  className="inline-flex items-center rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-0.5 text-text-mid transition-colors hover:border-white/20 hover:text-white"
                >
                  {e.season} {raceName(e.raceName, locale).replace(/ Grand Prix/i, '')}
                </span>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </article>
  );
}
