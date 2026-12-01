import type { ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/routing';
import { ApexImage } from '@/components/media/ApexImage';
import { MediaCredit } from '@/components/media/MediaCredit';
import type { MediaAttribution } from '@/lib/media/read';
import type { RaceFacts } from '@/lib/pulse/facts';
import type { Milestone } from '@/lib/pulse/milestones';
import type { RaceNarrative } from '@/lib/pulse/narrate';
import type { RaceSummary } from '@/lib/pulse/raceSummary';
import { displayUpper } from '@/lib/i18n/caps';
import { formatDate, raceName as localRaceName } from '@/lib/i18n/format';

export interface RaceStoryHeroProps {
  season: number;
  round: number;
  raceNameRaw: string;
  circuitName?: string | null;
  dateIso?: string | null;
  circuitCoverSrc: string | null;
  circuitCoverVariants?: ReadonlyArray<{ w: number; src: string }>;
  circuitCoverCredit?: MediaAttribution | null;
  narrative?: RaceNarrative | null;
  facts?: RaceFacts | null;
  summaryFallback?: RaceSummary | null;
  milestones?: readonly Milestone[];
  provisional?: boolean;
  nextRaceLabel?: string | null;
  brand?: ReactNode;
}

interface MomentChip {
  lap?: number;
  text: string;
}

/**
 * Home hero during the 72-hour post-race (`after`) phase (Faz 21.6).
 *
 * Shows the race story headline, 2-3 sentence summary, 3-5 key moments,
 * milestone badges, and a link to the round page. When no AI narrative exists
 * yet (`facts_only` or before story build), builds honest copy deterministically
 * from verified classification/event facts. Never renders a separate winner box
 * inside the hero (apex-component-rules.md §2.4).
 */
export function RaceStoryHero({
  season,
  round,
  raceNameRaw,
  circuitName,
  dateIso,
  circuitCoverSrc,
  circuitCoverVariants,
  circuitCoverCredit,
  narrative,
  facts,
  summaryFallback,
  milestones = [],
  provisional = false,
  nextRaceLabel,
  brand,
}: RaceStoryHeroProps) {
  const t = useTranslations('ui.home.storyHero');
  const tSummary = useTranslations('ui.pulse.summary');
  const locale = useLocale();
  const isTr = locale === 'tr';

  const localizedRace = localRaceName(raceNameRaw, locale);
  const formattedDate = dateIso
    ? formatDate(`${dateIso}T12:00:00Z`, locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    : null;
  const summary = facts?.summary ?? summaryFallback ?? null;
  const locNarrative = narrative ? (isTr ? narrative.tr : narrative.en) : null;

  // Headline: narrative title if published, else built deterministically from verified classification facts.
  let headline: string;
  if (locNarrative?.title) {
    headline = locNarrative.title;
  } else if (summary?.winner) {
    headline =
      summary.winner.grid === 1
        ? t('fallbackTitlePole', { winner: summary.winner.driverName, race: localizedRace })
        : summary.winner.grid !== null
          ? t('fallbackTitleFromGrid', {
              winner: summary.winner.driverName,
              grid: summary.winner.grid,
              race: localizedRace,
            })
          : t('fallbackTitlePlain', { winner: summary.winner.driverName, race: localizedRace });
  } else {
    headline = localizedRace;
  }

  // Summary paragraph: narrative summary if published, else verified summary lines.
  let leadSummary: string | null = locNarrative?.summary ?? null;
  if (!leadSummary && summary) {
    const parts: string[] = [];
    if (summary.poleSitter) {
      parts.push(
        summary.poleSitter.finished && summary.poleSitter.position !== null
          ? tSummary('poleFinished', { name: summary.poleSitter.driverName, position: summary.poleSitter.position })
          : tSummary('poleDnf', { name: summary.poleSitter.driverName }),
      );
    }
    if (summary.biggestGain) {
      parts.push(
        tSummary('gain', {
          name: summary.biggestGain.driverName,
          grid: summary.biggestGain.grid,
          position: summary.biggestGain.position,
          gain: summary.biggestGain.gain,
        }),
      );
    }
    if (summary.fastestLap) {
      parts.push(tSummary('fastestLap', { name: summary.fastestLap.driverName }));
    }
    if (parts.length > 0) leadSummary = `${parts.join('. ')}.`;
  }

  // Key moments (3–5): narrative moments if published, else derived from RaceFacts.
  const moments: MomentChip[] = [];
  if (locNarrative && locNarrative.moments.length > 0) {
    for (const m of locNarrative.moments.slice(0, 5)) {
      moments.push({ lap: m.lap, text: m.text });
    }
  } else {
    if (facts) {
      for (const n of facts.neutralisations.slice(0, 2)) {
        const label =
          n.kind === 'red_flag'
            ? t('momentRedFlag')
            : n.kind === 'safety_car'
              ? t('momentSafetyCar')
              : t('momentVsc');
        moments.push({ lap: n.startLap ?? undefined, text: label });
      }
      for (const p of facts.penalties.slice(0, 2)) {
        if (p.seconds !== null) {
          moments.push({
            lap: p.issuedLap ?? undefined,
            text: t('momentPenalty', { name: p.driver.name, seconds: p.seconds }),
          });
        }
      }
    }
    if (summary?.biggestGain && moments.length < 5) {
      moments.push({
        text: tSummary('gain', {
          name: summary.biggestGain.driverName,
          grid: summary.biggestGain.grid,
          position: summary.biggestGain.position,
          gain: summary.biggestGain.gain,
        }),
      });
    }
    if (summary?.fastestLap && moments.length < 5) {
      moments.push({ text: tSummary('fastestLap', { name: summary.fastestLap.driverName }) });
    }
    if (summary && summary.dnf.length > 0 && moments.length < 5) {
      moments.push({
        text: tSummary('dnf', {
          count: summary.dnf.length,
          names: summary.dnf.slice(0, 3).map((d) => d.driverName).join(', '),
        }),
      });
    }
  }

  // Milestone badges (concise labels).
  const milestoneLabels: string[] = [];
  for (const m of milestones) {
    if (m.kind === 'youngest-champion') milestoneLabels.push(t('badgeYoungestChampion'));
    else if (m.kind === 'champion') milestoneLabels.push(t('badgeChampion', { season: m.season }));
    else if (m.kind === 'first-win') milestoneLabels.push(t('badgeFirstWin'));
    else if (m.kind === 'first-pole') milestoneLabels.push(t('badgeFirstPole'));
    else if (m.kind === 'first-podium') milestoneLabels.push(t('badgeFirstPodium'));
    else if (m.kind === 'win-streak') milestoneLabels.push(t('badgeWinStreak', { count: m.count }));
    else if (m.kind === 'season-wins' && m.record) milestoneLabels.push(t('badgeSeasonWins', { count: m.count }));
  }

  const subtitle = [localizedRace, circuitName !== localizedRace ? circuitName : null, formattedDate]
    .filter(Boolean)
    .join(' · ');

  return (
    <section
      data-capture="race-story-hero"
      className="relative -mx-5 min-h-[520px] overflow-hidden md:-mx-8 md:min-h-[640px] lg:-mx-16"
    >
      {circuitCoverSrc ? (
        <ApexImage
          src={circuitCoverSrc}
          alt=""
          fill
          priority
          kind="circuit"
          sizes="100vw"
          variants={circuitCoverVariants}
          className="pointer-events-none object-cover object-center"
        />
      ) : (
        <span
          aria-hidden
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 80% 60% at 50% 30%, color-mix(in oklab, var(--accent) 22%, transparent), transparent 70%)',
          }}
        />
      )}
      <span aria-hidden className="apex-progressive-blur" />
      <span aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0a0a0a] via-[#0a0a0a]/65 to-black/25" />
      <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-[#0a0a0a] to-transparent" />
      <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-black/60 to-transparent" />
      <span
        aria-hidden
        className="pointer-events-none absolute -right-6 top-16 hidden select-none font-condensed text-[13rem] font-bold italic leading-none tracking-tighter text-transparent opacity-70 lg:block xl:text-[16rem]"
        style={{ fontFamily: 'var(--font-condensed)', WebkitTextStroke: '1px rgba(255,255,255,0.09)' }}
      >
        APEX
      </span>

      {brand ? <div className="absolute inset-x-0 top-0 z-10 px-5 pt-6 md:px-8 md:pt-8 lg:px-16">{brand}</div> : null}

      <div className="relative z-10 flex min-h-[520px] flex-col justify-end px-5 pb-8 pt-32 md:min-h-[640px] md:px-8 md:pb-10 md:pt-40 lg:px-16">
        <div className="flex flex-wrap items-center gap-2">
          <span className="label-caps inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/50 px-3 py-1 text-accent backdrop-blur-md">
            <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-accent" />
            {t('eyebrow', { season, round })}
          </span>
          {provisional ? (
            <span className="rounded-full border border-amber-400/35 bg-amber-500/15 px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-amber-200 backdrop-blur-md">
              {t('provisional')}
            </span>
          ) : null}
          {milestoneLabels.slice(0, 3).map((badge) => (
            <span
              key={badge}
              className="rounded-full border border-white/15 bg-white/[0.08] px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-white backdrop-blur-md"
            >
              {badge}
            </span>
          ))}
        </div>

        <h1
          lang={locale}
          className="mt-3 max-w-4xl font-condensed text-[clamp(2.15rem,4.6vw+0.8rem,4.4rem)] font-bold uppercase italic leading-[0.94] tracking-tight text-text-hi"
          style={{ fontFamily: 'var(--font-condensed)' }}
        >
          {displayUpper(headline, locale)}
        </h1>

        {subtitle ? <p className="data-tabular mt-2 text-xs text-text-mid sm:text-sm">{subtitle}</p> : null}

        {leadSummary ? (
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-text/90 sm:text-base">
            {leadSummary}
          </p>
        ) : null}

        {moments.length > 0 ? (
          <ul
            aria-label={t('momentsAria')}
            className="mt-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-3"
          >
            {moments.slice(0, 5).map((m, idx) => (
              <li
                key={`${String(m.lap ?? 'x')}-${String(idx)}`}
                className="flex items-start gap-2.5 rounded-[var(--radius-chip)] border border-white/[0.1] bg-black/45 px-3.5 py-2.5 backdrop-blur-md"
              >
                {m.lap !== undefined ? (
                  <span className="mt-0.5 shrink-0 rounded bg-accent/20 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase tabular-nums text-accent-text">
                    {t('lapShort', { lap: m.lap })}
                  </span>
                ) : (
                  <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                )}
                <span className="text-xs leading-snug text-text sm:text-[13px]">{m.text}</span>
              </li>
            ))}
          </ul>
        ) : null}

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <Link
            href={`/season/${String(season)}/round/${String(round)}`}
            className="apex-glass-pill inline-flex min-h-[44px] items-center gap-2 rounded-full border-accent/45 bg-accent/20 px-5 py-2.5 font-mono text-xs font-bold uppercase tracking-wider text-white transition-colors hover:bg-accent/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <span>{t('openRound')}</span>
            <span aria-hidden>→</span>
          </Link>
          {nextRaceLabel ? (
            <span className="font-mono text-xs uppercase tracking-wider text-text-mid">
              {t('nextUp', { race: nextRaceLabel })}
            </span>
          ) : null}
        </div>
      </div>

      {circuitCoverSrc && circuitCoverCredit ? (
        <MediaCredit
          attribution={circuitCoverCredit}
          className="absolute bottom-1.5 right-5 z-20 max-w-[calc(100%-2.5rem)] md:right-8 lg:right-16"
        />
      ) : null}
    </section>
  );
}
