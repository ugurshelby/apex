import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { getSeasonData } from '@/lib/data/f1';
import { getMediaBatch } from '@/lib/media/read';
import { cacheSeasonPage } from '@/lib/cache/pageCache';
import { CURRENT_SEASON, F1_SEASON_MIN, getNextRace } from '@/lib/f1Calendar';
import { PageShell, BentoGrid } from '@/components/layout/BentoGrid';
import { SeasonTitleFightHero } from '@/components/season/SeasonTitleFightHero';
import { SeasonTimeline } from '@/components/season/SeasonTimeline';
import { HorizontalRaceStrip } from '@/components/season/HorizontalRaceStrip';
import { DriverPodiumStandings } from '@/components/season/DriverPodiumStandings';
import { TeamTelemetryBars } from '@/components/season/TeamTelemetryBars';
import { SeasonHighlightTiles } from '@/components/season/SeasonHighlightTiles';
import nextDynamic from 'next/dynamic';
import { BentoCard } from '@/components/bento/BentoCard';
import { LatestRaceCard } from '@/components/home/LatestRaceCard';

const SeasonProgressionChart = nextDynamic(
  () => import('@/components/season/SeasonProgressionChart').then((m) => m.SeasonProgressionChart),
  {
    loading: () => <div className="h-64 rounded-2xl bg-surface border border-hairline animate-pulse" />,
  }
);
import { localizedAlternates } from '@/lib/seo';
import { SeasonRail } from '@/components/history/SeasonRail';
import { SeasonChampions } from '@/components/history/SeasonChampions';
import { seasonRailYears } from '@/lib/history/seasons';
import { getMachineryCarsForSeason } from '@/data/machinery/cars';
import { MachineryCrossLink } from '@/components/machinery/MachineryCrossLink';
import { FilmGrain } from '@/components/layout/FilmGrain';
import { ChampionBand } from '@/components/pulse/ChampionBand';
import { getTitleDecision } from '@/lib/data/pulse';
import { resolveTeamUiColor } from '@/config/team-colors';

/** Cached per URL, rebuilt at most every 5 minutes. */
export const revalidate = 2592000;

/** No build-time prerender: each URL is rendered on its first request, then served from the cache. */
export function generateStaticParams() {
  return [];
}

interface PageProps {
  params: Promise<{ year: string; locale: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { year: yearStr, locale } = await params;
  const year = Number(yearStr);
  const t = await getTranslations({ locale, namespace: 'ui.pages.seasonYear' });
  if (!Number.isInteger(year) || year < F1_SEASON_MIN || year > CURRENT_SEASON) {
    return { title: (await getTranslations({ locale, namespace: 'system.entityNotFound' }))('season') };
  }

  const title = t('title', { year });
  const description = t('description', { year });

  return {
    title,
    description,
    openGraph: {
      title: t('og', { title }),
      description,
      url: `/season/${year}`,
      type: 'website',
    },
    twitter: { card: 'summary_large_image', title: t('og', { title }), description },
    alternates: localizedAlternates(`/season/${year}`, locale),
  };
}

export default async function HistoricalSeasonPage({ params }: PageProps) {
  const { year: yearStr, locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: 'ui.pages' });
  const year = Number(yearStr);

  // Before notFound(): next year's 404 must not outlive New Year.
  await cacheSeasonPage(year);
  if (!Number.isInteger(year) || year < F1_SEASON_MIN || year > CURRENT_SEASON) {
    notFound();
  }

  const [seasonData, titleDecision] = await Promise.all([
    getSeasonData(year),
    // Only the live season: finished seasons show their champion in SeasonChampions.
    year === CURRENT_SEASON ? getTitleDecision(year) : Promise.resolve(null),
  ]);
  const { standings, constructors, races, raceSummaries, highlights, recap, evolutionSeries, driverStats, constructorStats } = seasonData;
  const podiumMediaMap = await getMediaBatch(
    'driver',
    standings.slice(0, 3).map((d) => d.driverId),
  );
  const podiumMedia = Object.fromEntries(podiumMediaMap);

  const railYears = seasonRailYears(
    Array.from({ length: CURRENT_SEASON - F1_SEASON_MIN + 1 }, (_, i) => F1_SEASON_MIN + i),
  );

  const nextRace = year === CURRENT_SEASON ? getNextRace(races) : undefined;
  const nextRound = nextRace?.round != null ? String(nextRace.round) : undefined;
  const leader = standings[0];
  const challenger = standings[1] ?? null;
  const machineryCars = getMachineryCarsForSeason(year);

  if (!leader) {
    return (
      <PageShell>
        <span className="label-caps text-text-mid">{t('seasonYear.noStandings', { year })}</span>
      </PageShell>
    );
  }

  return (
    <PageShell>
      <div className="relative w-full max-w-full min-w-0">
        <FilmGrain className="fixed inset-0 z-0 h-full w-full" />

        <div className="relative z-10 flex w-full max-w-full min-w-0 flex-col">
          <SeasonRail years={railYears} selected={year} hrefTemplate="/season/{year}" className="mb-4 md:mb-6" />

          {titleDecision ? (
            <div className="mb-4 md:mb-6">
              <ChampionBand
                decision={titleDecision}
                teamColor={resolveTeamUiColor(titleDecision.constructorId ?? undefined, titleDecision.constructorName, year)}
              />
            </div>
          ) : null}
          <SeasonTitleFightHero
            year={year}
            minSeason={F1_SEASON_MIN}
            currentSeason={CURRENT_SEASON}
            leader={leader}
            challenger={challenger}
          />

          <SeasonChampions year={year} />

          {races.length > 0 ? (
            <SeasonTimeline races={races} nextRound={nextRound} />
          ) : null}

          {raceSummaries.length > 0 ? (
            <HorizontalRaceStrip summaries={raceSummaries} nextRound={nextRound} season={year} />
          ) : null}

          {evolutionSeries && evolutionSeries.length > 0 ? (
            <div className="my-4 md:my-6 bento-deferred">
              <SeasonProgressionChart series={evolutionSeries} season={year} />
            </div>
          ) : null}

          {machineryCars.length > 0 ? (
            <div className="my-4 md:my-6 bento-deferred">
              <MachineryCrossLink cars={machineryCars} locale={locale} />
            </div>
          ) : null}

          <BentoGrid>
            <DriverPodiumStandings
              drivers={standings}
              constructors={constructors}
              driverStats={driverStats}
              constructorStats={constructorStats}
              podiumMedia={podiumMedia}
              season={year}
            />
            {constructors.length > 0 ? (
              <TeamTelemetryBars teams={constructors} season={year} />
            ) : null}
            {highlights ? (
              <SeasonHighlightTiles highlights={highlights} />
            ) : null}
            <BentoCard span={4}>
              {recap ? (
                <LatestRaceCard recap={recap} season={year} />
              ) : (
                <span className="label-caps text-text-mid">
                  {year < CURRENT_SEASON ? t('season.concluded') : t('season.noCompleted')}
                </span>
              )}
            </BentoCard>
          </BentoGrid>
        </div>
      </div>
    </PageShell>
  );
}
