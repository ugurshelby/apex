import type { Metadata } from 'next';
import { displayUpper, latinUpper } from '@/lib/i18n/caps';
import { Suspense } from 'react';
import { Link } from '@/i18n/routing';
import { SITE_NAME, SITE_TAGLINE } from '@/lib/seo';
import { fetchSeasonSnapshotTyped, fetchRoundSnapshot, getOnThisDay } from '@/lib/data/f1';
import { getPublishedStories } from '@/lib/data/stories';
import { getLatestNews } from '@/lib/data/news';
import {
  getConstructorStandings,
  getDriverStandings,
  getLastRaceResult,
  getRaceResultRows,
  getRacesFromCalendar,
  getStandingsRound,
  nowMs,
} from '@/lib/f1/mrdata';
import {
  CURRENT_SEASON,
  getLiveOrNextRace,
  raceStartMs,
  weekendSessionChips,
} from '@/lib/f1Calendar';
import { weekendPhase } from '@/lib/home/weekendPhase';
import { getRaceStory } from '@/lib/data/raceStories';
import { buildRaceSummary } from '@/lib/pulse/raceSummary';
import type { RaceFacts } from '@/lib/pulse/facts';
import type { Milestone } from '@/lib/pulse/milestones';
import type { RaceNarrative } from '@/lib/pulse/narrate';
import { getCircuitFacts } from '@/data/circuits/facts';
import { getCircuitWeather, getCircuitLocation } from '@/lib/data/circuits';
import { getMedia } from '@/lib/media/read';
import { pickWeekendStory } from '@/lib/home/pickWeekendStory';
import { pickOnThisDayImage } from '@/lib/home/onThisDayImage';
import { WeekendHero } from '@/components/home/WeekendHero';
import { RaceStoryHero } from '@/components/home/RaceStoryHero';
import { HeroBrandBar } from '@/components/home/HeroBrandBar';
import { archiveTotals } from '@/lib/history/store';
import { ChampionshipPulse } from '@/components/home/ChampionshipPulse';
import { HomeWireFeed } from '@/components/home/HomeWireFeed';
import { HOME_NEWS_COUNT } from '@/lib/home/homeLayout';
import { HomeAnthologyCard } from '@/components/home/HomeAnthologyCard';
import { LastWinnerCard, LastWinnerPendingCard } from '@/components/home/LastWinnerCard';
import { resolveTeamUiColor } from '@/config/team-colors';
import { OnThisDayCard } from '@/components/home/OnThisDayCard';
import { ChampionBand } from '@/components/pulse/ChampionBand';
import { getTitleDecision, getTitleScenario } from '@/lib/data/pulse';
import { SeasonTicker } from '@/components/home/SeasonTicker';
import { HomePaddockRail } from '@/components/home/HomePaddockRail';
import { CompactRaceModule } from '@/components/race/CompactRaceModule';
import { isLiveReplayDisabled } from '@/lib/env';
import { getReplayIndex } from '@/lib/replay/index';
import { getCachedReplayFrame, loadReplayPack } from '@/lib/replay/store';
import {
  HomePaddockCardFallback,
  HomeArchiveFallback,
} from '@/components/home/HomeFallbacks';
import { PageShell } from '@/components/layout/BentoGrid';
import { BentoCard } from '@/components/bento/BentoCard';

import { getTranslations, setRequestLocale } from 'next-intl/server';
import { formatDate, raceName, circuitName } from '@/lib/i18n/format';
import { CACHE_TAGS, secondsToNextPhase, setPageCache } from '@/lib/cache/pageCache';
import { localizedAlternates } from '@/lib/seo';

/** Upper bound; data changes and the next session boundary rebuild it earlier (lib/cache/pageCache.ts). */
export const revalidate = 7200;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const isTr = locale === 'tr';
  const title = isTr ? `${SITE_NAME} — F1 Arşivi` : `${SITE_NAME} — F1 Archive`;
  const description = isTr
    ? 'Apex — F1 arşivi: telemetri, yarış tekrarları, haberler, pistler ve sezon sıralamaları.'
    : SITE_TAGLINE;
  const urlPath = isTr ? '/tr' : '/';

  return {
    title: { absolute: title },
    description,
    alternates: localizedAlternates('/', locale),
    openGraph: {
      title,
      description,
      url: urlPath,
      type: 'website',
      images: [{ url: '/opengraph-image', width: 1200, height: 630, alt: title }],
    },
    twitter: { card: 'summary_large_image', title, description, images: ['/opengraph-image'] },
  };
}

const paddockCardClass = 'min-h-[320px] w-[min(85vw,22rem)] min-w-[min(85vw,22rem)] shrink-0 snap-start md:w-auto md:min-w-0';

async function HomeHeroBlock({ locale }: { locale: string }) {
  const t = await getTranslations({ locale, namespace: 'ui.home' });
  const calendarData = await fetchSeasonSnapshotTyped(CURRENT_SEASON, 'calendar');
  const renderNowMs = nowMs();
  const now = new Date(renderNowMs);
  const races = getRacesFromCalendar(calendarData);

  await setPageCache({
    tags: [CACHE_TAGS.currentSeason, CACHE_TAGS.news],
    maxAge: secondsToNextPhase(races, renderNowMs, revalidate),
  });

  // Check if a currently-live round already has a published classification so
  // hero, ticker, and winner card agree on race completion.
  const initialPhase = weekendPhase(now, races);
  const publishedRounds = new Set<number>();
  if (initialPhase.phase === 'live' && initialPhase.race?.round != null) {
    const liveRound = Number(initialPhase.race.round);
    if (Number.isInteger(liveRound) && liveRound > 0) {
      const liveResults = await fetchRoundSnapshot(CURRENT_SEASON, liveRound, 'results');
      if (getLastRaceResult(liveResults) !== null) publishedRounds.add(liveRound);
    }
  }
  const phaseState = publishedRounds.size > 0 ? weekendPhase(now, races, { publishedRounds }) : initialPhase;
  const doneCount = phaseState.completedCount;

  const ticker: string[] = [];
  if (races.length > 0) {
    ticker.push(t('tickerSeason', { season: CURRENT_SEASON, done: doneCount, total: races.length }));
  }
  const tickerNext = phaseState.nextRace;
  if (tickerNext) {
    const locality = tickerNext.Circuit?.Location?.locality;
    const nextLabel = locality
      ? latinUpper(locality)
      : displayUpper(tickerNext.Circuit?.circuitName ?? tickerNext.raceName ?? t('nextRound'), locale);
    const nextFacts = getCircuitFacts(tickerNext.Circuit?.circuitId);
    const km = nextFacts?.lengthKm != null ? t('tickerKm', { km: nextFacts.lengthKm }) : '';
    ticker.push(t('tickerNext', { label: nextLabel, km }));
  }

  // Post-race (`after`, 72 h): hero leads with the race story (narrative or verified facts).
  if (phaseState.phase === 'after' && phaseState.race?.round != null) {
    const storyRace = phaseState.race;
    const storyRound = Number(storyRace.round);
    const storyCircuitId = storyRace.Circuit?.circuitId;
    const [storyRow, roundResultsData, circuitMedia] = await Promise.all([
      getRaceStory(CURRENT_SEASON, storyRound, 'race'),
      fetchRoundSnapshot(CURRENT_SEASON, storyRound, 'results'),
      storyCircuitId ? getMedia('circuit', storyCircuitId) : Promise.resolve(null),
    ]);
    const coverImage = circuitMedia && circuitMedia.status === 'image' ? circuitMedia : null;
    const summaryFallback = buildRaceSummary(getRaceResultRows(roundResultsData));
    const facts = (storyRow?.facts as RaceFacts | null) ?? null;
    const milestones = Array.isArray(storyRow?.milestones) ? (storyRow.milestones as unknown as Milestone[]) : [];
    const narrative =
      storyRow?.status === 'published' && storyRow.narrative
        ? (storyRow.narrative as unknown as RaceNarrative)
        : null;
    const provisional = roundResultsData?.MRData?.apexProvisional === true;
    const nextLabel = phaseState.nextRace?.raceName
      ? raceName(phaseState.nextRace.raceName, locale)
      : null;

    return (
      <>
        <RaceStoryHero
          season={CURRENT_SEASON}
          round={storyRound}
          raceNameRaw={storyRace.raceName ?? t('seasonFallback')}
          circuitName={circuitName(storyRace.Circuit?.circuitName, locale)}
          dateIso={storyRace.date ?? null}
          circuitCoverSrc={coverImage?.image.src ?? null}
          circuitCoverVariants={coverImage?.image.variants}
          circuitCoverCredit={coverImage?.attribution}
          narrative={narrative}
          facts={facts}
          summaryFallback={summaryFallback}
          milestones={milestones}
          provisional={provisional}
          nextRaceLabel={nextLabel}
          brand={<HeroBrandBar totals={archiveTotals(doneCount)} />}
        />
        <div className="mt-6 md:mt-8">
          <SeasonTicker items={ticker} />
        </div>
      </>
    );
  }

  const heroRace = phaseState.race ?? getLiveOrNextRace(races, now);
  const circuitId = heroRace?.Circuit?.circuitId;
  const heroRound = heroRace?.round != null ? Number(heroRace.round) : null;

  const [circuitWeather, nextRaceLocation, circuitMedia, scenario] = await Promise.all([
    circuitId ? getCircuitWeather(circuitId) : Promise.resolve(null),
    circuitId ? getCircuitLocation(circuitId) : Promise.resolve(null),
    circuitId ? getMedia('circuit', circuitId) : Promise.resolve(null),
    phaseState.phase === 'before' && heroRound != null && Number.isInteger(heroRound)
      ? getTitleScenario(CURRENT_SEASON, heroRound).catch(() => null)
      : Promise.resolve(null),
  ]);
  const nextRaceTitle = raceName(heroRace?.raceName ?? heroRace?.Circuit?.Location?.country ?? t('seasonFallback'), locale);
  const nextRaceCircuit = circuitName(heroRace?.Circuit?.circuitName, locale);
  const nextRaceDate = heroRace?.date ? formatDate(`${heroRace.date}T12:00:00Z`, locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '';
  const nextRaceStart = heroRace ? raceStartMs(heroRace) : null;
  const isLive = phaseState.phase === 'live';
  const isSeasonComplete = phaseState.phase === 'idle' && races.length > 0 && doneCount >= races.length;
  const coverImage = circuitMedia && circuitMedia.status === 'image' ? circuitMedia : null;
  const circuitCover = coverImage?.image.src ?? null;
  const nextRaceFacts = getCircuitFacts(heroRace?.Circuit?.circuitId);

  const eyebrow = heroRace?.round
    ? t('eyebrowRound', { season: CURRENT_SEASON, round: heroRace.round })
    : t('eyebrowNext', { season: CURRENT_SEASON });
  const subtitle = [nextRaceCircuit, nextRaceDate].filter(Boolean).join(' · ');

  let clinchLine: string | null = null;
  if (scenario) {
    clinchLine =
      scenario.outscoreBy > 0
        ? t('clinchOutscore', {
            leader: scenario.leaderName,
            rival: scenario.rivalName,
            points: scenario.outscoreBy,
          })
        : t('clinchProtect', {
            leader: scenario.leaderName,
            rival: scenario.rivalName,
            points: Math.abs(scenario.outscoreBy),
          });
  }

  return (
    <>
      <WeekendHero
        eyebrow={eyebrow}
        title={nextRaceTitle}
        subtitle={subtitle || undefined}
        countdownTargetMs={isSeasonComplete ? null : nextRaceStart}
        circuitCoverSrc={circuitCover}
        circuitCoverVariants={coverImage?.image.variants}
        circuitCoverCredit={coverImage?.attribution}
        sessions={weekendSessionChips(heroRace, locale)}
        circuitTimeZone={nextRaceLocation?.timeZone ?? nextRaceFacts?.timeZone}
        weather={circuitWeather}
        isLive={isLive}
        seasonComplete={isSeasonComplete}
        season={CURRENT_SEASON}
        seasonHref={`/season/${String(CURRENT_SEASON)}`}
        resultsHref={heroRace?.round ? `/season/${String(CURRENT_SEASON)}/round/${String(heroRace.round)}` : undefined}
        clinchLine={clinchLine}
        brand={<HeroBrandBar totals={archiveTotals(doneCount)} />}
      />
      <div className="mt-6 md:mt-8">
        <SeasonTicker items={ticker} />
      </div>
    </>
  );
}

async function HomeStandingsColumn({ season }: { season: number }) {
  const [standingsData, constructorData] = await Promise.all([
    fetchSeasonSnapshotTyped(season, 'standings_drivers'),
    fetchSeasonSnapshotTyped(season, 'standings_constructors'),
  ]);
  const standings = getDriverStandings(standingsData, 6);
  const constructors = getConstructorStandings(constructorData, 3);
  const standingsRound = getStandingsRound(standingsData);
  const leaderColor = standings[0]
    ? resolveTeamUiColor(standings[0].constructorId, standings[0].constructorName, season)
    : undefined;
  return (
    <BentoCard span={4} ambientColor={leaderColor} captureId="championship-pulse" className={paddockCardClass}>
      <ChampionshipPulse drivers={standings} constructors={constructors} season={season} standingsRound={standingsRound} />
    </BentoCard>
  );
}

async function HomeWireColumn({ season }: { season: number }) {
  const news = await getLatestNews(HOME_NEWS_COUNT, { includeImageless: true });
  return (
    <BentoCard span={4} ambientColor="#ff1801" captureId="home-news-wire" className={paddockCardClass}>
      <HomeWireFeed items={news} season={season} />
    </BentoCard>
  );
}

/**
 * Right column of the home bento: last race winner on top, anthology story
 * underneath — two equal-height cards (see docs/design/apex-component-rules.md §2.4).
 */
async function HomeRightStack({ locale }: { locale: string }) {
  return (
    <div className={`col-span-1 grid grid-rows-2 gap-4 md:col-span-4 md:gap-5 lg:col-span-4 lg:gap-6 ${paddockCardClass}`}>
      <HomeLastWinnerCell />
      <HomeAnthologyCell locale={locale} />
    </div>
  );
}

async function HomeLastWinnerCell() {
  const calendarData = await fetchSeasonSnapshotTyped(CURRENT_SEASON, 'calendar');
  const races = getRacesFromCalendar(calendarData);
  const now = new Date(nowMs());
  const phaseState = weekendPhase(now, races);
  // If a race is currently live and its classification is already published, show it;
  // otherwise keep the previous completed race instead of prematurely switching to pending.
  let previousRace = phaseState.lastCompletedRace;
  if (phaseState.phase === 'live' && phaseState.race?.round != null) {
    const liveRound = Number(phaseState.race.round);
    if (Number.isInteger(liveRound) && liveRound > 0) {
      const liveResults = await fetchRoundSnapshot(CURRENT_SEASON, liveRound, 'results');
      if (getLastRaceResult(liveResults) !== null) {
        previousRace = phaseState.race;
      }
    }
  }
  const round = previousRace?.round != null ? Number(previousRace.round) : null;
  const results = round != null && Number.isFinite(round) ? await fetchRoundSnapshot(CURRENT_SEASON, round, 'results') : null;
  const recap = getLastRaceResult(results);
  const winner = recap?.podium[0];
  if (!recap || !winner) {
    // Race finished, official classification not published yet.
    return previousRace?.round != null ? (
      <LastWinnerPendingCard
        raceNameRaw={previousRace.raceName}
        circuitNameRaw={previousRace.Circuit?.circuitName}
        dateIso={previousRace.date}
        round={String(previousRace.round)}
        season={CURRENT_SEASON}
      />
    ) : (
      <HomePaddockCardFallback className="!min-h-[240px] !min-w-0" />
    );
  }
  const driverMedia = winner.driverId ? await getMedia('driver', winner.driverId) : null;
  const teamColor = resolveTeamUiColor(winner.constructorId || undefined, winner.constructorName, CURRENT_SEASON);
  return <LastWinnerCard recap={recap} teamColor={teamColor} driverMedia={driverMedia} />;
}

async function HomeAnthologyCell({ locale }: { locale: string }) {
  const t = await getTranslations({ locale, namespace: 'ui.home' });
  const [calendarData, stories] = await Promise.all([
    fetchSeasonSnapshotTyped(CURRENT_SEASON, 'calendar'),
    getPublishedStories(),
  ]);
  const nextRace = getLiveOrNextRace(getRacesFromCalendar(calendarData), new Date(nowMs()));
  const featuredStory = pickWeekendStory(stories, [
    nextRace?.raceName,
    nextRace?.Circuit?.circuitName,
    nextRace?.Circuit?.Location?.locality,
    nextRace?.Circuit?.Location?.country,
  ]);

  return featuredStory ? (
    <HomeAnthologyCard story={featuredStory} />
  ) : (
    <BentoCard span={4} className="!col-span-1 !p-0">
        <Link href="/anthology" className="flex h-full min-h-[240px] flex-col justify-end p-6">
          <span className="label-caps text-accent">{t('anthologyKicker')}</span>
          <span
            className="mt-2 font-condensed text-2xl font-700 uppercase italic text-text-hi"
            style={{ fontFamily: 'var(--font-condensed)' }}
          >
            {t('longReads')}
          </span>
          <span className="mt-2 body-md text-text-mid">{t('openArchive')}</span>
        </Link>
    </BentoCard>
  );
}

/** Champion mode: leads the page from the race that settles the title to the end of the season. */
async function HomeChampionBand() {
  const decision = await getTitleDecision(CURRENT_SEASON);
  if (!decision) return null;
  return (
    <ChampionBand
      decision={decision}
      teamColor={resolveTeamUiColor(decision.constructorId ?? undefined, decision.constructorName, CURRENT_SEASON)}
    />
  );
}

async function HomeReplayModule({ locale }: { locale: string }) {
  if (isLiveReplayDisabled()) return null;
  const [calendarData, index] = await Promise.all([
    fetchSeasonSnapshotTyped(CURRENT_SEASON, 'calendar'),
    getReplayIndex(CURRENT_SEASON),
  ]);
  const races = getRacesFromCalendar(calendarData);
  const phaseState = weekendPhase(new Date(nowMs()), races);
  // During a live session, the hero live tracker owns the live surface (§8.3).
  if (phaseState.phase === 'live') return null;

  const latest = [...index.packs].sort((a, b) => b.round - a.round).at(0);
  if (!latest) return null;

  const pack = await loadReplayPack(latest.packId);
  if (!pack) return null;
  const initialFrame = getCachedReplayFrame(pack, pack.manifest.startT);
  return (
    <div className="bento-deferred">
      <CompactRaceModule
        manifest={pack.manifest}
        initialFrame={initialFrame}
        raceLabel={raceName(latest.name, locale)}
      />
    </div>
  );
}

async function HomeArchiveBlock() {
  const onThisDay = await getOnThisDay();
  if (onThisDay.length === 0) return null;
  const image = await pickOnThisDayImage(onThisDay[0], getMedia);
  return (
    <div className="bento-deferred">
      <OnThisDayCard entries={onThisDay} image={image} />
    </div>
  );
}

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  // Always the current season: no page linked `/?season=`, and reading searchParams would make the page uncacheable.
  const season = CURRENT_SEASON;

  return (
    <PageShell className="!pt-0 lg:!pt-0">
      {/* Not behind its own Suspense: the hero's height depends on the race name and the schedule panel, so a
          fixed-height fallback made everything below jump when it streamed in (Lighthouse CLS 0.106, 2026-10-12).
          Rendering it with the page also puts the LCP image in the first page chunk. Its reads are cached DB rows. */}
      <HomeHeroBlock locale={locale} />

      <div className="mt-6 flex flex-col gap-6 md:mt-8 md:gap-8">
        {/* Not behind Suspense: streaming it in would push the paddock rail down (CLS). Its reads are cached DB rows. */}
        <HomeChampionBand />
        <HomePaddockRail>
          <Suspense fallback={<HomePaddockCardFallback />}>
            <HomeStandingsColumn season={season} />
          </Suspense>
          <Suspense fallback={<HomePaddockCardFallback />}>
            <HomeWireColumn season={season} />
          </Suspense>
          <Suspense fallback={<HomePaddockCardFallback />}>
            <HomeRightStack locale={locale} />
          </Suspense>
        </HomePaddockRail>

        <Suspense fallback={null}>
          <HomeReplayModule locale={locale} />
        </Suspense>

        <Suspense fallback={<HomeArchiveFallback />}>
          <HomeArchiveBlock />
        </Suspense>
      </div>
    </PageShell>
  );
}
