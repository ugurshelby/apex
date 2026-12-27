import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/routing';
import { PageShell } from '@/components/layout/BentoGrid';
import { RaceCentre } from '@/components/race/RaceCentre';
import { SeasonStrip } from '@/components/race/SeasonStrip';
import { fetchSeasonSnapshotTyped } from '@/lib/data/f1';
import { isLiveReplayDisabled } from '@/lib/env';
import { cacheSeasonPage } from '@/lib/cache/pageCache';
import { CURRENT_SEASON, F1_SEASON_MIN } from '@/lib/f1Calendar';
import { getRacesFromCalendar } from '@/lib/f1/mrdata';
import { raceName as localRaceName } from '@/lib/i18n/format';
import { getReplayIndex } from '@/lib/replay/index';
import { getCachedReplayFrame, loadReplayPack } from '@/lib/replay/store';
import { localizedAlternates } from '@/lib/seo';

/** Upper bound for finished seasons; current-season pages are tagged below. */
export const revalidate = 2592000;
export const dynamicParams = true;

export function generateStaticParams() {
  return [];
}

const MAX_ROUNDS = 35;

interface PageProps {
  params: Promise<{ locale: string; year: string; round: string }>;
}

function parseParams(raw: { year: string; round: string }): { year: number; round: number } | null {
  const year = Number(raw.year);
  const round = Number(raw.round);
  if (!Number.isInteger(year) || year < F1_SEASON_MIN || year > CURRENT_SEASON) return null;
  if (!Number.isInteger(round) || round < 1 || round > MAX_ROUNDS) return null;
  return { year, round };
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const resolved = await params;
  const parsed = parseParams(resolved);
  const { locale } = resolved;
  const t = await getTranslations({ locale, namespace: 'ui.replay' });

  if (!parsed) {
    return { title: (await getTranslations({ locale, namespace: 'system.entityNotFound' }))('round') };
  }

  const index = await getReplayIndex(parsed.year);
  const entry = index.packs.find((p) => p.round === parsed.round);
  const label = entry ? localRaceName(entry.name, locale) : `R${String(parsed.round)}`;
  const title = t('roundPageTitle', { race: label, season: parsed.year });
  const description = t('roundPageDescription', { race: label, season: parsed.year });
  const path = `/live/${String(parsed.year)}/${String(parsed.round)}`;

  return {
    title,
    description,
    alternates: localizedAlternates(path, locale),
    openGraph: { title, description, url: path, type: 'website' },
    twitter: { card: 'summary_large_image', title, description },
  };
}

export default async function LiveRoundReplayPage({ params }: PageProps) {
  const resolved = await params;
  const { locale } = resolved;
  // Before notFound(): next year's 404 must not outlive New Year.
  await cacheSeasonPage(Number(resolved.year));
  const parsed = parseParams(resolved);
  if (!parsed) notFound();

  const { year, round } = parsed;
  const t = await getTranslations({ locale, namespace: 'ui.replay' });

  const [calendarData, index] = await Promise.all([
    fetchSeasonSnapshotTyped(year, 'calendar'),
    getReplayIndex(year),
  ]);
  const calendarRaces = getRacesFromCalendar(calendarData);
  const calendarRace = calendarRaces.find((r) => Number(r.round) === round);
  if (calendarRaces.length > 0 && !calendarRace) notFound();

  const entry = !isLiveReplayDisabled()
    ? (index.packs.find((p) => p.round === round) ?? null)
    : null;

  if (entry) {
    const pack = await loadReplayPack(entry.packId);
    if (pack) {
      const initialFrame = getCachedReplayFrame(pack, pack.manifest.startT);
      const raceLabel = localRaceName(entry.name, locale);
      return (
        <PageShell>
          <RaceCentre
            manifest={pack.manifest}
            initialFrame={initialFrame}
            seasonPacks={index.packs}
            raceLabel={raceLabel}
          />
        </PageShell>
      );
    }
  }

  // Valid calendar round whose replay pack is not yet published.
  const raceLabel = localRaceName(calendarRace?.raceName ?? `Round ${String(round)}`, locale);
  return (
    <PageShell>
      <div className="flex flex-col gap-5">
        <SeasonStrip season={year} packs={index.packs} activeRound={round} />
        <section className="rounded-2xl border border-white/[0.09] bg-surface/85 p-6 md:p-8">
          <span className="label-caps text-text-mid">
            {t('roundHeader', { season: year, round })}
          </span>
          <h1 className="headline-lg mt-2 uppercase text-text-hi">{raceLabel}</h1>
          <p className="body-md mt-2 max-w-2xl text-text-mid">{t('preparingBody')}</p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              href={`/season/${String(year)}/round/${String(round)}`}
              className="inline-flex min-h-11 items-center rounded-xl border border-white/20 bg-white/[0.1] px-4 font-mono text-xs font-bold uppercase tracking-[0.09em] text-white hover:bg-white/[0.18]"
            >
              {t('openRoundSummary')}
            </Link>
            <Link
              href="/live"
              className="inline-flex min-h-11 items-center rounded-xl border border-white/12 bg-white/[0.04] px-4 font-mono text-xs font-semibold uppercase tracking-[0.09em] text-text-hi hover:bg-white/[0.1]"
            >
              {t('openRaceCentre')}
            </Link>
          </div>
        </section>
      </div>
    </PageShell>
  );
}
