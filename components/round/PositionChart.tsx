'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { PositionChartData } from '@/lib/pulse/view';

/**
 * Lap-by-lap position chart (Faz 21.7).
 * All SVG paths are precomputed on the server (`derivePositionChart`); client
 * JS handles only hover/focus highlighting of an individual driver's line.
 */
export function PositionChart({ chart }: { chart: PositionChartData }) {
  const t = useTranslations('ui.pages.round.story');
  const [activeCode, setActiveCode] = useState<string | null>(null);

  const active = activeCode ? chart.series.find((s) => s.code === activeCode) ?? null : null;
  const gridRows = [1, 5, 10, 15, chart.maxPos].filter(
    (p, i, arr) => p >= 1 && p <= chart.maxPos && arr.indexOf(p) === i,
  );
  const plotW = chart.width - chart.padLeft - chart.padRight;
  const plotH = chart.height - chart.padTop - chart.padBottom;
  const yForPos = (pos: number) =>
    chart.padTop + ((pos - 1) / Math.max(1, chart.maxPos - 1)) * plotH;
  const xForLap = (lap: number) => chart.padLeft + (lap / chart.laps) * plotW;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="label-caps font-mono text-text-mid">{t('positionChart')}</h3>
          <p className="mt-0.5 font-mono text-[11px] text-text-low">{t('positionChartNote')}</p>
        </div>
        {active ? (
          <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-black/45 px-3 py-1 font-mono text-xs text-text-hi">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: active.color }} />
            <span className="font-semibold">{active.driverName}</span>
            <span className="tabular-nums text-text-mid">
              P{active.startPos} → P{active.finishPos}
            </span>
          </div>
        ) : null}
      </div>

      {/* Interactive driver filter chips (keyboard accessible) */}
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('positionChartDrivers')}>
        {chart.series.map((s) => {
          const isSelected = activeCode === s.code;
          return (
            <button
              key={s.code}
              type="button"
              onMouseEnter={() => { setActiveCode(s.code); }}
              onMouseLeave={() => { setActiveCode(null); }}
              onFocus={() => { setActiveCode(s.code); }}
              onBlur={() => { setActiveCode(null); }}
              onClick={() => { setActiveCode((prev) => (prev === s.code ? null : s.code)); }}
              aria-pressed={isSelected}
              className={[
                'inline-flex min-h-[32px] items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold uppercase tracking-wider transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white',
                isSelected
                  ? 'border-white/40 bg-white/15 text-white'
                  : 'border-white/[0.08] bg-white/[0.03] text-text-mid hover:border-white/20 hover:text-text-hi',
              ].join(' ')}
            >
              <span aria-hidden className="h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} />
              <span>{s.code}</span>
              <span className="tabular-nums text-text-low">P{s.finishPos}</span>
            </button>
          );
        })}
      </div>

      <div className="w-full overflow-x-auto rounded-xl border border-white/[0.07] bg-black/35 p-2 sm:p-3">
        <svg
          viewBox={`0 0 ${String(chart.width)} ${String(chart.height)}`}
          role="img"
          aria-label={t('positionChartAria', { laps: chart.laps })}
          className="h-auto w-full min-w-[520px]"
        >
          {/* Horizontal position gridlines */}
          {gridRows.map((pos) => {
            const y = yForPos(pos);
            return (
              <g key={pos}>
                <line
                  x1={chart.padLeft}
                  y1={y}
                  x2={chart.width - chart.padRight}
                  y2={y}
                  stroke="rgba(255,255,255,0.08)"
                  strokeDasharray={pos === 1 ? undefined : '3 4'}
                />
                <text
                  x={chart.padLeft - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  fill="#8A8F98"
                  fontSize="10"
                  fontFamily="var(--font-mono)"
                >
                  P{pos}
                </text>
              </g>
            );
          })}

          {/* Lap x-axis ticks */}
          {chart.lapTicks.map((lap) => {
            const x = xForLap(lap);
            return (
              <text
                key={lap}
                x={x}
                y={chart.height - 8}
                textAnchor="middle"
                fill="#8A8F98"
                fontSize="10"
                fontFamily="var(--font-mono)"
              >
                {lap}
              </text>
            );
          })}

          {/* Driver position lines */}
          {chart.series.map((s) => {
            const isDimmed = activeCode !== null && activeCode !== s.code;
            const isActive = activeCode === s.code;
            return (
              <g
                key={s.code}
                className="transition-opacity duration-150"
                opacity={isDimmed ? 0.16 : 1}
                onMouseEnter={() => { setActiveCode(s.code); }}
                onMouseLeave={() => { setActiveCode(null); }}
              >
                <path
                  d={s.pathD}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={isActive ? 3.2 : 1.85}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <text
                  x={s.endX + 6}
                  y={s.endY + 3.5}
                  fill={isActive ? '#ffffff' : '#A1A6AE'}
                  fontSize="10"
                  fontWeight={isActive ? '700' : '500'}
                  fontFamily="var(--font-mono)"
                >
                  {s.code}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
