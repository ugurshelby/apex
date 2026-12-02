'use client';

import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/routing';
import { ReplayPlayer } from '@/lib/replay/client/player';
import { RaceStore } from '@/lib/replay/client/raceStore';
import type { ReplayManifest } from '@/lib/replay/pack';
import type { LiveStateV3 } from '@/lib/replay/stateAt';
import { ModeLabel } from './ModeLabel';
import { ReplayTimingTower } from './ReplayTimingTower';
import { TrackCanvas } from './TrackCanvas';

/**
 * Compact Home Race Replay Module (Faz 32 / §8.2 & WCAG 2.2.2).
 *
 * - Runs silently in a 4× loop on the Home page when no live session is active.
 * - Starts PAUSED at `startT` when `prefers-reduced-motion: reduce` is enabled.
 * - Always exposes an explicit Pause/Play button (WCAG 2.2.2 Pause, Stop, Hide).
 * - Always displays the honest `"REPLAY · <Race> <Year>"` badge + OpenF1 credit
 *   and a direct link to the full Race Centre (`/live`).
 */

export interface CompactRaceModuleProps {
  manifest: ReplayManifest;
  initialFrame: LiveStateV3;
  raceLabel: string;
}

export function CompactRaceModule({
  manifest,
  initialFrame,
  raceLabel,
}: CompactRaceModuleProps) {
  const t = useTranslations('ui.replay');

  const player = useMemo(
    () =>
      new ReplayPlayer({
        durationS: manifest.durationS,
        tickS: manifest.tickS,
        startT: manifest.startT,
        chapters: manifest.chapters,
        initialSpeed: 4,
        autoPlay: false,
        loop: true,
      }),
    [manifest.chapters, manifest.durationS, manifest.startT, manifest.tickS],
  );

  const store = useMemo(() => new RaceStore(manifest, initialFrame), [manifest, initialFrame]);

  // Start silent 4x loop automatically ONLY when the user has not requested reduced motion.
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!mq.matches) {
      player.play();
    }
    return () => {
      player.pause();
      store.dispose();
    };
  }, [player, store]);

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
  const leaderColor = frame.rows.at(0)?.teamColour ?? '#ff1801';

  return (
    <section
      data-capture="compact-race-module"
      aria-label={t('compactModuleTitle', { race: raceLabel, season: manifest.race.season })}
      style={{ '--card-ambient': leaderColor } as React.CSSProperties}
      className="apex-featured-card relative overflow-hidden rounded-[var(--radius-lg)] p-4 sm:p-5"
    >
      <div className="relative z-10 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <ModeLabel mode="replay" raceName={raceLabel} season={manifest.race.season} />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                player.toggle();
              }}
              aria-pressed={!playerSnap.playing}
              aria-label={playerSnap.playing ? t('pause') : t('play')}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-white/20 bg-white/[0.08] px-3 font-mono text-xs font-bold uppercase tracking-[0.08em] text-white transition-colors hover:bg-white/[0.15] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <span aria-hidden="true">{playerSnap.playing ? '❚❚' : '▶'}</span>
              <span>{playerSnap.playing ? t('pause') : t('play')}</span>
            </button>

            <Link
              href="/live"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-white/20 bg-white/[0.12] px-3.5 font-mono text-xs font-bold uppercase tracking-[0.08em] text-white transition-colors hover:bg-white/[0.2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <span>{t('openRaceCentre')}</span>
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-6">
            <TrackCanvas
              manifest={manifest}
              player={player}
              store={store}
              compact
              caption={t('trackMapCaption', { race: raceLabel, season: manifest.race.season })}
            />
            <div className="mt-2 flex items-center justify-between font-mono text-[11px] tabular-nums text-text-low">
              <span>
                {t('lapProgress', {
                  lap: frame.session.lap ?? 1,
                  total: frame.session.totalLaps ?? manifest.race.totalLaps,
                })}{' '}
                · 4×
              </span>
              <span>{t('dataAttribution')}</span>
            </div>
          </div>

          <div className="lg:col-span-6">
            <ReplayTimingTower
              rows={frame.rows}
              fastestTime={frame.fastestLap?.time}
              followedDriver={null}
              maxRows={10}
              compact
              caption={t('timingTowerCaption', { race: raceLabel, season: manifest.race.season })}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
