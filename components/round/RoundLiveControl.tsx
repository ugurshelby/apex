'use client';

import type { CSSProperties } from 'react';
import { useTranslations } from 'next-intl';
import { LiveRaceTracker } from '@/components/home/LiveRaceTracker';
import { resolveTeamUiColor } from '@/config/team-colors';
import type { WeekendSessionStatus } from '@/lib/f1Calendar';
import { readableTextColor } from '@/lib/theme';

export interface RoundLiveControlProps {
  activeSession: WeekendSessionStatus;
  initialNowMs: number;
  season: number;
  poleDriver?: {
    driverName: string;
    constructorName: string;
    constructorId?: string;
    bestTime?: string | null;
  } | null;
  weatherSummaryText?: string | null;
  temperatureC?: number | null;
  windKmh?: number | null;
  lengthKm?: number | null;
  corners?: number | null;
  cornersShortLabel: string;
  windLabel?: string | null;
}

/**
 * Live Race Control & Pit Wall Command Deck — active during ANY Grand Prix
 * weekend session (FP1, FP2, FP3, Sprint, Qualifying, or Race). Combines the
 * real ticking live clock / Lights Out panel with Level-2 glass telemetry tiles.
 */
export function RoundLiveControl({
  activeSession,
  initialNowMs,
  season,
  poleDriver,
  weatherSummaryText,
  temperatureC,
  windKmh,
  lengthKm,
  corners,
  cornersShortLabel,
  windLabel,
}: RoundLiveControlProps) {
  const t = useTranslations('ui.pages.round.hub');
  const isRace = activeSession.id === 'race';
  const poleColor = poleDriver
    ? resolveTeamUiColor(poleDriver.constructorId, poleDriver.constructorName, season)
    : '#ff1801';

  return (
    <section
      data-capture="round-live-control"
      aria-label={t('raceControl')}
      style={{ '--card-ambient': isRace ? '#ff1801' : poleColor } as CSSProperties}
      className="apex-featured-card col-span-1 md:col-span-8 lg:col-span-12 relative overflow-hidden rounded-[var(--radius-lg)] p-5 md:p-6 lg:p-7"
    >
      {/* Top telemetry accent light refraction */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[2px]"
        style={{
          background:
            'linear-gradient(90deg, var(--accent) 0%, color-mix(in oklab, var(--accent) 55%, white) 36%, rgba(255,255,255,0.14) 70%, transparent 100%)',
        }}
      />

      <div className="relative z-10 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
        {/* Primary Live Telemetry / Lights Out Command Zone */}
        <div className="flex flex-col gap-3 lg:col-span-7">
          <div className="flex flex-wrap items-center gap-2">
            <span className="apex-glass-pill inline-flex items-center gap-1.5 rounded-full border-accent/45 px-2.5 py-1 font-mono text-[10.5px] font-semibold uppercase leading-none tracking-[0.11em] text-white">
              <span aria-hidden className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent motion-reduce:animate-none" />
              <span>{t('raceControl')}</span>
              <span aria-hidden className="text-white/35">·</span>
              <span className="text-accent-text">{activeSession.label}</span>
            </span>
          </div>

          <LiveRaceTracker
            startMs={activeSession.startMs}
            initialNowMs={initialNowMs}
            sessionLabel={activeSession.label}
            isRaceSession={isRace}
            variant="full"
          />
        </div>

        {/* Right Context Telemetry Grid (Level-2 Dark Glass Tiles) */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:col-span-5">
          {/* Tile 1: Track Active Status */}
          <div className="relative overflow-hidden rounded-xl border border-white/[0.11] bg-[#0b0d12]/65 p-3.5 backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]">
            <span className="block font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-text-low">
              {t('trackStatusLabel')}
            </span>
            <div className="mt-1.5 flex items-center gap-2">
              <span aria-hidden className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)] motion-reduce:animate-none" />
              <span className="font-mono text-xs font-semibold leading-snug text-white">
                {t('trackActive')}
              </span>
            </div>
            <span className="mt-0.5 block font-mono text-[10.5px] text-text-mid">
              {activeSession.label}
            </span>
          </div>

          {/* Tile 2: Pole / Grid P1 Leader (when Qualifying/Grid exists) */}
          {poleDriver ? (
            <div className="relative overflow-hidden rounded-xl border border-white/[0.11] bg-[#0b0d12]/65 p-3.5 backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]">
              <span
                aria-hidden
                className="absolute inset-y-2.5 left-0 w-[3px] rounded-r-full"
                style={{ backgroundColor: poleColor }}
              />
              <span className="block pl-2 font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-text-low">
                {t('poleLeaderLabel')}
              </span>
              <div className="mt-1 pl-2 flex flex-col">
                <span
                  lang="en"
                  className="truncate font-condensed text-base font-700 uppercase leading-tight text-white"
                  style={{ fontFamily: 'var(--font-condensed)' }}
                >
                  {poleDriver.driverName}
                </span>
                <span
                  className="truncate font-mono text-[11px] leading-tight"
                  style={{ color: readableTextColor(poleColor) }}
                >
                  {poleDriver.constructorName}
                  {poleDriver.bestTime ? ` · ${poleDriver.bestTime}` : ''}
                </span>
              </div>
            </div>
          ) : null}

          {/* Tile 3: Track Weather */}
          {temperatureC != null ? (
            <div className="relative overflow-hidden rounded-xl border border-white/[0.11] bg-[#0b0d12]/65 p-3.5 backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]">
              <span className="block font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-text-low">
                {t('weatherLabel')}
              </span>
              <div className="mt-1 flex items-baseline gap-2 font-mono tabular-nums">
                <span className="text-base font-bold text-white">{temperatureC}°C</span>
                {weatherSummaryText ? (
                  <span className="truncate text-[11px] text-text-mid">{weatherSummaryText}</span>
                ) : null}
              </div>
              {windKmh != null && windLabel ? (
                <span className="mt-0.5 block font-mono text-[10.5px] tabular-nums text-text-low">
                  {windLabel}
                </span>
              ) : null}
            </div>
          ) : null}

          {/* Tile 4: Circuit Spec */}
          {lengthKm || corners ? (
            <div className="relative overflow-hidden rounded-xl border border-white/[0.11] bg-[#0b0d12]/65 p-3.5 backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]">
              <span className="block font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-text-low">
                {t('circuitSpecLabel')}
              </span>
              <div className="mt-1.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 font-mono text-xs tabular-nums text-white">
                {lengthKm ? (
                  <span className="whitespace-nowrap">
                    <strong className="font-bold">{lengthKm}</strong>{' '}
                    <span className="text-text-mid">km</span>
                  </span>
                ) : null}
                {lengthKm && corners ? <span aria-hidden className="text-white/25">·</span> : null}
                {corners ? (
                  <span className="whitespace-nowrap">
                    <strong className="font-bold">{corners}</strong>{' '}
                    <span className="text-text-mid">{cornersShortLabel}</span>
                  </span>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
