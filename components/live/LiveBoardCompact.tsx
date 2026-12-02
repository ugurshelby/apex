'use client';

import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/routing';
import type { LiveTimingResponse } from '@/app/api/live-timing/route';
import type { LiveViewState } from '@/lib/live/view';
import { LiveBoardSkeleton, LiveBoardStatusBanner } from './LiveBoard';
import { TrackStatusBand } from './TrackStatusBand';
import { TyreChip } from './TyreChip';

const COMPACT_MAX_ROWS = 10;

export interface LiveBoardCompactProps {
  data: LiveTimingResponse | null;
  view: LiveViewState;
  resultsHref?: string;
  sessionLabel?: string | null;
}

/**
 * Compact Top-10 live timing board for the Home Hero (Faz 25.4).
 * Shows track status band, Top 10 running order, and a touch-sized link
 * to the full round page timing tower.
 */
export function LiveBoardCompact({
  data,
  view,
  resultsHref,
  sessionLabel,
}: LiveBoardCompactProps) {
  const t = useTranslations('ui.home.live');

  if (view.phase === 'connecting') {
    return <LiveBoardSkeleton rows={6} />;
  }

  const rows = (data?.rows ?? []).slice(0, COMPACT_MAX_ROWS);
  const { columns } = view;
  const isSuspended = view.phase === 'suspended';
  const isDisconnected = view.connectionIssue === 'disconnected';
  const localizedSession = sessionLabel ?? t(`sessionType.${view.sessionType}`);

  return (
    <div className="flex w-full max-w-xl flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="label-caps flex items-center gap-2 text-[#ff5b49]">
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 rounded-full ${view.phase === 'live'
                    ? 'animate-pulse bg-[#ff1801] motion-reduce:animate-none'
                    : isSuspended
                      ? 'bg-[#ff1801]'
                      : 'bg-amber-400'
                }`}
            />
            {view.phase === 'live'
              ? t('live')
            : isSuspended
            ? t('suspendedBadge')
            : view.phase === 'delayed'
            ? t('delayedBadge')
                : t('disconnectedBadge')}{' '}
            · {localizedSession}
          </span>

          {resultsHref ? (
            <Link
              href={resultsHref}
              className="inline-flex min-h-11 items-center px-1 font-mono text-xs font-semibold uppercase tracking-[0.1em] text-[#ff5b49] transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
            >
              {t('viewAllLink')}
            </Link>
          ) : null}
      </div>

      {view.trackStatus !== null ? (
        <TrackStatusBand
          status={view.trackStatus}
          sinceLap={data?.track?.sinceLap}
          lap={data?.session?.lap}
          totalLaps={data?.session?.totalLaps}
          fastestLap={data?.fastestLap}
          compact
        />
      ) : null}

      <LiveBoardStatusBanner view={view} />

      {rows.length > 0 ? (
        <div
          className={`overflow-hidden rounded-xl border bg-surface/90 ${isSuspended
              ? 'border-[#ff1801]/55'
              : isDisconnected
                ? 'border-white/20'
                : 'border-white/[0.08]'
            }`}
        >
          <table className="w-full table-fixed border-collapse font-mono text-xs">
            <caption className="sr-only">{localizedSession}</caption>
            <thead>
                <tr className="border-b border-white/[0.07] text-left text-[11px] font-semibold uppercase tracking-[0.09em] text-text-low">
                  <th scope="col" className="w-8 py-1.5 pl-2.5 pr-1 text-right">
                    <abbr title={t('colPosFull')} className="no-underline">
                      {t('colPos')}
                    </abbr>
                  </th>
                  <th scope="col" className="py-1.5 pl-2 pr-1">
                    {t('colDriver')}
                  </th>
                  {columns.showGap ? (
                    <th scope="col" className="w-20 py-1.5 px-1.5 text-right">
                      {t('colGap')}
                    </th>
                  ) : columns.showBestLap ? (
                    <th scope="col" className="w-20 py-1.5 px-1.5 text-right">
                      {t('colBest')}
                    </th>
                  ) : null}
                  {columns.showTyre ? (
                    <th scope="col" className="w-16 py-1.5 pl-1 pr-2.5 text-right">
                      {t('colTyre')}
                    </th>
                  ) : null}
                </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {rows.map((row) => (
                <tr key={row.driverNumber}>
                  <td
                    className={`py-1.5 pl-2.5 pr-1 text-right font-bold tabular-nums ${
                      row.out
                        ? 'text-text-low'
                        : row.position === 1
                          ? 'text-[#ff5b49]'
                          : 'text-text-hi'
                    }`}
                  >
                    {row.position}
                  </td>
                  <td className="overflow-hidden py-1.5 pl-2 pr-1">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        className="h-3.5 w-[3px] shrink-0 rounded-full"
                        style={{ backgroundColor: row.teamColour }}
                      />
                      <span className="shrink-0 font-bold text-white">{row.code}</span>
                      <span className="sr-only"> ({row.teamName})</span>
                      <span className="hidden min-w-0 truncate font-sans text-xs text-text-mid sm:inline">
                        {row.fullName}
                      </span>
                      {row.inPit ? (
                        <span className="shrink-0 rounded border border-amber-400/45 bg-amber-500/15 px-1 py-0.5 text-[10px] font-bold uppercase text-amber-200">
                          {t('pitBadge')}
                        </span>
                      ) : null}
                      {row.out ? (
                        <span className="shrink-0 rounded border border-white/20 bg-white/[0.06] px-1 py-0.5 text-[10px] font-bold uppercase text-text-mid">
                          {t('outBadge')}
                        </span>
                      ) : null}
                    </div>
                  </td>
                  {columns.showGap ? (
                    <td className="py-1.5 px-1.5 text-right tabular-nums text-text-mid">
                      {row.position === 1 ? (
                        t('leader')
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
                    <td className="py-1.5 px-1.5 text-right tabular-nums text-text-mid">
                      {row.bestLap ? (
                        row.bestLap
                      ) : (
                        <>
                          <span aria-hidden="true" className="text-text-low">—</span>
                          <span className="sr-only">{t('noData')}</span>
                        </>
                      )}
                    </td>
                  ) : null}
                  {columns.showTyre ? (
                    <td className="py-1.5 pl-1 pr-2.5 text-right">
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
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
      <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] px-3.5 py-4 text-center font-mono text-xs text-text-mid">
        {t('noRowsYet')}
      </div>
      )}
    </div>
  );
}
