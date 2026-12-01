import { useLocale, useTranslations } from 'next-intl';
import { BentoCard } from '@/components/bento/BentoCard';
import { KeyMoments } from '@/components/round/KeyMoments';
import { PositionChart } from '@/components/round/PositionChart';
import { Movers } from '@/components/round/Movers';
import { Penalties } from '@/components/round/Penalties';
import { PaddockReaction } from '@/components/round/PaddockReaction';
import type { NewsItem } from '@/lib/data/types';
import type { RaceResultRow } from '@/lib/f1/mrdata';
import type { LapPositionsSnapshot } from '@/lib/f1/raceEvents';
import type { RaceFacts } from '@/lib/pulse/facts';
import type { RaceNarrative } from '@/lib/pulse/narrate';
import { deriveKeyMoments, deriveMovers, derivePositionChart } from '@/lib/pulse/view';
import type { RaceStoryRow } from '@/types/database';

/**
 * Round page "Race Story" section (Faz 21.7).
 * Renders nothing (no empty card) when no `race_stories` row exists for the round.
 */
export function RaceStory({
  story,
  results,
  lapPositions,
  paddockNews,
  season,
}: {
  story: RaceStoryRow | null;
  results: readonly RaceResultRow[];
  lapPositions: LapPositionsSnapshot | null;
  paddockNews: readonly NewsItem[];
  season: number;
}) {
  const t = useTranslations('ui.pages.round.story');
  const locale = useLocale();
  const isTr = locale === 'tr';

  if (!story) return null;

  const facts = story.facts as unknown as RaceFacts;
  const narrative =
    story.status === 'published' && story.narrative
      ? (story.narrative as unknown as RaceNarrative)
      : null;
  const loc = narrative ? (isTr ? narrative.tr : narrative.en) : null;

  const moments = deriveKeyMoments(facts, narrative, locale);
  const movers = deriveMovers(results, season, 3);
  const chart = derivePositionChart(lapPositions, results, season, 10);

  return (
    <BentoCard span={12} className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.04] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-accent-text">
            <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-accent" />
            {t('eyebrow')}
          </span>
          {!story.source_final ? (
            <span className="rounded-full border border-amber-400/35 bg-amber-500/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-amber-200">
              {t('provisionalStory')}
            </span>
          ) : null}
        </div>
        {loc?.title ? (
          <h2
            className="font-condensed text-[clamp(1.6rem,3vw,2.35rem)] font-bold uppercase italic leading-[0.98] tracking-tight text-text-hi"
            style={{ fontFamily: 'var(--font-condensed)' }}
          >
            {loc.title}
          </h2>
        ) : (
          <h2
            className="font-condensed text-[clamp(1.6rem,3vw,2.35rem)] font-bold uppercase italic leading-[0.98] tracking-tight text-text-hi"
            style={{ fontFamily: 'var(--font-condensed)' }}
          >
            {t('heading')}
          </h2>
        )}
        {loc?.summary ? (
          <p className="max-w-3xl text-sm leading-relaxed text-text-mid sm:text-[15px]">
            {loc.summary}
          </p>
        ) : null}
      </div>

      {chart ? <PositionChart chart={chart} /> : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <KeyMoments moments={moments} />
        <div className="flex flex-col gap-6">
          <Movers movers={movers} />
          <Penalties penalties={facts.penalties} />
        </div>
      </div>

      <PaddockReaction items={paddockNews} />
    </BentoCard>
  );
}
