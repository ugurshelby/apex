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
 * weekend session (FP1, FP2, FP3, Sprint, Qualifying, or Race).
 *
 * Layout: full-width timing tower (`col-span-12`) so all 7 timing columns
 * breathe cleanly from 1024px upward, paired with a compact horizontal context
 * strip (Pole Leader, Track Weather, Circuit Spec) without nested backdrop blur
 * or contradicting static status badges.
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

  const hasContextTiles = Boolean(poleDriver || temperatureC != null || lengthKm || corners);

  return (
    <section
      data-capture="round-live-control"
      aria-label={t('raceControl')}
      style={{ '--card-ambient': isRace ? '#ff1801' : poleColor } as CSSProperties}
      className="apex-featured-card col-span-1 md:col-span-8 lg:col-span-12 relative overflow-hidden rounded-[var(--radius-lg)] p-4 sm:p-5 md:p-6 lg:p-7"
    >
      {/* Top telemetry accent light refraction */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[2px]"
        style={{
          background:
          'linear-gradient(90deg, #ff1801 0%, color-mix(in oklab, #ff1801 55%, white) 36%, rgba(255,255,255,0.14) 70%, transparent 100%)',
        }}
      />

          <div className="relative z-10 flex flex-col gap-5">
            {/* Session Context Ribbon */}
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2">
                  <span className="apex-glass-pill inline-flex items-center gap-1.5 rounded-full border-[#ff1801]/45 px-2.5 py-1 font-mono text-[11px] font-semibold uppercase leading-none tracking-[0.11em] text-white">
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#ff1801] motion-reduce:animate-none"
                    />
                    <span>{t('raceControl')}</span>
                    <span aria-hidden="true" className="text-white/35">·</span>
                    <span className="text-[#ff5b49]">{activeSession.label}</span>
                  </span>
              </div>

            {hasContextTiles ? (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {/* Pole / Grid P1 Leader */}
                {poleDriver ? (
                  <div className="relative overflow-hidden rounded-xl border border-white/[0.1] bg-surface/85 p-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
                    <span
                      aria-hidden="true"
                      className="absolute inset-y-2.5 left-0 w-[3px] rounded-r-full"
                      style={{ backgroundColor: poleColor }}
                    />
                    <span className="block pl-2 font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-text-low">
                      {t('poleLeaderLabel')}
                    </span>
                    <div className="mt-1 flex flex-col pl-2">
                      <span
                        lang="en"
                        className="truncate font-condensed text-base font-bold uppercase leading-tight text-white"
                        style={{ fontFamily: 'var(--font-condensed)' }}
                      >
                        {poleDriver.driverName}
                      </span>
                      <span
                        className="truncate font-mono text-xs leading-tight"
                        style={{ color: readableTextColor(poleColor) }}
                      >
                        {poleDriver.constructorName}
                        {poleDriver.bestTime ? ` · ${poleDriver.bestTime}` : ''}
                      </span>
                    </div>
                  </div>
                ) : null}

              {/* Forecast Weather */}
                      {temperatureC != null ? (
                        <div className="relative overflow-hidden rounded-xl border border-white/[0.1] bg-surface/85 p-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
                          <span className="block font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-text-low">
                            {t('weatherLabel')}
                          </span>
                          <div className="mt-1 flex items-baseline gap-2 font-mono tabular-nums">
                            <span className="text-base font-bold text-white">{Math.round(temperatureC)}°C</span>
                            {weatherSummaryText ? (
                              <span className="truncate text-xs text-text-mid">{weatherSummaryText}</span>
                            ) : null}
                          </div>
                          {windKmh != null && windLabel ? (
                            <span className="mt-0.5 block font-mono text-[11px] tabular-nums text-text-low">
                              {windLabel}
                            </span>
                          ) : null}
                        </div>
                      ) : null}

                            {/* Circuit Spec */}
                            {lengthKm || corners ? (
                <div className="relative overflow-hidden rounded-xl border border-white/[0.1] bg-surface/85 p-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
                  <span className="block font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-text-low">
                    {t('circuitSpecLabel')}
                  </span>
                  <div className="mt-1.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 font-mono text-xs tabular-nums text-white">
                    {lengthKm ? (
                      <span className="whitespace-nowrap">
                        <strong className="font-bold">{lengthKm}</strong>{' '}
                        <span className="text-text-mid">km</span>
                      </span>
                    ) : null}
                    {lengthKm && corners ? (
                      <span aria-hidden="true" className="text-white/25">·</span>
                    ) : null}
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
          ) : null}
                    </div>

        {/* Full-Width Live Timing Tower / Lights Out Command Zone */}
                  <LiveRaceTracker
                    startMs={activeSession.startMs}
                    initialNowMs={initialNowMs}
                    sessionLabel={activeSession.label}
                    isRaceSession={isRace}
                    variant="full"
                  />
                </div>
              </section>
            );
}
