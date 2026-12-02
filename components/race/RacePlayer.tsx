'use client';

import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import {
  REPLAY_SPEEDS,
  type PlayerSnapshot,
  type ReplayPlayer,
  type ReplaySpeed,
} from '@/lib/replay/client/player';
import type { ReplayChapter, ReplayChapterKind } from '@/lib/replay/pack';

/**
 * Tactile replay transport bar with accessible scrubber, chapter ticks,
 * 1x/2x/4x/8x speed selector, and keyboard shortcuts (Space, Left/Right, , / .).
 */

export interface RacePlayerProps {
  player: ReplayPlayer;
  snap: PlayerSnapshot;
  chapters: readonly ReplayChapter[];
  durationS: number;
  compact?: boolean;
}

function formatClock(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return hrs > 0 ? `${String(hrs)}:${mm}:${ss}` : `${mm}:${ss}`;
}

function chapterDotColor(kind: ReplayChapterKind): string {
  switch (kind) {
    case 'red':
      return 'bg-[#ff1801]';
    case 'sc':
    case 'vsc':
      return 'bg-amber-400';
    case 'restart':
      return 'bg-emerald-400';
    case 'finish':
      return 'bg-white';
    case 'start':
    case 'final_laps':
      return 'bg-white/60';
  }
}

export function RacePlayer({
  player,
  snap,
  chapters,
  durationS,
  compact = false,
}: RacePlayerProps) {
  const t = useTranslations('ui.replay');

  // Keyboard shortcuts (Space: play/pause, Left/Right: +-10s, ,/.: prev/next chapter).
  useEffect(() => {
    if (compact) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.code === 'Space') {
        e.preventDefault();
        player.toggle();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        player.seekRelative(-10);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        player.seekRelative(10);
      } else if (e.key === ',') {
        e.preventDefault();
        player.jumpChapter('prev');
      } else if (e.key === '.') {
        e.preventDefault();
        player.jumpChapter('next');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [compact, player]);

  const progressPct = durationS > 0 ? Math.min(100, Math.max(0, (snap.displayT / durationS) * 100)) : 0;

  return (
    <section
      aria-label={t('playerControls')}
      className="flex flex-col gap-3 rounded-xl border border-white/[0.09] bg-surface/90 p-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
    >
      {/* Top row: Play/Pause + Scrubber + Time */}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => {
            if (snap.finished) player.restart();
            else player.toggle();
          }}
          aria-label={
            snap.finished ? t('watchAgain') : snap.playing ? t('pause') : t('play')
          }
          className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/[0.1] px-3.5 font-mono text-xs font-bold uppercase tracking-[0.1em] text-white transition-transform duration-150 hover:bg-white/[0.16] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <span aria-hidden="true">{snap.finished ? '↺' : snap.playing ? '❚❚' : '▶'}</span>
          <span>
            {snap.finished ? t('watchAgain') : snap.playing ? t('pause') : t('play')}
          </span>
        </button>

        {/* Accessible range scrubber with chapter tick overlay */}
        <div className="relative flex min-w-[160px] flex-1 flex-col justify-center">
          <div className="relative flex h-6 items-center">
            <div className="pointer-events-none h-1.5 w-full overflow-hidden rounded-full bg-white/[0.1]">
              <div
                className="h-full rounded-full bg-[#ff1801]"
                style={{ width: `${String(progressPct)}%` }}
              />
            </div>

            {/* Chapter marks */}
            {chapters.map((ch) => {
              const leftPct = durationS > 0 ? Math.min(100, Math.max(0, (ch.t / durationS) * 100)) : 0;
              return (
                <span
                  key={ch.id}
                  aria-hidden="true"
                  className={`pointer-events-none absolute top-1/2 h-2.5 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full ${chapterDotColor(ch.kind)}`}
                  style={{ left: `${String(leftPct)}%` }}
                />
              );
            })}

            <input
              type="range"
              min={0}
              max={durationS}
              step={1}
              value={snap.displayT}
              aria-label={t('scrubberLabel')}
              aria-valuetext={`${formatClock(snap.displayT)} / ${formatClock(durationS)}`}
              onPointerDown={() => {
                player.setScrubbing(true);
              }}
              onPointerUp={() => {
                player.setScrubbing(false);
              }}
              onPointerCancel={() => {
                player.setScrubbing(false);
              }}
              onChange={(e) => {
                player.seek(Number(e.target.value));
              }}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            />
          </div>
        </div>

        <span className="shrink-0 font-mono text-xs tabular-nums text-text-mid">
          <span className="font-semibold text-white">{formatClock(snap.displayT)}</span>
          <span className="mx-1 text-text-low">/</span>
          <span>{formatClock(durationS)}</span>
        </span>
      </div>

      {/* Bottom row: Speed selector + Chapter pills */}
      {!compact ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5">
          {/* Speed segmented control */}
          <div role="group" aria-label={t('speedLabel')} className="inline-flex items-center gap-1 rounded-lg border border-white/[0.08] bg-bg/70 p-0.5">
            {REPLAY_SPEEDS.map((spd: ReplaySpeed) => {
              const active = snap.speed === spd;
              return (
                <button
                  key={spd}
                  type="button"
                  onClick={() => {
                    player.setSpeed(spd);
                  }}
                  aria-pressed={active}
                  className={[
                    'min-h-9 min-w-10 rounded-md px-2.5 font-mono text-xs font-bold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white',
                    active ? 'bg-white/[0.16] text-white' : 'text-text-mid hover:text-white',
                  ].join(' ')}
                >
                  {spd}×
                </button>
              );
            })}
          </div>

          {/* Chapter jump chips */}
          {chapters.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {chapters.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => {
                    player.seek(ch.t);
                  }}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 font-mono text-[11px] font-semibold text-text-mid transition-colors hover:border-white/20 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                  <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${chapterDotColor(ch.kind)}`} />
                  <span>{t(`chapter.${ch.kind}`)}</span>
                  {ch.lap ? <span className="text-text-low">L{ch.lap}</span> : null}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
