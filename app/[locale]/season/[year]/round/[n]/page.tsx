import type { Metadata } from 'next';
import { displayUpper } from '@/lib/i18n/caps';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { countryName, raceName as localRaceName } from '@/lib/i18n/format';
import { weatherSummary } from '@/lib/i18n/labels';
import { notFound } from 'next/navigation';
import { fetchRoundSnapshot, fetchSeasonSnapshotTyped, type MrData } from '@/lib/data/f1';
import {
  getRacesFromCalendar,
  getRaceResultRows,
  getSprintResultRows,
  getQualifyingRows,
  getPitStopRows,
  nowMs,
} from '@/lib/f1/mrdata';
import {
  CURRENT_SEASON,
  F1_SEASON_MIN,
  raceStartMs,
  weekendSessionChips,
  getActiveWeekendSession,
} from '@/lib/f1Calendar';
import { getCircuitWeather } from '@/lib/data/circuits';
import { getCircuitFacts } from '@/data/circuits/facts';
import { getMedia } from '@/lib/media/read';
import { cacheSeasonPage, secondsToNextPhase, CURRENT_SEASON_MAX_AGE_S } from '@/lib/cache/pageCache';
import { getRaceStory, getRoundLapPositions } from '@/lib/data/raceStories';
import { getLatestNews } from '@/lib/data/news';
import { selectPaddockReaction } from '@/lib/pulse/view';
import { circuitIconSrc } from '@/lib/assets/f1-icons';
import { teamThemeVars } from '@/lib/theme';
import { BentoGrid } from '@/components/layout/BentoGrid';
import { BentoCard } from '@/components/bento/BentoCard';
import { JsonLd } from '@/components/seo/JsonLd';
import { sportsEventJsonLd, localizedAlternates } from '@/lib/seo';
import { RaceSummaryCard } from '@/components/pulse/RaceSummaryCard';
import { buildRaceSummary } from '@/lib/pulse/raceSummary';
import { RaceStory } from '@/components/round/RaceStory';
import { WeekendSessionStrip } from '@/components/round/WeekendSessionStrip';
import { RoundLiveControl } from '@/components/round/RoundLiveControl';
import { RoundSessionHub } from '@/components/round/RoundSessionHub';
import { CircuitTechnicalBriefCard } from '@/components/round/CircuitTechnicalBriefCard';
import { EmbeddedReplay } from '@/components/race/EmbeddedReplay';
import { isLiveReplayDisabled } from '@/lib/env';
import { getReplayEntryByRound } from '@/lib/replay/index';
import { getCachedReplayFrame, loadReplayPack } from '@/lib/replay/store';

// Same dynamic posture as /season: current-season rounds must pass the
// staleness→live read path on every request; historical rounds are DB-stable.
/** Cached per URL, rebuilt at most every 5 minutes. */
export const revalidate = 2592000;

/** No build-time prerender: each URL is rendered on its first request, then served from the cache. */
export function generateStaticParams() {
  return [];
}

const MAX_ROUNDS = 35;

/** OpenF1-built snapshots carry `MRData.apexProvisional`; Jolpica rows do not. */
function isProvisional(data: MrData | null): boolean {
  return data?.MRData?.apexProvisional === true;
}

interface PageProps {
  params: Promise<{ year: string; n: string; locale: string }>;
}

function parseParams(raw: { year: string; n: string }): { year: number; round: number } | null {
  const year = Number(raw.year);
  const round = Number(raw.n);
  if (!Number.isInteger(year) || year < F1_SEASON_MIN || year > CURRENT_SEASON) return null;
  if (!Number.isInteger(round) || round < 1 || round > MAX_ROUNDS) return null;
  return { year, round };
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const resolvedParams = await params;
  const parsed = parseParams(resolvedParams);
  const { locale } = resolvedParams;
  const t = await getTranslations({ locale, namespace: 'ui.pages.round' });
  if (!parsed) return { title: (await getTranslations({ locale, namespace: 'system.entityNotFound' }))('round') };
  const { year, round } = parsed;

  const calendar = await fetchSeasonSnapshotTyped(year, 'calendar');
  const calendarRaces = getRacesFromCalendar(calendar);
  const race = calendarRaces.find((r) => Number(r.round) === round);
  if (calendarRaces.length > 0 && !race) {
    return { title: (await getTranslations({ locale, namespace: 'system.entityNotFound' }))('round') };
  }
  const raceName = localRaceName(race?.raceName ?? t('fallbackName', { round }), locale);
  const title = t('title', { name: raceName, year });
  const description = t('description', { name: raceName, round, year });
  const path = `/season/${String(year)}/round/${String(round)}`;

  return {
    title,
    description,
    alternates: localizedAlternates(path, locale),
    openGraph: {
      title: t('og', { title }),
      description,
      url: path,
      type: 'website',
      images: [{ url: '/opengraph-image', width: 1200, height: 630, alt: raceName }],
    },
    twitter: { card: 'summary_large_image', title: t('og', { title }), description, images: ['/opengraph-image'] },
  };
}

export default async function RoundPage({ params }: PageProps) {
  const resolved = await params;
  const { locale } = resolved;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: 'ui.pages.round' });
  const tHub = await getTranslations({ locale, namespace: 'ui.pages.round.hub' });
  const tc = await getTranslations({ locale, namespace: 'ui.circuit' });
  // Before notFound(): a round or season added later must not stay a 404.
  await cacheSeasonPage(Number(resolved.year));
  const parsed = parseParams(resolved);
  if (!parsed) notFound();
  const { year, round } = parsed;

  const calendar = await fetchSeasonSnapshotTyped(year, 'calendar');
  const calendarRaces = getRacesFromCalendar(calendar);
  const race = calendarRaces.find((r) => Number(r.round) === round);
  // An empty calendar means the snapshot is missing, not that the round does not exist.
  if (calendarRaces.length > 0 && !race) notFound();

  // The session hub switches to live at a session start, so the page expires at that moment.
  await cacheSeasonPage(year, secondsToNextPhase(race ? [race] : [], nowMs(), CURRENT_SEASON_MAX_AGE_S));

  const circuitId = race?.Circuit?.circuitId;

  const [resultsData, qualiData, sprintData, pitstopsData, lapPositions, raceStory, weather, circuitMedia] = await Promise.all([
    fetchRoundSnapshot(year, round, 'results'),
    fetchRoundSnapshot(year, round, 'qualifying'),
    fetchRoundSnapshot(year, round, 'sprint'),
    fetchRoundSnapshot(year, round, 'pitstops'),
    getRoundLapPositions(year, round),
    getRaceStory(year, round, 'race'),
    circuitId ? getCircuitWeather(circuitId) : Promise.resolve(null),
    circuitId ? getMedia('circuit', circuitId) : Promise.resolve(null),
  ]);

  const paddockNews = raceStory
    ? selectPaddockReaction(
        await getLatestNews(40, { includeImageless: true }),
        race ? raceStartMs(race) : null,
        3,
      )
    : [];

  const circuitFacts = circuitId ? getCircuitFacts(circuitId, locale) : null;
  const circuitSvg = circuitId ? circuitIconSrc(circuitId) : null;
  const sessionChips = weekendSessionChips(race, locale);

  const results = getRaceResultRows(resultsData);
  const sprint = getSprintResultRows(sprintData);
  const quali = getQualifyingRows(qualiData);
  const pitstops = getPitStopRows(pitstopsData);

  const winner = results.at(0) ?? null;
  const poleRow = quali.at(0) ?? null;
  const raceSummary = buildRaceSummary(results);
  const theme = teamThemeVars(winner?.constructorName ?? poleRow?.constructorName, year);

  const isHistorical = year < CURRENT_SEASON;
  const currentNowMs = nowMs();
  const activeSession = getActiveWeekendSession(sessionChips, currentNowMs, { isHistorical });

  // Load embedded season replay pack only when no live session is active on this round.
  const replayEntry =
    !activeSession && year === CURRENT_SEASON && !isLiveReplayDisabled()
      ? await getReplayEntryByRound(year, round)
      : null;
  const replayPack = replayEntry ? await loadReplayPack(replayEntry.packId) : null;
  const replayInitialFrame = replayPack
    ? getCachedReplayFrame(replayPack, replayPack.manifest.startT)
    : null;

  const raceNameValue = race?.raceName?.trim();
  const circuitNameValue = race?.Circuit?.circuitName?.trim();
  const localityValue = race?.Circuit?.Location?.locality?.trim() ?? null;
  const countryValue = race?.Circuit?.Location?.country?.trim();
  const startDateValue = race?.date?.trim();
  const localizedCountry = countryValue ? countryName(countryValue, locale) : null;
  const localizedWeather = weather ? weatherSummary(weather.weatherCode, weather.summary, locale) : null;

  const eventJsonLd =
    raceNameValue && circuitNameValue && countryValue && startDateValue
      ? sportsEventJsonLd({
        name: raceNameValue,
        startDate: startDateValue,
        circuitName: circuitNameValue,
        locality: race?.Circuit?.Location?.locality?.trim(),
        country: countryValue,
        round,
        season: year,
        url: `/season/${String(year)}/round/${String(round)}`,
      })
      : null;

  const hasCompanionBrief = Boolean(circuitId && circuitFacts);

  return (
    <main
      id="main-content"
      style={theme as React.CSSProperties}
      className="mx-auto w-full max-w-[var(--container-max)] flex-1 bg-bg px-5 py-8 pb-mobile-nav md:px-8 md:pb-24 lg:px-16 lg:py-12"
    >
      {eventJsonLd ? <JsonLd data={eventJsonLd} /> : null}

      <header className="mb-7 flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="label-caps text-text-mid">
              {t('header', { round, year })}
              {localizedCountry ? ` · ${localizedCountry}` : ''}
            </span>
            {activeSession ? (
              <span className="apex-glass-pill inline-flex items-center gap-1.5 rounded-full border-accent/45 px-2.5 py-1 font-mono text-[10px] font-semibold uppercase leading-none tracking-[0.1em] text-white">
                <span aria-hidden className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent motion-reduce:animate-none" />
                <span>{tHub('trackActive')}</span>
                <span aria-hidden className="text-white/35">·</span>
                <span className="text-accent-text">{activeSession.label}</span>
              </span>
            ) : null}
          </div>

          {weather ? (
            <div className="apex-glass-pill inline-flex items-center gap-2 rounded-full px-3 py-1 font-mono text-xs text-text-mid">
              <span aria-hidden className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400 motion-reduce:animate-none" />
              <span className="font-semibold tabular-nums text-white">{weather.temperatureC}°C</span>
              <span aria-hidden className="text-white/30">·</span>
              <span>{localizedWeather}</span>
              {weather.windKmh ? (
                <>
                  <span aria-hidden className="text-white/30">·</span>
                  <span className="tabular-nums">{tc('kmh', { value: weather.windKmh })}</span>
                </>
              ) : null}
            </div>
          ) : null}
        </div>

        <h1 className="headline-lg uppercase text-text-hi">
          {displayUpper(localRaceName(race?.raceName ?? t('fallbackName', { round }), locale), locale)}
        </h1>

        {winner ? (
          <p className="data-tabular text-text-mid">
            {t('winner')} <span className="text-text-hi">{winner.driverName}</span> · {winner.constructorName}
          </p>
        ) : circuitNameValue ? (
          <p className="font-mono text-xs text-text-mid">
            {circuitNameValue}
            {circuitFacts?.lengthKm ? ` · ${String(circuitFacts.lengthKm)} km` : ''}
            {circuitFacts?.corners ? ` · ${String(circuitFacts.corners)} ${tc('cornersShort')}` : ''}
          </p>
        ) : null}

        <WeekendSessionStrip
          sessions={sessionChips}
          initialNowMs={currentNowMs}
          isHistorical={isHistorical}
          circuitTimeZone={circuitFacts?.timeZone}
        />
      </header>

      <BentoGrid>
        {activeSession ? (
          <RoundLiveControl
            activeSession={activeSession}
            initialNowMs={currentNowMs}
            season={year}
            poleDriver={
              poleRow
                ? {
                  driverName: poleRow.driverName,
                  constructorName: poleRow.constructorName,
                  constructorId: poleRow.constructorId,
                  bestTime: poleRow.q3 || poleRow.q2 || poleRow.q1,
                }
                : null
            }
            weatherSummaryText={localizedWeather}
            temperatureC={weather?.temperatureC ?? null}
            windKmh={weather?.windKmh ?? null}
            windLabel={weather?.windKmh ? tc('kmh', { value: weather.windKmh }) : null}
            lengthKm={circuitFacts?.lengthKm ?? null}
            corners={circuitFacts?.corners ?? null}
            cornersShortLabel={tc('cornersShort')}
          />
        ) : replayPack && replayInitialFrame && replayEntry ? (
          <div className="col-span-1 md:col-span-8 lg:col-span-12">
            <EmbeddedReplay
              manifest={replayPack.manifest}
              initialFrame={replayInitialFrame}
              raceLabel={localRaceName(replayEntry.name, locale)}
            />
          </div>
        ) : null}

        {raceStory ? (
          <RaceStory
            story={raceStory}
            results={results}
            lapPositions={lapPositions}
            paddockNews={paddockNews}
            season={year}
          />
        ) : raceSummary ? (
          <BentoCard span={12}>
            <RaceSummaryCard summary={raceSummary} />
          </BentoCard>
        ) : null}

        <RoundSessionHub
          year={year}
          results={results}
          sprint={sprint}
          qualifying={quali}
          pitstops={pitstops}
          provisional={{
            results: isProvisional(resultsData),
            sprint: isProvisional(sprintData),
            qualifying: isProvisional(qualiData),
          }}
          activeSessionId={activeSession?.id ?? null}
          hasCompanionBrief={hasCompanionBrief}
        />

        {hasCompanionBrief && circuitId && circuitFacts ? (
          <CircuitTechnicalBriefCard
            circuitId={circuitId}
            circuitName={circuitNameValue ?? circuitId}
            locality={localityValue}
            countryLabel={localizedCountry}
            year={year}
            facts={circuitFacts}
            media={circuitMedia}
            svgSrc={circuitSvg}
            locale={locale}
          />
        ) : null}
      </BentoGrid>
    </main>
  );
}
