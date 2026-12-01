import type { CSSProperties } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { displayUpper, latinUpper } from '@/lib/i18n/caps';
import { Link } from '@/i18n/routing';
import { ApexImage } from '@/components/media/ApexImage';
import { MediaCredit } from '@/components/media/MediaCredit';
import type { LastRaceRecap } from '@/lib/f1/mrdata';
import type { MediaResult } from '@/lib/media/read';
import { circuitName, formatDate, raceName } from '@/lib/i18n/format';

/**
 * Home bento: last race winner. Shares the anthology card's shell and height
 * (apex-component-rules.md §2.4) — the two are stacked as equals in the right
 * column. Identity comes from the team colour (left bar, number, glow), the
 * race number and the surname; the race and circuit sit underneath.
 *
 * The whole card is clickable through a stretched overlay link, so the photo
 * credit can keep its own link to the source page (no <a> inside <a>).
 */
export function LastWinnerCard({
  recap,
  teamColor,
  driverMedia,
}: {
  recap: LastRaceRecap;
  teamColor: string;
  driverMedia?: MediaResult | null;
}) {
  const t = useTranslations('ui.home');
  const locale = useLocale();
  const winner = recap.podium[0];
  if (!winner) return null;

  const [first, ...rest] = winner.driverName.split(' ');
  const surname = rest.join(' ') || first;
  const photo = driverMedia?.status === 'image' ? driverMedia : null;
  const race = raceName(recap.raceName, locale);
  const circuit = circuitName(recap.circuitName ?? undefined, locale);
  const date = recap.date
    ? formatDate(`${recap.date}T12:00:00Z`, locale, { day: 'numeric', month: 'long', timeZone: 'UTC' })
    : null;
  const href = recap.season ? `/season/${recap.season}/round/${recap.round}` : '/season';

  return (
    <article
      data-capture="last-winner-card"
      style={{ '--card-ambient': teamColor } as CSSProperties}
      className="apex-image-card group relative flex h-full min-h-[248px] flex-col justify-between rounded-[var(--radius-lg)] transition-all duration-300 ease-out has-[a:active]:scale-[0.985]"
    >
      {/* Team-colour atmospheric aura + driver portrait fading smoothly into progressive blur */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background: `radial-gradient(ellipse 75% 92% at 82% 30%, color-mix(in oklab, ${teamColor} 30%, transparent), transparent 72%)`,
        }}
      />
      {photo ? (
        <div className="pointer-events-none absolute inset-y-0 right-0 w-[58%] [mask-image:linear-gradient(to_right,transparent_0%,rgba(0,0,0,0.45)_34%,black_72%)]">
          <ApexImage
            src={photo.image.src}
            variants={photo.image.variants}
            alt=""
            fill
            kind="media"
            sizes="(max-width: 1024px) 55vw, 24vw"
            className="object-cover object-[50%_18%] opacity-90 transition-transform duration-700 ease-out group-hover:scale-[1.03]"
          />
        </div>
      ) : null}
      {/* Progressive mask blur + team-tinted ambient bleed over lower text zone */}
      <span aria-hidden className="apex-progressive-blur" />
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background: `linear-gradient(to top, color-mix(in oklab, var(--bg) 92%, ${teamColor} 8%) 0%, color-mix(in oklab, var(--bg) 68%, ${teamColor} 16%) 38%, transparent 72%)`,
        }}
      />
      <span aria-hidden className="pointer-events-none absolute inset-y-0 left-0 z-[6] w-1" style={{ backgroundColor: teamColor }} />

      <Link
        href={href}
        aria-label={`${t('lastRoundWinner')}: ${winner.driverName}, ${race}`}
        className="absolute inset-0 z-10 rounded-[var(--radius-lg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
      />

      <div className="pointer-events-none relative z-[5] flex flex-wrap items-center justify-between gap-2 p-4 sm:p-5">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/45 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-widest text-white backdrop-blur-md">
          <span className="h-1.5 w-1.5 rounded-full bg-accent" />
          {t('lastRoundWinner')}
        </span>
        <div className="flex items-center gap-1.5">
          {recap.provisional ? (
            <span className="rounded-full border border-amber-400/35 bg-amber-500/20 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-amber-200 backdrop-blur-md">
              {t('provisionalShort')}
            </span>
          ) : null}
          <span className="rounded-full border border-white/15 bg-black/45 px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-text-hi/85 backdrop-blur-md">
            {t('latest.round', { round: recap.round })}
          </span>
        </div>
      </div>

      <div className="pointer-events-none relative z-[5] flex flex-col gap-1.5 p-4 pt-6 sm:p-5 sm:pt-8">
        {/* Container query: the surname scales with the card, so "VERSTAPPEN" fits a narrow column instead of being cut. */}
        <div className="@container flex items-end gap-3">
          {winner.number ? (
            <span
              className="hero-number text-5xl sm:text-6xl italic leading-[0.8]"
              style={{ color: teamColor }}
              aria-hidden
            >
              {winner.number}
            </span>
          ) : null}
          <div className="min-w-0 pb-0.5">
            {first !== surname ? <span lang="en" className="label-caps block text-text-mid">{first}</span> : null}
            <span
              lang="en"
              className="block font-condensed text-[clamp(1.25rem,8.5cqi,1.875rem)] font-bold uppercase italic leading-none tracking-tight text-white transition-colors duration-200 [overflow-wrap:anywhere] group-hover:text-accent-text"
              style={{ fontFamily: 'var(--font-condensed)', textShadow: '0 2px 12px rgba(0,0,0,0.85)' }}
            >
              {latinUpper(surname)}
            </span>
          </div>
        </div>
        <span lang="en" className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-wider text-text">
          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: teamColor }} />
          {winner.constructorName}
        </span>
        <span className="line-clamp-2 text-[13px] leading-snug text-text/85 sm:text-sm">
          {[race, circuit !== race ? circuit : null, date].filter(Boolean).join(' · ')}
        </span>
        <span className="mt-0.5 inline-flex items-center gap-1 font-mono text-xs font-semibold uppercase tracking-wider text-accent-text transition-colors duration-150 group-hover:text-white">
          {t('latest.fullResults')}
        </span>
      </div>

      {photo ? (
        <div className="absolute bottom-2 right-3 z-20 flex max-w-[50%] justify-end">
          <MediaCredit attribution={photo.attribution} />
        </div>
      ) : null}
    </article>
  );
}

/**
 * Same slot, between the chequered flag and the official classification
 * (Jolpica usually publishes 1–3 h after the race): names the race that just
 * finished and says results are on the way, instead of an endless skeleton or
 * the previous round's winner presented as "last race" (see also
 * measured R17 2026-10-11).
 */
export function LastWinnerPendingCard({
  raceNameRaw,
  circuitNameRaw,
  dateIso,
  round,
  season,
}: {
  raceNameRaw?: string | null;
  circuitNameRaw?: string | null;
  dateIso?: string | null;
  round: string;
  season: number;
}) {
  const t = useTranslations('ui.home');
  const locale = useLocale();
  const race = raceName(raceNameRaw ?? undefined, locale);
  const circuit = circuitName(circuitNameRaw ?? undefined, locale);
  const date = dateIso
    ? formatDate(`${dateIso}T12:00:00Z`, locale, { day: 'numeric', month: 'long', timeZone: 'UTC' })
    : null;

  return (
    <article className="group relative flex h-full min-h-[240px] flex-col justify-between overflow-hidden rounded-[var(--radius-lg)] border border-white/[0.08] bg-surface shadow-[0_8px_32px_-8px_rgba(0,0,0,0.7)] transition-all duration-300 ease-out hover:border-white/20">
      <span aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-1 bg-accent/60" />
      <Link
        href={`/season/${season}/round/${round}`}
        aria-label={`${t('lastRoundWinner')}: ${race} — ${t('resultsPending')}`}
        className="absolute inset-0 z-10 rounded-[var(--radius-lg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
      />
      <div className="pointer-events-none relative z-[5] flex items-center justify-between gap-2 p-4 sm:p-5">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/40 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-widest text-white">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />
          {t('lastRoundWinner')}
        </span>
        <span className="rounded-full border border-white/10 bg-black/40 px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-text-hi/80">
          {t('latest.round', { round })}
        </span>
      </div>
      <div className="pointer-events-none relative z-[5] flex flex-col gap-2 p-5 sm:p-6">
        <span
          className="block font-condensed text-3xl font-bold uppercase italic leading-none tracking-tight text-white"
          style={{ fontFamily: 'var(--font-condensed)' }}
        >
          {displayUpper(race, locale)}
        </span>
        <span className="text-sm leading-snug text-text-mid">
          {[circuit !== race ? circuit : null, date].filter(Boolean).join(' · ')}
        </span>
        <span className="label-caps text-accent">{t('resultsPending')}</span>
      </div>
    </article>
  );
}
