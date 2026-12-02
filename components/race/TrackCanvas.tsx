'use client';

import { useEffect, useMemo, useRef } from 'react';
import { interpolateCarsAt } from '@/lib/replay/client/interpolate';
import type { ReplayPlayer } from '@/lib/replay/client/player';
import type { RaceStore } from '@/lib/replay/client/raceStore';
import type { ReplayManifest } from '@/lib/replay/pack';
import { buildTrackLut } from '@/lib/replay/track';
import { TrackSvg } from './TrackSvg';

/**
 * 60 fps DPR-aware Canvas car overlay layered over `TrackSvg` (Faz 32 / S11.4).
 *
 * Invariants (STANDARDS P7):
 * - High-frequency car coordinates and `player.t` NEVER enter React state.
 * - Single `requestAnimationFrame` loop pauses automatically when the tab is
 *   hidden (`visibilitychange`) or the canvas leaves the viewport (`IntersectionObserver`).
 * - Under `prefers-reduced-motion: reduce`, renders at 1 Hz without interpolation.
 */

export interface TrackCanvasProps {
  manifest: ReplayManifest;
  player: ReplayPlayer;
  store: RaceStore;
  compact?: boolean;
  caption: string;
}

export function TrackCanvas({
  manifest,
  player,
  store,
  compact = false,
  caption,
}: TrackCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const lut = useMemo(() => buildTrackLut(manifest.track.points), [manifest.track.points]);
  const driverMap = useMemo(() => {
    const map = new Map<number, { code: string; colour: string }>();
    for (const d of manifest.drivers) {
      map.set(d.number, { code: d.code, colour: d.teamColour });
    }
    return map;
  }, [manifest.drivers]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId: number | null = null;
    let lastRafMs = 0;
    let lastReducedDrawMs = 0;
    let visibleInViewport = true;
    let widthCss = 0;
    let heightCss = 0;
    let dpr = 1;

    const reducedMq = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reducedMotion = reducedMq.matches;
    const onMqChange = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches;
      drawNow();
    };
    reducedMq.addEventListener('change', onMqChange);

    const resize = () => {
      const rect = container.getBoundingClientRect();
      widthCss = Math.max(1, rect.width);
      heightCss = Math.max(1, rect.height);
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(widthCss * dpr);
      canvas.height = Math.round(heightCss * dpr);
      drawNow();
    };

    const drawNow = () => {
      if (widthCss <= 1 || heightCss <= 1) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, widthCss, heightCss);

      const scale = Math.min(widthCss, heightCss) / 1000;
      const offsetX = (widthCss - 1000 * scale) / 2;
      const offsetY = (heightCss - 1000 * scale) / 2;

      const snap = store.getSnapshot();
      const leaderNum = snap.frame.rows.at(0)?.driverNumber ?? null;
      const followedNum = snap.followedDriver;

      const cars = interpolateCarsAt({
        cars: manifest.motion.cars,
        chunks: store.getMotionChunks(),
        chunkS: manifest.motion.chunkS,
        lut,
        playerT: player.t,
        speed: player.speed,
        reducedMotion,
      });

      // Draw regular cars first, then leader and followed car on top for legibility.
      const ordered = [...cars].sort((a, b) => {
        const pa = a.driverNumber === followedNum ? 2 : a.driverNumber === leaderNum ? 1 : 0;
        const pb = b.driverNumber === followedNum ? 2 : b.driverNumber === leaderNum ? 1 : 0;
        return pa - pb;
      });

      const baseRadius = compact ? 5.5 : 7;
      const fontPx = compact ? 9.5 : 10.5;
      ctx.font = `700 ${String(fontPx)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.textBaseline = 'middle';

      for (const car of ordered) {
        const meta = driverMap.get(car.driverNumber);
        const colour = meta?.colour ?? '#d4d4d8';
        const code = meta?.code ?? String(car.driverNumber);
        const cx = offsetX + car.x * scale;
        const cy = offsetY + car.y * scale;
        const isFollowed = car.driverNumber === followedNum;
        const isLeader = car.driverNumber === leaderNum;
        const radius = isFollowed ? baseRadius + 3 : isLeader ? baseRadius + 1.5 : baseRadius;

        ctx.save();
        ctx.globalAlpha = car.stale ? 0.35 : car.offLine ? 0.6 : 1;

        if (isFollowed) {
          ctx.beginPath();
          ctx.arc(cx, cy, radius + 5, 0, Math.PI * 2);
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2;
          ctx.stroke();
        } else if (isLeader) {
          ctx.beginPath();
          ctx.arc(cx, cy, radius + 3.5, 0, Math.PI * 2);
          ctx.strokeStyle = colour;
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.fillStyle = colour;
        ctx.fill();
        ctx.strokeStyle = '#0a0a0a';
        ctx.lineWidth = 1.75;
        ctx.stroke();

        // Compact mode labels top 3 + followed car to prevent visual clutter; full mode labels all.
        const showLabel =
          !compact ||
          isFollowed ||
          isLeader ||
          snap.frame.rows.slice(0, 3).some((r) => r.driverNumber === car.driverNumber);

        if (showLabel) {
          const lx = cx + radius + 5;
          const ly = cy;
          const tw = ctx.measureText(code).width;
          ctx.fillStyle = isFollowed ? 'rgba(10,10,10,0.92)' : 'rgba(10,10,10,0.72)';
          ctx.beginPath();
          ctx.roundRect(lx - 3, ly - fontPx * 0.65, tw + 6, fontPx * 1.3, 4);
          ctx.fill();
          ctx.fillStyle = isFollowed || isLeader ? '#ffffff' : '#e6e6e6';
          ctx.fillText(code, lx, ly + 0.5);
        }

        ctx.restore();
      }
    };

    const stopLoop = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      lastRafMs = 0;
    };

    const tick = (nowMs: number) => {
      rafId = null;
      if (!visibleInViewport || document.visibilityState === 'hidden') return;
      if (lastRafMs > 0) {
        const dtSec = (nowMs - lastRafMs) / 1000;
        player.step(dtSec);
      }
      lastRafMs = nowMs;

      if (!reducedMotion || nowMs - lastReducedDrawMs >= 1000) {
        drawNow();
        lastReducedDrawMs = nowMs;
      }

      if (player.playing && !player.scrubbing) {
        rafId = requestAnimationFrame(tick);
      } else {
        lastRafMs = 0;
      }
    };

    const startLoopIfNeeded = () => {
      if (rafId !== null) return;
      if (!visibleInViewport || document.visibilityState === 'hidden') return;
      if (player.playing && !player.scrubbing) {
        lastRafMs = 0;
        rafId = requestAnimationFrame(tick);
      } else {
        drawNow();
      }
    };

    const unsubUi = player.subscribeUi(() => {
      const snap = player.getUiSnapshot();
      store.syncTo(snap.bucketT, snap.speed, snap.scrubbing);
      startLoopIfNeeded();
    });
    const unsubFrame = player.subscribeFrame(() => {
      if (!player.playing || player.scrubbing) drawNow();
    });
    const unsubStore = store.subscribe(() => {
      drawNow();
    });

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') stopLoop();
      else startLoopIfNeeded();
    };
    document.addEventListener('visibilitychange', onVisibility);

    const ro = new ResizeObserver(() => {
      resize();
    });
    ro.observe(container);

    const io = new IntersectionObserver(
      (entries) => {
        visibleInViewport = entries.some((e) => e.isIntersecting);
        if (!visibleInViewport) stopLoop();
        else startLoopIfNeeded();
      },
      { threshold: 0.05 },
    );
    io.observe(container);

    // Seed initial chunks and draw opening frame immediately.
    const initial = player.getUiSnapshot();
    store.syncTo(initial.bucketT, initial.speed, false);
    resize();
    startLoopIfNeeded();

    return () => {
      stopLoop();
      unsubUi();
      unsubFrame();
      unsubStore();
      ro.disconnect();
      io.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      reducedMq.removeEventListener('change', onMqChange);
    };
  }, [compact, driverMap, lut, manifest.motion.cars, manifest.motion.chunkS, player, store]);

  return (
    <figure className="relative flex flex-col">
      <div
        ref={containerRef}
        className={`relative w-full overflow-hidden rounded-xl border border-white/[0.08] bg-bg/70 ${
          compact ? 'aspect-[16/10] max-h-64' : 'aspect-[4/3] min-h-[260px] md:min-h-[380px]'
        }`}
      >
        <TrackSvg points={manifest.track.points} sectors={manifest.track.sectors} />
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full"
        />
      </div>
      <figcaption className="sr-only">{caption}</figcaption>
    </figure>
  );
}
