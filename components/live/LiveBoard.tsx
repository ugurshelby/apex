'use client';

import { useLocale, useTranslations } from 'next-intl';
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
  if (pos === 1) return 'text-[#ff1801]';
  if (pos === 2) return 'text-[#e6e8ec]';
  if (pos === 3) return 'text-[#d98a4a]';
  return 'text-text-hi';
}

export function LiveBoardSkeleton({ rows = 8 }: { rows?: number }) {
  const t = useTranslations('ui.home.live');
  return (
    <div
      className="flex flex-col gap-3 rounded-2xl border border-white/[0.08] bg-[#0e1015]/80 p-4"
      aria-busy="true"
      aria-label={t('connecting')}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            aria-hidden
            className="h-2 w-2 animate-pulse rounded-full bg-accent motion-reduce:animate-none"
          />
          <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-text-mid">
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

export function LiveBoardStatusBanner({
  view,
}: {
  view: LiveViewState;
}) {
  const t = useTranslations('ui.home.live');

  if (view.phase === 'delayed') {
    return (
      <div
        role="status"
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/35 bg-amber-500/12 px-3.5 py-2 font-mono text-[11px] text-amber-200"
      >
        <span className="font-semibold uppercase tracking-[0.08em]">
          {t('delayedTitle')}
        </span>
        {view.lastUpdatedTime ? (
          <span className="tabular-nums text-amber-100/85">
            {t('lastUpdated', { time: view.lastUpdatedTime })}
          </span>
        ) : null}
      </div>
    );
  }

  if (view.phase === 'disconnected') {
    return (
      <div
        role="status"
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/20 bg-white/[0.06] px-3.5 py-2 font-mono text-[11px] text-text-hi"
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
 */
export function LiveBoard({ data, view, sessionLabel }: LiveBoardProps) {
  const locale = useLocale();
  const t = useTranslations('ui.home.live');

  if (view.phase === 'connecting') {
    return <LiveBoardSkeleton rows={10} />;
  }

  const rows = data?.rows ?? [];
  const fastestCode = data?.fastestLap?.code;
  const isDimmed = view.phase === 'disconnected';
  const isSuspended = view.phase === 'suspended';
  const { columns } = view;

  return (
    <div className="flex flex-col gap-3">
      {/* Header strip */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            aria-hidden
            className={`h-2 w-2 rounded-full ${
              view.phase === 'live'
                ? 'animate-pulse bg-accent shadow-[0_0_8px_rgba(255,24,1,0.8)] motion-reduce:animate-none'
                : view.phase === 'suspended'
                  ? 'bg-[#ff1801]'
                  : 'bg-amber-400'
            }`}
          />
          <span className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-white">
            {view.phase === 'live'
              ? t('live')
              : view.phase === 'suspended'
                ? t('suspendedBadge')
                : view.phase === 'delayed'
                  ? t('delayedBadge')
                  : t('disconnectedBadge')}
          </span>
          <span aria-hidden className="text-white/25">·</span>
          <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-text-mid">
            {data?.sessionName ?? sessionLabel ?? t('session')}
            {data?.circuitShortName ? ` · ${data.circuitShortName}` : ''}
          </span>
        </div>

        {view.lastUpdatedTime ? (
          <span className="font-mono text-[10.5px] tabular-nums text-text-low">
            {view.lastUpdatedTime}
          </span>
        ) : null}
      </div>

      {/* Track status band (aria-live="polite") */}
      <TrackStatusBand
        status={view.trackStatus}
        sinceLap={data?.track?.sinceLap}
        lap={data?.session?.lap}
        totalLaps={data?.session?.totalLaps}
        fastestLap={data?.fastestLap}
        weather={data?.weather}
      />

      {/* Delayed / Disconnected banner */}
      <LiveBoardStatusBanner view={view} />

      {/* Timing table */}
      {rows.length > 0 ? (
        <div
          className={`overflow-hidden rounded-2xl border bg-[#0c0d11]/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] transition-opacity motion-reduce:transition-none ${
            isSuspended
              ? 'border-[#ff1801]/50'
              : 'border-white/[0.09]'
          } ${isDimmed ? 'opacity-60' : 'opacity-100'}`}
        >
          <table className="w-full table-fixed border-collapse font-mono text-xs sm:text-[13px]">
            <thead>
              <tr className="border-b border-white/[0.08] bg-white/[0.02] text-left text-[10px] font-semibold uppercase tracking-[0.1em] text-text-low">
                <th scope="col" className="w-10 py-2.5 pl-3 pr-1 text-right">
                  {t('colPos')}
                </th>
                <th scope="col" className="py-2.5 pl-2.5 pr-2">
                  {t('colDriver')}
                </th>
                {columns.showGap ? (
                  <th scope="col" className="w-20 py-2.5 px-1.5 text-right sm:w-24">
                    {t('colGap')}
                  </th>
                ) : columns.showBestLap ? (
                  <th scope="col" className="w-24 py-2.5 px-1.5 text-right">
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
                  <th scope="col" className="w-18 py-2.5 pl-1.5 pr-3 text-right sm:w-20">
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
                const isFastest = fastestCode !== undefined && row.code === fastestCode;
                return (
                  <tr
                    key={row.driverNumber}
                    className={`transition-colors motion-reduce:transition-none hover:bg-white/[0.03] ${
                      row.out ? 'opacity-45' : ''
                    }`}
                  >
                    <td
                      className={`py-2 pl-3 pr-1 text-right font-bold tabular-nums ${positionTone(row.position)}`}
                    >
                      {row.position}
                    </td>
                    <td className="py-2 pl-2.5 pr-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          aria-hidden
                          className="h-4 w-[3px] shrink-0 rounded-full"
                          style={{ backgroundColor: row.teamColour }}
                        />
                        <span className="font-bold tracking-[0.04em] text-white">
                          {row.code}
                        </span>
                        <span className="hidden min-w-0 truncate text-[11px] font-sans text-text-mid sm:inline">
                          {row.fullName}
                        </span>
                        {row.inPit ? (
                          <span className="rounded border border-amber-400/45 bg-amber-500/15 px-1 py-0.5 text-[9px] font-bold uppercase tracking-[0.08em] text-amber-200">
                            {t('pitBadge')}
                          </span>
                        ) : null}
                      </div>
                    </td>
                    {columns.showGap ? (
                      <td className="py-2 px-1.5 text-right tabular-nums text-text-hi">
                        {row.position === 1 ? (
                          <span className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-text-low">
                            {t('leader')}
                          </span>
                        ) : (
                          row.gapToLeader ?? '—'
                        )}
                      </td>
                    ) : columns.showBestLap ? (
                      <td
                        className={`py-2 px-1.5 text-right tabular-nums ${
                          isFastest ? 'font-semibold text-[#d19bff]' : 'text-text-hi'
                        }`}
                      >
                        {row.bestLap ?? '—'}
                      </td>
                    ) : null}
                    {columns.showInterval ? (
                      <td className="hidden py-2 px-1.5 text-right tabular-nums text-text-mid md:table-cell">
                        {row.position === 1 ? '—' : (row.interval ?? '—')}
                      </td>
                    ) : null}
                    {columns.showLastLap ? (
                      <td
                        className={`hidden py-2 px-1.5 text-right tabular-nums md:table-cell ${
                          isFastest ? 'font-semibold text-[#d19bff]' : 'text-text-mid'
                        }`}
                      >
                        {row.lastLap ?? '—'}
                      </td>
                    ) : null}
                    {columns.showTyre ? (
                      <td className="py-2 pl-1.5 pr-3 text-right">
                        {row.tyre ? (
                          <div className="flex justify-end">
                            <TyreChip tyre={row.tyre} locale={locale} compact />
                          </div>
                        ) : (
                          <span className="text-text-low">—</span>
                        )}
                      </td>
                    ) : null}
                    {columns.showStops ? (
                      <td className="hidden py-2 pl-1 pr-3 text-right tabular-nums text-text-mid md:table-cell">
                        {row.tyre ? row.tyre.stops : '—'}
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
