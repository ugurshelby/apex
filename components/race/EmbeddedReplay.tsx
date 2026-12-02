'use client';

import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/routing';
import type { ReplayManifest } from '@/lib/replay/pack';
import type { LiveStateV3 } from '@/lib/replay/stateAt';
import { ModeLabel } from './ModeLabel';
import { TrackSvg } from './TrackSvg';

/**
 * Viewport-deferred embedded race replay for `/circuits/[id]` and
 * `/season/[year]/round/[n]` (Faz 32 / §8.2 & §8.4).
 *
 * Mounts its interactive player via `next/dynamic` (`ssr: false`) ONLY after
 * intersecting the viewport (or manual activation), preserving first-load JS
 * budgets on circuit and round pages.
 */

const LazyEmbeddedReplayPlayer = dynamic(
  () => import('./EmbeddedReplayPlayer').then((m) => m.EmbeddedReplayPlayer),
  { ssr: false },
);

export interface EmbeddedReplayProps {
  manifest: ReplayManifest;
  initialFrame: LiveStateV3;
  raceLabel: string;
}

export function EmbeddedReplay({ manifest, initialFrame, raceLabel }: EmbeddedReplayProps) {
  const t = useTranslations('ui.replay');
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [activated, setActivated] = useState(false);

  useEffect(() => {
    if (activated) return;
    const node = hostRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setActivated(true);
          io.disconnect();
        }
      },
      { rootMargin: '160px 0px' },
    );
    io.observe(node);
    return () => {
      io.disconnect();
    };
  }, [activated]);

  return (
    <section
      ref={hostRef}
      aria-label={t('embeddedSectionTitle', { race: raceLabel, season: manifest.race.season })}
      className="rounded-2xl border border-white/[0.09] bg-surface/85 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] md:p-5"
    >
      {activated ? (
        <LazyEmbeddedReplayPlayer
          manifest={manifest}
          initialFrame={initialFrame}
          raceLabel={raceLabel}
        />
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <ModeLabel mode="replay" raceName={raceLabel} season={manifest.race.season} />
            <Link
              href={`/live/${String(manifest.race.season)}/${String(manifest.race.round)}`}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.06] px-3 font-mono text-xs font-semibold text-text-hi"
            >
              <span>{t('openInRaceCentre')}</span>
              <span aria-hidden="true">→</span>
            </Link>
          </div>
          <div className="relative aspect-[16/10] max-h-64 w-full overflow-hidden rounded-xl border border-white/[0.08] bg-bg/70">
            <TrackSvg points={manifest.track.points} sectors={manifest.track.sectors} />
            <div className="absolute inset-0 flex items-center justify-center bg-bg/35">
              <button
                type="button"
                onClick={() => {
                  setActivated(true);
                }}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/25 bg-surface/90 px-4 font-mono text-xs font-bold uppercase tracking-[0.1em] text-white"
              >
                <span aria-hidden="true">▶</span>
                <span>{t('loadReplay')}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
