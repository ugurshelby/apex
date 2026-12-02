'use client';

import { useTranslations } from 'next-intl';
import type { LiveTimingResponse } from '@/app/api/live-timing/route';
import type { LiveViewState } from '@/lib/live/view';
import { RaceControlFeed } from './RaceControlFeed';
import { TrackStatusBand } from './TrackStatusBand';
import { TyreChip } from './TyreChip';

export interface LiveBoardProps {
  data: LiveTimingResponse | null;
  view: LiveViewState;
  sessionLabel?: string | null;
}

function positionTone(pos: number): string {
  if (pos === 1) return 'text-[#ff5b49]';
  if (pos === 2) return 'text-[#e6e8ec]';
  if (pos === 3) return 'text-[#e29b5e]';
  return 'text-text-hi';
}

export function LiveBoardSkeleton({ rows = 8 }: { rows?: number }) {
  const t = useTranslations('ui.home.live');
  return (
    <div
      role="status"
      aria-busy="true"
      className="flex flex-col gap-3 rounded-2xl border border-white/[0.08] bg-surface/85 p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="h-2 w-2 animate-pulse rounded-full bg-[#ff1801] motion-reduce:animate-none"
          />
          <span className="font-mono text-xs font-semibold uppercase tracking-[0.11em] text-text-mid">
            {t('connecting')}
          </span>
        </div>
        <span className="h-4 w-24 animate-pulse rounded bg-white/[0.06] motion-reduce:animate-none" />
      </div>
      <div className="flex flex-col gap-1.5">
        {Array.from({ length: rows }, (_, i) => (
          <div
            key={i}
            className="h-9 w-full animate-pulse rounded-lg border border-white/[0.05] bg-white/[0.03] motion-reduce:animate-none"
          />
        ))}
      </div>
    </div>
  );
}

export function LiveBoardStatusBanner({ view }: { view: LiveViewState }) {
  const t = useTranslations('ui.home.live');
  const issue = view.connectionIssue;

  if (issue === 'delayed') {
    return (
      <div
        role="status"
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/35 bg-amber-500/12 px-3.5 py-2 font-mono text-xs text-amber-200"
      >
        <span className="font-semibold uppercase tracking-[0.08em]">
          {t('delayedTitle')}
        </span>
        {view.lastUpdatedTime ? (
          <span className="tabular-nums text-amber-100/90">
            {t('lastUpdated', { time: view.lastUpdatedTime })}
          </span>
        ) : null}
      </div>
    );
  }

  if (issue === 'disconnected') {
    return (
      <div
        role="status"
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/25 bg-white/[0.07] px-3.5 py-2 font-mono text-xs text-text-hi"
      >
        <span className="font-semibold uppercase tracking-[0.08em]">
          {t('disconnectedTitle')}
        </span>
        {view.lastUpdatedTime ? (
          <span className="tabular-nums text-text-mid">
            {t('lastUpdated', { time: view.lastUpdatedTime })}
          </span>
        ) : null}
      </div>
    );
  }

  return null;
}

/**
 * Full-width live timing tower for the Round Page (Faz 25.4).
 *
 * Mobile (375px): POS, DRIVER (+team rail), GAP/BEST, TYRE — zero horizontal overflow.
 * Tablet/Desktop (>= 768px): adds INT, LAST LAP, STOPS.
 * Preserves WCAG AA text contrast across all states (no whole-table low-opacity dimming).
 */
export function LiveBoard({ data, view, sessionLabel }: LiveBoardProps) {
  const t = useTranslations('ui.home.live');

  if (view.phase === 'connecting') {
    return <LiveBoardSkeleton rows={10} />;
  }

  const rows = data?.rows ?? [];
  const fastestCode = data?.fastestLap?.code;
  const fastestTime = data?.fastestLap?.time;
  const isSuspended = view.phase === 'suspended';
  const isDisconnected = view.connectionIssue === 'disconnected';
  const { columns } = view;
  const localizedSession = sessionLabel ?? t(`sessionType.${view.sessionType}`);

  return (
    <div className="flex flex-col gap-3">
      {/* Header strip */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            aria-hidden="true"
            className={`h-2 w-2 rounded-full ${
              view.phase === 'live'
                ? 'animate-pulse bg-[#ff1801] shadow-[0_0_8px_rgba(255,24,1,0.8)] motion-reduce:animate-none'
                : isSuspended
                  ? 'bg-[#ff1801]'
                  : 'bg-amber-400'
            }`}
          />
          <span className="font-mono text-xs font-bold uppercase tracking-[0.11em] text-white">
            {view.phase === 'live'
              ? t('live')
              : isSuspended
                ? t('suspendedBadge')
                : view.phase === 'delayed'
                  ? t('delayedBadge')
                  : t('disconnectedBadge')}
          </span>
          <span aria-hidden="true" className="text-white/25">·</span>
          <span className="font-mono text-xs uppercase tracking-[0.08em] text-text-mid">
            {localizedSession}
            {data?.circuitShortName ? ` · ${data.circuitShortName}` : ''}
          </span>
        </div>

        {view.lastUpdatedTime ? (
          <span className="font-mono text-[11px] tabular-nums text-text-low">
            {view.lastUpdatedTime}
          </span>
        ) : null}
      </div>

      {/* Track status band (rendered only when live payload exists — never fakes green on outage) */}
      {view.trackStatus !== null ? (
        <TrackStatusBand
          status={view.trackStatus}
          sinceLap={data?.track?.sinceLap}
          lap={data?.session?.lap}
          totalLaps={data?.session?.totalLaps}
          fastestLap={data?.fastestLap}
          weather={data?.weather}
        />
      ) : null}

      {/* Delayed / Disconnected banner (shown orthogonally even during Red Flag) */}
      <LiveBoardStatusBanner view={view} />

      {/* Timing table */}
      {rows.length > 0 ? (
        <div
          className={`overflow-hidden rounded-2xl border bg-surface/95 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] ${
            isSuspended
              ? 'border-[#ff1801]/55'
              : isDisconnected
                ? 'border-white/20'
                : 'border-white/[0.09]'
          }`}
        >
          <table className="w-full table-fixed border-collapse font-mono text-xs sm:text-[13px]">
            <caption className="sr-only">
              {localizedSession}
              {data?.circuitShortName ? ` — ${data.circuitShortName}` : ''}
            </caption>
            <thead>
              <tr className="border-b border-white/[0.08] bg-white/[0.025] text-left text-[11px] font-semibold uppercase tracking-[0.09em] text-text-low">
                <th scope="col" className="w-8 py-2.5 pl-2.5 pr-1 text-right sm:w-10 sm:pl-3">
                  <abbr title={t('colPosFull')} className="no-underline">
                    {t('colPos')}
                  </abbr>
                </th>
                <th scope="col" className="py-2.5 pl-2 pr-1.5 sm:pl-2.5">
                  {t('colDriver')}
                </th>
                {columns.showGap ? (
                  <th scope="col" className="w-20 py-2.5 px-1.5 text-right sm:w-24">
                    {t('colGap')}
                  </th>
                ) : columns.showBestLap ? (
                  <th scope="col" className="w-20 py-2.5 px-1.5 text-right sm:w-24">
                    {t('colBest')}
                  </th>
                ) : null}
                {columns.showInterval ? (
                  <th scope="col" className="hidden w-20 py-2.5 px-1.5 text-right md:table-cell">
                    {t('colInterval')}
                  </th>
                ) : null}
                {columns.showLastLap ? (
                  <th scope="col" className="hidden w-24 py-2.5 px-1.5 text-right md:table-cell">
                    {t('colLastLap')}
                  </th>
                ) : null}
                {columns.showTyre ? (
                  <th scope="col" className="w-16 py-2.5 pl-1 pr-2.5 text-right sm:w-20 sm:pr-3">
                    {t('colTyre')}
                  </th>
                ) : null}
                {columns.showStops ? (
                  <th scope="col" className="hidden w-14 py-2.5 pl-1 pr-3 text-right md:table-cell">
                    {t('colStops')}
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {rows.map((row) => {
                const isBestFastest =
                  fastestCode !== undefined &&
                  fastestTime !== undefined &&
                  row.code === fastestCode &&
                  row.bestLap === fastestTime;
                const isLastFastest =
                  fastestCode !== undefined &&
                  fastestTime !== undefined &&
                  row.code === fastestCode &&
                  row.lastLap === fastestTime;

                return (
                  <tr
                    key={row.driverNumber}
                    className="transition-colors motion-reduce:transition-none hover:bg-white/[0.03]"
                  >
                    <td
                      className={`py-2 pl-2.5 pr-1 text-right font-bold tabular-nums sm:pl-3 ${
                        row.out ? 'text-text-low' : positionTone(row.position)
                      }`}
                    >
                      {row.position}
                    </td>
                    <td className="overflow-hidden py-2 pl-2 pr-1.5 sm:pl-2.5">
                      <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
                        <span
                          aria-hidden="true"
                          className="h-4 w-[3px] shrink-0 rounded-full"
                          style={{ backgroundColor: row.teamColour }}
                        />
                        <span className="shrink-0 font-bold tracking-[0.04em] text-white">
                          {row.code}
                        </span>
                        <span className="sr-only"> ({row.teamName})</span>
                        <span className="hidden min-w-0 truncate font-sans text-xs text-text-mid sm:inline">
                          {row.fullName}
                        </span>
                        {row.inPit ? (
                          <span className="shrink-0 rounded border border-amber-400/45 bg-amber-500/15 px-1 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] text-amber-200">
                            {t('pitBadge')}
                          </span>
                        ) : null}
                        {row.out ? (
                          <span className="shrink-0 rounded border border-white/20 bg-white/[0.06] px-1 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] text-text-mid">
                            {t('outBadge')}
                          </span>
                        ) : null}
                      </div>
                    </td>
                    {columns.showGap ? (
                      <td className="py-2 px-1.5 text-right tabular-nums text-text-hi">
                        {row.position === 1 ? (
                          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-text-mid">
                            {t('leader')}
                          </span>
                        ) : row.gapToLeader ? (
                          row.gapToLeader
                        ) : (
                          <>
                            <span aria-hidden="true" className="text-text-low">—</span>
                            <span className="sr-only">{t('noData')}</span>
                          </>
                        )}
                      </td>
                    ) : columns.showBestLap ? (
                      <td
                        className={`py-2 px-1.5 text-right tabular-nums ${
                          isBestFastest ? 'font-semibold text-[#d19bff]' : 'text-text-hi'
                        }`}
                      >
                        {row.bestLap ? (
                          <>
                            {row.bestLap}
                            {isBestFastest ? (
                              <span className="sr-only"> ({t('fastestLapSr')})</span>
                            ) : null}
                          </>
                        ) : (
                          <>
                            <span aria-hidden="true" className="text-text-low">—</span>
                            <span className="sr-only">{t('noData')}</span>
                          </>
                        )}
                      </td>
                    ) : null}
                    {columns.showInterval ? (
                      <td className="hidden py-2 px-1.5 text-right tabular-nums text-text-mid md:table-cell">
                        {row.position === 1 || !row.interval ? (
                          <>
                            <span aria-hidden="true" className="text-text-low">—</span>
                            <span className="sr-only">{t('noData')}</span>
                          </>
                        ) : (
                          row.interval
                        )}
                      </td>
                    ) : null}
                    {columns.showLastLap ? (
                      <td
                        className={`hidden py-2 px-1.5 text-right tabular-nums md:table-cell ${
                          isLastFastest ? 'font-semibold text-[#d19bff]' : 'text-text-mid'
                        }`}
                      >
                        {row.lastLap ? (
                          <>
                            {row.lastLap}
                            {isLastFastest ? (
                              <span className="sr-only"> ({t('fastestLapSr')})</span>
                            ) : null}
                          </>
                        ) : (
                          <>
                            <span aria-hidden="true" className="text-text-low">—</span>
                            <span className="sr-only">{t('noData')}</span>
                          </>
                        )}
                      </td>
                    ) : null}
                    {columns.showTyre ? (
                      <td className="py-2 pl-1 pr-2.5 text-right sm:pr-3">
                        {row.tyre ? (
                          <div className="flex justify-end">
                            <TyreChip tyre={row.tyre} compact />
                          </div>
                        ) : (
                          <>
                            <span aria-hidden="true" className="text-text-low">—</span>
                            <span className="sr-only">{t('noData')}</span>
                          </>
                        )}
                      </td>
                    ) : null}
                    {columns.showStops ? (
                      <td className="hidden py-2 pl-1 pr-3 text-right tabular-nums text-text-mid md:table-cell">
                        {row.tyre ? (
                          row.tyre.stops
                        ) : (
                          <>
                            <span aria-hidden="true" className="text-text-low">—</span>
                            <span className="sr-only">{t('noData')}</span>
                          </>
                        )}
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] px-4 py-5 text-center font-mono text-xs text-text-mid">
          {t('noRowsYet')}
        </div>
      )}

      {/* Race Control Feed */}
      {data?.messages && data.messages.length > 0 ? (
        <RaceControlFeed messages={data.messages} />
      ) : null}
    </div>
  );
}
