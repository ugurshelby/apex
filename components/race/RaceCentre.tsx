'use client';

import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/routing';
import { RaceControlFeed } from '@/components/live/RaceControlFeed';
import { TrackStatusBand } from '@/components/live/TrackStatusBand';
import { ReplayPlayer } from '@/lib/replay/client/player';
import { RaceStore } from '@/lib/replay/client/raceStore';
import type { ReplayIndexEntry, ReplayManifest } from '@/lib/replay/pack';
import type { LiveStateV3 } from '@/lib/replay/stateAt';
import { FollowPanel } from './FollowPanel';
import { ModeLabel } from './ModeLabel';
import { RacePlayer } from './RacePlayer';
import { ReplayTimingTower } from './ReplayTimingTower';
import { SeasonStrip } from './SeasonStrip';
import { StrategyStrip } from './StrategyStrip';
import { TrackCanvas } from './TrackCanvas';

/**
 * Full Race Centre client shell (Faz 32 / §8.1).
 *
 * State architecture (Contract S11.4, STANDARDS P7):
 * - High-frequency playback clock and interpolated car coordinates stay in
 *   `ReplayPlayer` + `TrackCanvas` rAF loop — zero React state updates per frame.
 * - Discrete UI snapshots (4s timing frame, followed driver, scrubber second)
 *   bind via `useSyncExternalStore`.
 */

export interface RaceCentreProps {
  manifest: ReplayManifest;
  initialFrame: LiveStateV3;
  seasonPacks: readonly ReplayIndexEntry[];
  raceLabel: string;
  liveBannerAvailable?: boolean;
}

export function RaceCentre({
  manifest,
  initialFrame,
  seasonPacks,
  raceLabel,
  liveBannerAvailable = false,
}: RaceCentreProps) {
  const t = useTranslations('ui.replay');

  const player = useMemo(
    () =>
      new ReplayPlayer({
        durationS: manifest.durationS,
        tickS: manifest.tickS,
        startT: manifest.startT,
        chapters: manifest.chapters,
        initialSpeed: 1,
        autoPlay: false,
      }),
    [manifest.chapters, manifest.durationS, manifest.startT, manifest.tickS],
  );

  const store = useMemo(() => new RaceStore(manifest, initialFrame), [manifest, initialFrame]);

  useEffect(() => {
    return () => {
      store.dispose();
    };
  }, [store]);

  const playerSnap = useSyncExternalStore(
    player.subscribeUi,
    player.getUiSnapshot,
    player.getUiSnapshot,
  );
  const storeSnap = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getSnapshot,
  );

  const frame = storeSnap.frame;
  const followedIndex =
    storeSnap.followedDriver !== null
      ? frame.rows.findIndex((r) => r.driverNumber === storeSnap.followedDriver)
      : -1;
  const followedRow = followedIndex >= 0 ? (frame.rows.at(followedIndex) ?? null) : null;
  const carAhead = followedIndex > 0 ? (frame.rows.at(followedIndex - 1) ?? null) : null;
  const carBehind =
    followedIndex >= 0 && followedIndex + 1 < frame.rows.length
      ? (frame.rows.at(followedIndex + 1) ?? null)
      : null;

  const leaderColor = frame.rows.at(0)?.teamColour ?? '#ff1801';

  return (
    <div
      style={{ '--card-ambient': leaderColor } as React.CSSProperties}
      className="flex flex-col gap-5"
    >
      {/* Season strip: quick jump across available 2026 replay packs */}
      <SeasonStrip
        season={manifest.race.season}
        packs={seasonPacks}
        activeRound={manifest.race.round}
      />

      {/* Optional banner when user views an archive replay while a live session is running */}
      {liveBannerAvailable ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#ff1801]/45 bg-[#ff1801]/14 px-4 py-2.5 font-mono text-xs text-white"
        >
          <span className="inline-flex items-center gap-2 font-semibold uppercase tracking-[0.08em]">
            <span aria-hidden="true" className="h-2 w-2 animate-pulse rounded-full bg-[#ff1801] motion-reduce:animate-none" />
            {t('liveNowBanner')}
          </span>
          <Link
            href="/live"
            className="inline-flex min-h-9 items-center rounded-lg border border-white/25 bg-white/10 px-3 font-bold uppercase tracking-[0.08em] text-white hover:bg-white/20"
          >
            {t('switchToLive')}
          </Link>
        </div>
      ) : null}

      {/* Header + Honest ModeLabel (Contract S11.1) */}
      <header className="flex flex-col gap-3 rounded-2xl border border-white/[0.09] bg-surface/80 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] md:p-5">
        <ModeLabel mode="replay" raceName={raceLabel} season={manifest.race.season} />
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h1 className="headline-lg uppercase text-text-hi">{raceLabel}</h1>
            <p className="mt-1 font-mono text-xs text-text-mid">
              {t('roundMeta', {
                season: manifest.race.season,
                round: manifest.race.round,
                laps: manifest.race.totalLaps,
              })}
            </p>
          </div>
          {manifest.cuts.length > 0 ? (
            <span className="rounded-lg border border-white/10 bg-bg/60 px-2.5 py-1 font-mono text-[11px] text-text-mid">
              {t('redFlagCompressed', { count: manifest.cuts.length })}
            </span>
          ) : null}
        </div>
      </header>

      {/* Error recovery banner (falls back cleanly without crashing the page) */}
      {storeSnap.failed ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/40 bg-amber-500/12 px-4 py-3 font-mono text-xs text-amber-100"
        >
          <span>{t('streamError')}</span>
          <Link
            href={`/season/${String(manifest.race.season)}/round/${String(manifest.race.round)}`}
            className="inline-flex min-h-9 items-center rounded-lg border border-amber-300/40 bg-amber-400/15 px-3 font-bold uppercase tracking-[0.08em] text-white hover:bg-amber-400/25"
          >
            {t('openRoundSummary')}
          </Link>
        </div>
      ) : null}

      {/* Track status band (flag, lap/total, fastest lap, weather) */}
      <TrackStatusBand
        status={frame.track.status}
        sinceLap={frame.track.sinceLap}
        lap={frame.session.lap ?? 1}
        totalLaps={frame.session.totalLaps ?? manifest.race.totalLaps}
        fastestLap={frame.fastestLap}
        weather={frame.weather}
      />

      {/* Main split: Mobile = Map -> Player -> Tower; Desktop = Tower left (5) + Map & Player right (7) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        <div className="order-1 flex flex-col gap-4 lg:order-2 lg:col-span-7">
          <TrackCanvas
            manifest={manifest}
            player={player}
            store={store}
            caption={t('trackMapCaption', { race: raceLabel, season: manifest.race.season })}
          />
          <RacePlayer
            player={player}
            snap={playerSnap}
            chapters={manifest.chapters}
            durationS={manifest.durationS}
          />
          {followedRow ? (
            <FollowPanel
              driver={followedRow}
              carAhead={carAhead}
              carBehind={carBehind}
              onClose={() => {
                store.setFollowedDriver(null);
              }}
            />
          ) : (
            <p className="font-mono text-[11px] text-text-low">{t('followHint')}</p>
          )}
        </div>

        <div className="order-2 lg:order-1 lg:col-span-5">
          <ReplayTimingTower
            rows={frame.rows}
            fastestTime={frame.fastestLap?.time}
            followedDriver={storeSnap.followedDriver}
            onSelectDriver={(num) => {
              store.setFollowedDriver(num);
            }}
            caption={t('timingTowerCaption', { race: raceLabel, season: manifest.race.season })}
          />
        </div>
      </div>

      {/* Lower strip: Tyre strategy + FIA Race Control feed */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <StrategyStrip
            rows={frame.rows}
            totalLaps={manifest.race.totalLaps}
            followedDriver={storeSnap.followedDriver}
            onSelectDriver={(num) => {
              store.setFollowedDriver(num);
            }}
          />
        </div>
        <div className="lg:col-span-5">
          <RaceControlFeed messages={frame.messages} />
        </div>
      </div>
    </div>
  );
}
