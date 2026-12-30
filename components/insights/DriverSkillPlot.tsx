'use client';

import { useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { APEX_MOTION } from '@/lib/motion';
import {
  findLargestOverlapCluster,
  formatInteger,
  formatPercent,
  formatSigned,
} from './helpers';
import type {
  SkillPlotDriver,
  SkillPlotLabels,
  TrimmedSkillPlotData,
} from './types';

interface DriverSkillPlotProps {
  data: TrimmedSkillPlotData;
  locale: string;
  labels: SkillPlotLabels;
}

type PlotView = 'current' | 'allTime';

function interpolate(
  template: string,
  values: Record<string, string | number>,
): string {
  let out = template;
  for (const [key, val] of Object.entries(values)) {
    out = out.replaceAll(`{${key}}`, String(val));
  }
  return out;
}

function intervalsOverlap(a: SkillPlotDriver, b: SkillPlotDriver): boolean {
  return Math.max(a.lo, b.lo) <= Math.min(a.hi, b.hi);
}

export function DriverSkillPlot({
  data,
  locale,
  labels,
}: DriverSkillPlotProps) {
  const [view, setView] = useState<PlotView>('current');
  const [activeId, setActiveId] = useState<string | null>(null);
  const reducedMotion = useReducedMotion();

  const rows = view === 'current' ? data.current : data.allTime;

  const { minAxis, maxAxis, ticks } = useMemo(() => {
    if (rows.length === 0) {
      return { minAxis: -0.5, maxAxis: 1.5, ticks: [-0.5, 0, 0.5, 1, 1.5] };
    }
    const rawMin = Math.min(0, ...rows.map((r) => r.lo));
    const rawMax = Math.max(0.5, ...rows.map((r) => r.hi));
    const lo = Math.floor(rawMin * 4) / 4;
    const hi = Math.ceil(rawMax * 4) / 4;
    const span = Math.max(0.5, hi - lo);
    const step = span > 2 ? 0.5 : 0.25;
    const tickList: number[] = [];
    for (let v = lo; v <= hi + 1e-6; v += step) {
      tickList.push(Number(v.toFixed(2)));
    }
    return { minAxis: lo, maxAxis: hi, ticks: tickList };
  }, [rows]);

  const overlapCluster = useMemo(() => findLargestOverlapCluster(rows), [rows]);

  const overlapText = overlapCluster
    ? interpolate(labels.overlapSummary, {
        start: overlapCluster.start,
        end: overlapCluster.end,
      })
    : labels.noOverlapSummary;

  const activeDriver = useMemo(
    () => rows.find((r) => r.id === activeId) ?? null,
    [rows, activeId],
  );

  const axisSpan = Math.max(0.01, maxAxis - minAxis);
  const pctOf = (value: number) =>
    Math.min(100, Math.max(0, ((value - minAxis) / axisSpan) * 100));
  const zeroPct = pctOf(0);

  const transition = reducedMotion ? APEX_MOTION.reduced : APEX_MOTION.snappy;

  return (
    <section
      aria-labelledby="insights-skill-heading"
      className="border-t border-hairline py-12"
    >
      <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
        <div className="max-w-2xl">
          <p className="label-caps text-text-low">{labels.eyebrow}</p>
          <h2
            id="insights-skill-heading"
            className="headline-lg mt-2 uppercase text-text-hi"
          >
            {labels.title}
          </h2>
          <p className="body-md mt-2 text-text-mid">{labels.subtitle}</p>
        </div>

        {/* View switch: Current grid vs All-time top 25 */}
        <div
          role="tablist"
          aria-label={labels.tabListAria}
          className="inline-flex w-full shrink-0 border border-hairline bg-surface p-1 sm:w-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={view === 'current'}
            onClick={() => {
              setView('current');
              setActiveId(null);
            }}
            className={`min-h-[44px] flex-1 px-4 font-mono text-xs font-semibold uppercase tracking-[0.08em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-hi sm:flex-none ${
              view === 'current'
                ? 'bg-text-hi text-bg'
                : 'text-text-mid hover:text-text-hi'
            }`}
          >
            {labels.tabCurrent}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === 'allTime'}
            onClick={() => {
              setView('allTime');
              setActiveId(null);
            }}
            className={`min-h-[44px] flex-1 px-4 font-mono text-xs font-semibold uppercase tracking-[0.08em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-hi sm:flex-none ${
              view === 'allTime'
                ? 'bg-text-hi text-bg'
                : 'text-text-mid hover:text-text-hi'
            }`}
          >
            {labels.tabAllTime}
          </button>
        </div>
      </div>

      {/* Computed overlap explanation + key */}
      <div className="mt-6 flex flex-col gap-2 border-y border-hairline py-3.5 sm:flex-row sm:items-center sm:justify-between">
        <p data-overlap-summary="true" className="body-sm text-text">
          {overlapText}
        </p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-text-low">
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="inline-block h-2 w-2 rounded-full bg-text-hi"
            />
            {labels.legendDot}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="inline-block h-[2px] w-4 bg-text-mid"
            />
            {labels.legendInterval}
          </span>
        </div>
      </div>

      {/* Live focus/hover detail readout bar (prevents layout jump) */}
      <div
        aria-live="polite"
        data-skill-detail="true"
        className="flex min-h-[2.75rem] flex-wrap items-center gap-x-4 gap-y-1 border-b border-hairline py-2 font-mono text-xs tabular-nums text-text-mid"
      >
        {activeDriver ? (
          <>
            <span className="font-semibold text-text-hi">
              {activeDriver.name}
            </span>
            <span>
              {labels.detailYears}: {activeDriver.from}–{activeDriver.to}
            </span>
            <span>
              {labels.detailStarts}:{' '}
              {formatInteger(activeDriver.starts, locale)}
            </span>
            <span>
              {labels.detailWins}: {formatInteger(activeDriver.wins, locale)}
            </span>
            <span>
              {labels.detailInterval}: {formatSigned(activeDriver.lo)} …{' '}
              {formatSigned(activeDriver.hi)}
            </span>
            {view === 'current' && activeDriver.pBest !== undefined ? (
              <span>
                {activeDriver.pBest < 0.005
                  ? labels.detailPBestSmall
                  : interpolate(labels.detailPBest, {
                      pct: formatPercent(activeDriver.pBest, locale),
                    })}
              </span>
            ) : null}
          </>
        ) : (
          <span className="text-text-low">{labels.hoverHint}</span>
        )}
      </div>

      {/* Desktop axis ruler */}
      <div
        aria-hidden="true"
        className="hidden grid-cols-[2.25rem_11.5rem_1fr_4.5rem] items-end gap-x-3 pt-4 pb-2 sm:grid"
      >
        <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-text-low">
          {labels.rankHeader}
        </span>
        <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-text-low">
          {labels.driverHeader}
        </span>
        <div className="relative h-5 w-full">
          {ticks.map((tick) => (
            <span
              key={tick}
              className="absolute top-0 -translate-x-1/2 font-mono text-[10px] tabular-nums text-text-low"
              style={{ left: `${pctOf(tick).toFixed(2)}%` }}
            >
              {tick === 0 ? '0.0' : formatSigned(tick, 1)}
            </span>
          ))}
        </div>
        <span className="text-right font-mono text-[10px] uppercase tracking-[0.08em] text-text-low">
          {labels.skillHeader}
        </span>
      </div>

      {/* Mobile axis ruler */}
      <div
        aria-hidden="true"
        className="relative mt-3 h-5 w-full sm:hidden"
      >
        {ticks
          .filter((_, idx) => idx === 0 || idx === ticks.length - 1 || ticks.at(idx) === 0)
          .map((tick) => (
            <span
              key={tick}
              className="absolute top-0 font-mono text-[10px] tabular-nums text-text-low"
              style={{
                left: `${pctOf(tick).toFixed(2)}%`,
                transform:
                  tick === minAxis
                    ? 'translateX(0%)'
                    : tick === maxAxis
                      ? 'translateX(-100%)'
                      : 'translateX(-50%)',
              }}
            >
              {tick === 0 ? labels.axisAverage : formatSigned(tick, 1)}
            </span>
          ))}
      </div>

      {/* Dot-and-interval rows (reflows cleanly at 375px) */}
      <ol className="divide-y divide-hairline/70 border-y border-hairline">
        {rows.map((driver, idx) => {
          const rankNum = idx + 1;
          const isActive = activeId === driver.id;
          const overlapsActive =
            activeDriver !== null && intervalsOverlap(activeDriver, driver);
          const dimmed = activeDriver !== null && !isActive && !overlapsActive;

          const loPct = pctOf(driver.lo);
          const hiPct = pctOf(driver.hi);
          const estPct = pctOf(driver.skill);

          const inCluster =
            overlapCluster !== null &&
            rankNum >= overlapCluster.start &&
            rankNum <= overlapCluster.end;

          const rowAria = `${String(rankNum)}. ${driver.name}, ${labels.skillHeader} ${formatSigned(driver.skill)}, ${labels.detailInterval} ${formatSigned(driver.lo)} … ${formatSigned(driver.hi)}, ${String(driver.from)}–${String(driver.to)}, ${formatInteger(driver.starts, locale)} ${labels.detailStarts}, ${formatInteger(driver.wins, locale)} ${labels.detailWins}`;

          return (
            <motion.li
              key={driver.id}
              layout="position"
              transition={transition}
              data-skill-row={driver.id}
            >
              <button
                type="button"
                aria-label={rowAria}
                aria-pressed={isActive}
                onMouseEnter={() => {
                  setActiveId(driver.id);
                }}
                onMouseLeave={() => {
                  setActiveId((prev) => (prev === driver.id ? null : prev));
                }}
                onFocus={() => {
                  setActiveId(driver.id);
                }}
                onClick={() => {
                  setActiveId((prev) => (prev === driver.id ? null : driver.id));
                }}
                className={`group w-full py-2.5 text-left transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-text-hi ${
                  isActive
                    ? 'bg-surface-raised/80'
                    : 'hover:bg-surface/70'
                } ${dimmed ? 'opacity-45' : 'opacity-100'}`}
              >
                {/* Desktop 4-column row; Mobile 2-line reflow */}
                <div className="grid grid-cols-1 gap-y-1.5 sm:grid-cols-[2.25rem_11.5rem_1fr_4.5rem] sm:items-center sm:gap-x-3">
                  {/* Mobile top line: Rank + Name + Score; Desktop: separate cells */}
                  <div className="flex items-baseline justify-between gap-2 sm:contents">
                    <span className="font-mono text-xs tabular-nums text-text-low">
                      {String(rankNum).padStart(2, '0')}
                    </span>
                    <span className="body-sm flex-1 truncate font-medium text-text-hi">
                      {driver.name}
                    </span>
                    <span className="font-mono text-xs tabular-nums text-text sm:hidden">
                      {formatSigned(driver.skill)}
                    </span>
                  </div>

                  {/* Interval track */}
                  <div className="relative h-6 w-full" aria-hidden="true">
                    {/* Zero (average driver) vertical reference hairline */}
                    <span
                      className="absolute inset-y-0 w-px bg-hairline"
                      style={{ left: `${zeroPct.toFixed(2)}%` }}
                    />

                    {/* Focused driver's overlap comparison band */}
                    {activeDriver ? (
                      <span
                        className="absolute inset-y-0 bg-text-hi/[0.06]"
                        style={{
                          left: `${pctOf(activeDriver.lo).toFixed(2)}%`,
                          width: `${Math.max(0.5, pctOf(activeDriver.hi) - pctOf(activeDriver.lo)).toFixed(2)}%`,
                        }}
                      />
                    ) : null}

                    {/* 90% interval whisker line + end caps */}
                    <span
                      className={`absolute top-1/2 h-[2px] -translate-y-1/2 ${
                        isActive
                          ? 'bg-text-hi'
                          : inCluster
                            ? 'bg-text-mid'
                            : 'bg-text-low'
                      }`}
                      style={{
                        left: `${loPct.toFixed(2)}%`,
                        width: `${Math.max(0.5, hiPct - loPct).toFixed(2)}%`,
                      }}
                    />
                    <span
                      className="absolute top-1/2 h-2.5 w-px -translate-y-1/2 bg-text-mid"
                      style={{ left: `${loPct.toFixed(2)}%` }}
                    />
                    <span
                      className="absolute top-1/2 h-2.5 w-px -translate-y-1/2 bg-text-mid"
                      style={{ left: `${hiPct.toFixed(2)}%` }}
                    />

                    {/* Point estimate dot (driver = --text-hi) */}
                    <span
                      className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-bg ${
                        isActive ? 'h-3 w-3 bg-text-hi' : 'h-2.5 w-2.5 bg-text-hi'
                      }`}
                      style={{ left: `${estPct.toFixed(2)}%` }}
                    />
                  </div>

                  {/* Desktop score column */}
                  <span className="hidden text-right font-mono text-xs tabular-nums text-text sm:block">
                    {formatSigned(driver.skill)}
                  </span>
                </div>

                {/* Inline compact metadata on mobile when active */}
                {isActive ? (
                  <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-[11px] tabular-nums text-text-mid sm:hidden">
                    <span>
                      {driver.from}–{driver.to}
                    </span>
                    <span>
                      {formatInteger(driver.starts, locale)}{' '}
                      {labels.detailStarts}
                    </span>
                    <span>
                      {formatInteger(driver.wins, locale)} {labels.detailWins}
                    </span>
                  </div>
                ) : null}
              </button>
            </motion.li>
          );
        })}
      </ol>

      <p className="mt-3 font-mono text-[11px] text-text-low">
        {labels.axisCaption}
      </p>

      {/* Screen-reader data table */}
      {/* A table ignores the 1px sr-only width, so a hidden box clips it. */}
      <div className="sr-only">
        <table data-skill-table="true">
          <caption>{labels.tableCaption}</caption>
          <thead>
            <tr>
              <th scope="col">{labels.rankHeader}</th>
              <th scope="col">{labels.driverHeader}</th>
              <th scope="col">{labels.skillHeader}</th>
              <th scope="col">{labels.detailInterval}</th>
              <th scope="col">{labels.detailYears}</th>
              <th scope="col">{labels.detailStarts}</th>
              <th scope="col">{labels.detailWins}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((driver, idx) => (
              <tr key={driver.id}>
                <td>{idx + 1}</td>
                <th scope="row">{driver.name}</th>
                <td>{formatSigned(driver.skill)}</td>
                <td>{`${formatSigned(driver.lo)} … ${formatSigned(driver.hi)}`}</td>
                <td>{`${String(driver.from)}–${String(driver.to)}`}</td>
                <td>{formatInteger(driver.starts, locale)}</td>
                <td>{formatInteger(driver.wins, locale)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
