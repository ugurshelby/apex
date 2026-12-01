'use client';

import { useLocale, useTranslations } from 'next-intl';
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
 * Shows track status band, Top 10 running order, and a link to the full
 * round page timing tower.
 */
export function LiveBoardCompact({
  data,
  view,
  resultsHref,
  sessionLabel,
}: LiveBoardCompactProps) {
  const locale = useLocale();
  const t = useTranslations('ui.home.live');

  if (view.phase === 'connecting') {
    return <LiveBoardSkeleton rows={6} />;
  }

  const rows = (data?.rows ?? []).slice(0, COMPACT_MAX_ROWS);
  const { columns } = view;
  const isDimmed = view.phase === 'disconnected';
  const isSuspended = view.phase === 'suspended';

  return (
    <div className="flex w-full max-w-xl flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="label-caps flex items-center gap-2 text-accent">
          <span
            aria-hidden
            className={`h-1.5 w-1.5 rounded-full ${
              view.phase === 'live'
                ? 'animate-pulse bg-accent motion-reduce:animate-none'
                : view.phase === 'suspended'
                  ? 'bg-[#ff1801]'
                  : 'bg-amber-400'
            }`}
          />
          {view.phase === 'live'
            ? t('live')
            : view.phase === 'suspended'
              ? t('suspendedBadge')
              : view.phase === 'delayed'
                ? t('delayedBadge')
                : t('disconnectedBadge')}{' '}
          · {data?.sessionName ?? sessionLabel ?? t('session')}
        </span>

        {resultsHref ? (
          <Link
            href={resultsHref}
            className="font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-accent transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {t('viewAllLink')}
          </Link>
        ) : null}
      </div>

      <TrackStatusBand
        status={view.trackStatus}
        sinceLap={data?.track?.sinceLap}
        lap={data?.session?.lap}
        totalLaps={data?.session?.totalLaps}
        fastestLap={data?.fastestLap}
        compact
      />

      <LiveBoardStatusBanner view={view} />

      {rows.length > 0 ? (
        <div
          className={`overflow-hidden rounded-xl border bg-[#0c0d11]/85 transition-opacity motion-reduce:transition-none ${
            isSuspended ? 'border-[#ff1801]/50' : 'border-white/[0.08]'
          } ${isDimmed ? 'opacity-60' : 'opacity-100'}`}
        >
          <table className="w-full table-fixed border-collapse font-mono text-xs">
            <caption className="sr-only">
              {data?.sessionName ?? sessionLabel ?? t('session')}
            </caption>
            <thead>
              <tr className="border-b border-white/[0.07] text-left text-[9.5px] font-semibold uppercase tracking-[0.1em] text-text-low">
                <th scope="col" className="w-8 py-1.5 pl-2.5 pr-1 text-right">
                  {t('colPos')}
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
                      row.position === 1 ? 'text-[#ff1801]' : 'text-text-hi'
                    }`}
                  >
                    {row.position}
                  </td>
                  <td className="py-1.5 pl-2 pr-1">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span
                        aria-hidden
                        className="h-3.5 w-[3px] shrink-0 rounded-full"
                        style={{ backgroundColor: row.teamColour }}
                      />
                      <span className="font-bold text-white">{row.code}</span>
                      <span className="hidden min-w-0 truncate font-sans text-[11px] text-text-mid sm:inline">
                        {row.fullName}
                      </span>
                    </div>
                  </td>
                  {columns.showGap ? (
                    <td className="py-1.5 px-1.5 text-right tabular-nums text-text-mid">
                      {row.position === 1 ? t('leader') : (row.gapToLeader ?? '—')}
                    </td>
                  ) : columns.showBestLap ? (
                    <td className="py-1.5 px-1.5 text-right tabular-nums text-text-mid">
                      {row.bestLap ?? '—'}
                    </td>
                  ) : null}
                  {columns.showTyre ? (
                    <td className="py-1.5 pl-1 pr-2.5 text-right">
                      {row.tyre ? (
                        <div className="flex justify-end">
                          <TyreChip tyre={row.tyre} locale={locale} compact />
                        </div>
                      ) : (
                        <span className="text-text-low">—</span>
                      )}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
