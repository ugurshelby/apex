'use client';

import { useTranslations } from 'next-intl';
import type { LiveTimingDriverRowV3 } from '@/lib/replay/stateAt';
import { TyreChip } from '@/components/live/TyreChip';

/**
 * Responsive replay timing tower (Faz 32 / §8.1 & §8.6).
 *
 * - Mobile (375px): POS, DRIVER (+ team bar), GAP, TYRE — zero horizontal overflow.
 * - Desktop (>= 768px): adds INT, LAST LAP, PITS, GAP TREND (only columns with data).
 * - Clicking any row toggles Follow Mode for that driver (`aria-pressed`).
 */

export interface ReplayTimingTowerProps {
  rows: readonly LiveTimingDriverRowV3[];
  fastestTime?: string;
  followedDriver: number | null;
  onSelectDriver?: (driverNumber: number) => void;
  maxRows?: number;
  compact?: boolean;
  caption: string;
}

function posTone(pos: number): string {
  if (pos === 1) return 'text-[#ff5b49]';
  if (pos === 2) return 'text-[#e6e8ec]';
  if (pos === 3) return 'text-[#e29b5e]';
  return 'text-text-hi';
}

export function ReplayTimingTower({
  rows,
  fastestTime,
  followedDriver,
  onSelectDriver,
  maxRows,
  compact = false,
  caption,
}: ReplayTimingTowerProps) {
  const t = useTranslations('ui.home.live');
  const tr = useTranslations('ui.replay');

  const visible = maxRows ? rows.slice(0, maxRows) : rows;
  const hasInterval = !compact && visible.some((r) => r.interval !== null);
  const hasLastLap = !compact && visible.some((r) => Boolean(r.lastLap));
  const hasPit = !compact && visible.some((r) => r.pit !== undefined || r.tyre !== undefined);
  const hasTrend = !compact && visible.some((r) => r.gapTrend !== undefined);

  return (
    <div className="overflow-hidden rounded-xl border border-white/[0.08] bg-surface/90">
      <table className="w-full table-fixed border-collapse font-mono text-xs">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-white/[0.08] text-left text-[11px] font-semibold uppercase tracking-[0.09em] text-text-low">
            <th scope="col" className="w-9 py-2 pl-2.5 pr-1 text-right">
              <abbr title={t('colPosFull')} className="no-underline">
                {t('colPos')}
              </abbr>
            </th>
            <th scope="col" className="py-2 pl-2 pr-1">
              {t('colDriver')}
            </th>
            <th scope="col" className="w-20 px-1.5 py-2 text-right">
              {t('colGap')}
            </th>
            {hasInterval ? (
              <th scope="col" className="hidden w-16 px-1.5 py-2 text-right md:table-cell">
                {t('colInterval')}
              </th>
            ) : null}
            {hasLastLap ? (
              <th scope="col" className="hidden w-20 px-1.5 py-2 text-right lg:table-cell">
                {t('colLastLap')}
              </th>
            ) : null}
            <th scope="col" className="w-16 py-2 pl-1 pr-2.5 text-right">
              {t('colTyre')}
            </th>
            {hasPit ? (
              <th scope="col" className="hidden w-12 py-2 pl-1 pr-2.5 text-right md:table-cell">
                {t('colStops')}
              </th>
            ) : null}
          </tr>
        </thead>

        <tbody className="divide-y divide-white/[0.05]">
          {visible.map((row) => {
            const isFollowed = row.driverNumber === followedDriver;
            const isFastest = Boolean(fastestTime && row.lastLap === fastestTime);
            const stops = row.pit?.count ?? row.tyre?.stops ?? 0;

            return (
              <tr
                key={row.driverNumber}
                onClick={
                  onSelectDriver
                    ? () => {
                        onSelectDriver(row.driverNumber);
                      }
                    : undefined
                }
                className={[
                  'transition-colors',
                  onSelectDriver ? 'cursor-pointer hover:bg-white/[0.05]' : '',
                  isFollowed ? 'bg-white/[0.09]' : '',
                ].join(' ')}
              >
                <td className={`py-2 pl-2.5 pr-1 text-right font-bold tabular-nums ${posTone(row.position)}`}>
                  {row.position}
                </td>
                <td className="py-2 pl-2 pr-1">
                  <div className="flex items-center gap-2 overflow-hidden">
                    <span
                      aria-hidden="true"
                      className="h-4 w-1 shrink-0 rounded-full"
                      style={{ backgroundColor: row.teamColour }}
                    />
                    {onSelectDriver ? (
                      <button
                        type="button"
                        aria-pressed={isFollowed}
                        aria-label={tr('followDriverAria', { code: row.code, name: row.fullName })}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectDriver(row.driverNumber);
                        }}
                        className="truncate text-left font-bold tracking-[0.04em] text-text-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                      >
                        {row.code}
                      </button>
                    ) : (
                      <span className="truncate font-bold tracking-[0.04em] text-text-hi">
                        {row.code}
                      </span>
                    )}
                    {row.inPit ? (
                      <span className="shrink-0 rounded bg-amber-400/20 px-1 py-0.5 text-[10px] font-bold uppercase text-amber-200">
                        {t('pitBadge')}
                      </span>
                    ) : null}
                  </div>
                </td>
                <td className="px-1.5 py-2 text-right tabular-nums text-text-mid">
                  <span className="inline-flex items-center justify-end gap-1">
                    <span>{row.position === 1 ? t('leader') : (row.gapToLeader ?? '—')}</span>
                    {hasTrend && row.gapTrend && row.gapTrend !== 'steady' ? (
                      <span
                        aria-hidden="true"
                        className={row.gapTrend === 'closing' ? 'text-emerald-400' : 'text-rose-400'}
                      >
                        {row.gapTrend === 'closing' ? '▾' : '▴'}
                      </span>
                    ) : null}
                  </span>
                </td>
                {hasInterval ? (
                  <td className="hidden px-1.5 py-2 text-right tabular-nums text-text-low md:table-cell">
                    {row.position === 1 ? '—' : (row.interval ?? '—')}
                  </td>
                ) : null}
                {hasLastLap ? (
                  <td
                    className={`hidden px-1.5 py-2 text-right tabular-nums lg:table-cell ${
                      isFastest ? 'font-bold text-[#d19bff]' : 'text-text-mid'
                    }`}
                  >
                    {row.lastLap ?? '—'}
                  </td>
                ) : null}
                <td className="py-2 pl-1 pr-2.5 text-right">
                  {row.tyre ? (
                    <span className="inline-flex justify-end">
                      <TyreChip tyre={row.tyre} compact />
                    </span>
                  ) : (
                    <span className="text-text-low">—</span>
                  )}
                </td>
                {hasPit ? (
                  <td className="hidden py-2 pl-1 pr-2.5 text-right tabular-nums text-text-mid md:table-cell">
                    {stops}
                  </td>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
