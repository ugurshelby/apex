import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/routing';
import { LiveRaceTracker } from '@/components/home/LiveRaceTracker';
import { PageShell } from '@/components/layout/BentoGrid';
import { ModeLabel } from '@/components/race/ModeLabel';
import { RaceCentre } from '@/components/race/RaceCentre';
import { SeasonStrip } from '@/components/race/SeasonStrip';
import { fetchSeasonSnapshotTyped } from '@/lib/data/f1';
import {
  CURRENT_SEASON,
  getActiveWeekendSession,
  getLiveOrNextRace,
  raceStartMs,
  weekendSessionChips,
} from '@/lib/f1Calendar';
import { getRacesFromCalendar, nowMs } from '@/lib/f1/mrdata';
import { raceName as localRaceName } from '@/lib/i18n/format';
import { isLiveReplayDisabled, parseOpenF1Credentials } from '@/lib/env';
import { getReplayIndex } from '@/lib/replay/index';
import { CACHE_TAGS, secondsToNextPhase, setPageCache } from '@/lib/cache/pageCache';
import { resolveMode } from '@/lib/replay/mode';
import { getCachedReplayFrame, loadReplayPack } from '@/lib/replay/store';
import { localizedAlternates } from '@/lib/seo';

/** Upper bound; data changes and the next session boundary rebuild it earlier (lib/cache/pageCache.ts). */
export const revalidate = 3600;

interface PageProps {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'ui.replay' });
  const title = t('pageTitle');
  const description = t('pageDescription');
  return {
    title,
    description,
    alternates: localizedAlternates('/live', locale),
    openGraph: {
      title,
      description,
      url: '/live',
      type: 'website',
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
    },
  };
}

export default async function LivePage({ params }: PageProps) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'ui.replay' });

  const renderNowMs = nowMs();
  const [calendarData, index] = await Promise.all([
    fetchSeasonSnapshotTyped(CURRENT_SEASON, 'calendar'),
    getReplayIndex(CURRENT_SEASON, revalidate),
  ]);
  const races = getRacesFromCalendar(calendarData);
  await setPageCache({ tags: [CACHE_TAGS.currentSeason], maxAge: secondsToNextPhase(races, renderNowMs, revalidate) });
  const currentRace = getLiveOrNextRace(races, new Date(renderNowMs));
  const sessionChips = weekendSessionChips(currentRace, locale);
  const activeSession = getActiveWeekendSession(sessionChips, renderNowMs, { isHistorical: false });

  const hasCredentials = Boolean(parseOpenF1Credentials(process.env));

  const resolution = resolveMode({
    now: renderNowMs,
    liveWindow: activeSession !== null,
    hasCredentials,
    upstreamRestricted: false,
    requested: null,
    index,
    replayDisabled: isLiveReplayDisabled(),
  });

  if (resolution.mode === 'live' && activeSession) {
    const label = localRaceName(currentRace?.raceName ?? t('pageTitle'), locale);
    const resultsHref = currentRace?.round
      ? `/season/${String(CURRENT_SEASON)}/round/${String(currentRace.round)}`
      : `/season/${String(CURRENT_SEASON)}`;

    return (
      <PageShell>
        <div className="flex flex-col gap-5">
          <SeasonStrip season={CURRENT_SEASON} packs={index.packs} />
          <header className="flex flex-col gap-3 rounded-2xl border border-[#ff1801]/35 bg-surface/85 p-4 md:p-5">
            <ModeLabel mode="live" raceName={label} season={CURRENT_SEASON} />
            <h1 className="headline-lg uppercase text-text-hi">{label}</h1>
          </header>
          <LiveRaceTracker
            startMs={currentRace ? raceStartMs(currentRace) : null}
            initialNowMs={renderNowMs}
            resultsHref={resultsHref}
            sessionLabel={activeSession.label}
            isRaceSession={activeSession.id === 'race'}
            variant="full"
          />
        </div>
      </PageShell>
    );
  }

  if (resolution.mode === 'replay' && resolution.pack) {
    const pack = await loadReplayPack(resolution.pack.packId);
    if (pack) {
      const initialFrame = getCachedReplayFrame(pack, pack.manifest.startT);
      const raceLabel = localRaceName(resolution.pack.name, locale);
      return (
        <PageShell>
          <RaceCentre
            manifest={pack.manifest}
            initialFrame={initialFrame}
            seasonPacks={index.packs}
            raceLabel={raceLabel}
            liveBannerAvailable={resolution.liveBannerAvailable}
          />
        </PageShell>
      );
    }
  }

  // Fallback state (kill-switch active or no pack available yet).
  return (
    <PageShell>
      <div className="flex flex-col gap-5">
        <SeasonStrip season={CURRENT_SEASON} packs={index.packs} />
        <section className="rounded-2xl border border-white/[0.09] bg-surface/85 p-6 md:p-8">
          <span className="label-caps text-text-mid">{t('pageTitle')}</span>
          <h1 className="headline-lg mt-2 uppercase text-text-hi">{t('fallbackTitle')}</h1>
          <p className="body-md mt-2 max-w-2xl text-text-mid">{t('fallbackBody')}</p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              href={`/season/${String(CURRENT_SEASON)}`}
              className="inline-flex min-h-11 items-center rounded-xl border border-white/20 bg-white/[0.1] px-4 font-mono text-xs font-bold uppercase tracking-[0.09em] text-white hover:bg-white/[0.18]"
            >
              {t('openSeasonStandings')}
            </Link>
          </div>
        </section>
      </div>
    </PageShell>
  );
}
