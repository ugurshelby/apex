'use client';

import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/routing';
import { TrackStatusBand } from '@/components/live/TrackStatusBand';
import { ReplayPlayer } from '@/lib/replay/client/player';
import { RaceStore } from '@/lib/replay/client/raceStore';
import type { ReplayManifest } from '@/lib/replay/pack';
import type { LiveStateV3 } from '@/lib/replay/stateAt';
import { ModeLabel } from './ModeLabel';
import { RacePlayer } from './RacePlayer';
import { ReplayTimingTower } from './ReplayTimingTower';
import { TrackCanvas } from './TrackCanvas';

/**
 * Interactive body of `EmbeddedReplay` — dynamically imported (`ssr: false`)
 * only after the host container enters the viewport so circuit & round pages
 * pay zero upfront JS bundle cost.
 */

export interface EmbeddedReplayPlayerProps {
  manifest: ReplayManifest;
  initialFrame: LiveStateV3;
  raceLabel: string;
}

export function EmbeddedReplayPlayer({
  manifest,
  initialFrame,
  raceLabel,
}: EmbeddedReplayPlayerProps) {
  const t = useTranslations('ui.replay');

  const player = useMemo(
    () =>
      new ReplayPlayer({
        durationS: manifest.durationS,
        tickS: manifest.tickS,
        startT: manifest.startT,
        chapters: manifest.chapters,
        initialSpeed: 2,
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

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ModeLabel mode="replay" raceName={raceLabel} season={manifest.race.season} />
        <Link
          href={`/live/${String(manifest.race.season)}/${String(manifest.race.round)}`}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.06] px-3 font-mono text-xs font-semibold text-text-hi transition-colors hover:border-white/30 hover:text-white"
        >
          <span>{t('openInRaceCentre')}</span>
          <span aria-hidden="true">→</span>
        </Link>
      </div>

      <TrackStatusBand
        status={frame.track.status}
        sinceLap={frame.track.sinceLap}
        lap={frame.session.lap ?? 1}
        totalLaps={frame.session.totalLaps ?? manifest.race.totalLaps}
        fastestLap={frame.fastestLap}
        compact
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
        <div className="flex flex-col gap-3 lg:col-span-7">
          <TrackCanvas
            manifest={manifest}
            player={player}
            store={store}
            compact
            caption={t('trackMapCaption', { race: raceLabel, season: manifest.race.season })}
          />
          <RacePlayer
            player={player}
            snap={playerSnap}
            chapters={manifest.chapters}
            durationS={manifest.durationS}
            compact
          />
        </div>
        <div className="lg:col-span-5">
          <ReplayTimingTower
            rows={frame.rows}
            fastestTime={frame.fastestLap?.time}
            followedDriver={storeSnap.followedDriver}
            onSelectDriver={(num) => {
              store.setFollowedDriver(num);
            }}
            maxRows={10}
            compact
            caption={t('timingTowerCaption', { race: raceLabel, season: manifest.race.season })}
          />
        </div>
      </div>
    </div>
  );
}
