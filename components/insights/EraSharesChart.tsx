import type { DriverCar } from '@/lib/insights/schema';
import {
  formatDecade,
  formatInteger,
  formatPercent,
  formatPercentRange,
} from './helpers';
import type { InsightsTranslator } from './types';

interface EraSharesChartProps {
  eras: DriverCar['eras'];
  bootstrap: number;
  locale: string;
  t: InsightsTranslator;
}

const Y_TICKS = [0, 0.25, 0.5, 0.75, 1] as const;

/**
 * Hero era chart (server SVG, zero JS): one 100% stacked band per decade.
 * Car sits on the 0% baseline, Driver sits on the 100% baseline, and Race day
 * fills the middle so both Car and Driver share fixed baselines alongside
 * their 90% bootstrap whiskers.
 */
export function EraSharesChart({
  eras,
  bootstrap,
  locale,
  t,
}: EraSharesChartProps) {
  if (eras.length === 0) return null;

  const partialEras = eras.filter((era) => era.partial);
  const lastEra = eras.at(-1);

  // Desktop vertical stacked bands geometry
  const dWidth = 840;
  const dHeight = 396;
  const dPad = { top: 28, right: 146, bottom: 56, left: 46 };
  const dInnerW = dWidth - dPad.left - dPad.right;
  const dInnerH = dHeight - dPad.top - dPad.bottom;
  const slotW = dInnerW / eras.length;
  const barW = Math.min(54, Math.max(30, slotW * 0.62));
  const yOf = (share: number) => dPad.top + dInnerH * (1 - share);

  // Direct label y positions anchored to the rightmost decade's segments
  const carLabelY = lastEra
    ? Math.min(dPad.top + dInnerH - 12, Math.max(dPad.top + 36, yOf(lastEra.shares.car.est / 2)))
    : yOf(0.2);
  const driverLabelY = lastEra
    ? Math.max(dPad.top + 14, yOf(1 - lastEra.shares.driver.est / 2))
    : yOf(0.92);
  const noiseMidShare = lastEra
    ? lastEra.shares.car.est + (1 - lastEra.shares.car.est - lastEra.shares.driver.est) / 2
    : 0.6;
  const noiseLabelY = yOf(noiseMidShare);

  // Mobile horizontal stacked bands geometry (fits 375px with zero overflow)
  const mWidth = 340;
  const mRowH = 48;
  const mTop = 34;
  const mHeight = mTop + eras.length * mRowH + 14;
  const mBarX = 58;
  const mBarW = 274;
  const xOf = (share: number) => mBarX + share * mBarW;

  const carWord = t('era.seriesCar');
  const driverWord = t('era.seriesDriver');
  const noiseWord = t('era.seriesNoise');
  const whiskerWord = t('era.whiskerNote', { bootstrap: formatInteger(bootstrap, locale) });

  return (
    <section aria-labelledby="insights-era-heading" className="pb-12">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2
          id="insights-era-heading"
          className="font-mono text-xs font-semibold uppercase tracking-[0.1em] text-text-mid"
        >
          {t('era.heading')}
        </h2>
        <p className="font-mono text-xs tabular-nums text-text-low">
          {whiskerWord}
        </p>
      </div>

      {/* Desktop / Tablet Server SVG (vertical stacked columns) */}
      <div className="hidden border-y border-hairline py-6 sm:block">
        <svg
          viewBox={`0 0 ${String(dWidth)} ${String(dHeight)}`}
          className="h-auto w-full select-none"
          role="img"
          aria-labelledby="era-svg-desktop-title era-svg-desktop-desc"
        >
          <title id="era-svg-desktop-title">{t('era.svgTitle')}</title>
          <desc id="era-svg-desktop-desc">{t('era.svgDesc')}</desc>

          <defs>
            <pattern
              id="era-raceday-hatch-desktop"
              width="6"
              height="6"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <rect width="6" height="6" fill="var(--surface-raised)" />
              <line
                x1="0"
                y1="0"
                x2="0"
                y2="6"
                stroke="var(--hairline)"
                strokeWidth="1.5"
              />
            </pattern>
          </defs>

          {/* Horizontal percentage gridlines */}
          {Y_TICKS.map((tick) => {
            const y = yOf(tick);
            return (
              <g key={tick}>
                <line
                  x1={dPad.left}
                  y1={y}
                  x2={dPad.left + dInnerW}
                  y2={y}
                  stroke="var(--hairline)"
                  strokeWidth={tick === 0 || tick === 1 ? 1 : 0.75}
                  strokeDasharray={tick === 0 || tick === 1 ? undefined : '3 4'}
                />
                <text
                  x={dPad.left - 8}
                  y={y + 4}
                  textAnchor="end"
                  fill="var(--text-low)"
                  fontFamily="var(--font-mono)"
                  fontSize="11"
                >
                  {formatPercent(tick, locale)}
                </text>
              </g>
            );
          })}

          {/* One stacked band per decade */}
          {eras.map((era, index) => {
            const cx = dPad.left + slotW * (index + 0.5);
            const x = cx - barW / 2;

            const carTop = yOf(era.shares.car.est);
            const carH = Math.max(0, yOf(0) - carTop);

            const driverBottom = yOf(1 - era.shares.driver.est);
            const driverH = Math.max(0, driverBottom - yOf(1));

            const noiseTop = driverBottom;
            const noiseH = Math.max(0, carTop - noiseTop);

            // 90% whiskers: car from 0% baseline, driver from 100% baseline
            const carWhiskerX = cx - barW * 0.24;
            const carLoY = yOf(era.shares.car.lo);
            const carHiY = yOf(era.shares.car.hi);

            const driverWhiskerX = cx + barW * 0.24;
            const driverLoY = yOf(1 - era.shares.driver.lo);
            const driverHiY = yOf(1 - era.shares.driver.hi);

            const decadeLabel = `${formatDecade(era.decade, locale, 'nom')}${era.partial ? '*' : ''}`;
            const carPctText = formatPercent(era.shares.car.est, locale);
            const driverPctText = formatPercent(era.shares.driver.est, locale);

            return (
              <g key={era.decade} data-era-decade={era.decade}>
                {/* Middle: Race day (everything else) */}
                <rect
                  x={x}
                  y={noiseTop}
                  width={barW}
                  height={noiseH}
                  fill="url(#era-raceday-hatch-desktop)"
                />

                {/* Bottom: Car share (--accent) */}
                <rect
                  x={x}
                  y={carTop}
                  width={barW}
                  height={carH}
                  fill="var(--accent)"
                  fillOpacity={era.partial ? 0.85 : 1}
                />

                {/* Top: Driver share (--text-hi) */}
                <rect
                  x={x}
                  y={yOf(1)}
                  width={barW}
                  height={driverH}
                  fill="var(--text-hi)"
                  fillOpacity={era.partial ? 0.88 : 1}
                />

                {/* Thin frame (dashed on partial decade) */}
                <rect
                  x={x}
                  y={yOf(1)}
                  width={barW}
                  height={dInnerH}
                  fill="none"
                  stroke={era.partial ? 'var(--text-mid)' : 'var(--hairline)'}
                  strokeWidth={era.partial ? 1.25 : 0.75}
                  strokeDasharray={era.partial ? '4 3' : undefined}
                />

                {/* Car 90% interval whisker */}
                <g aria-hidden="true">
                  <line
                    x1={carWhiskerX}
                    y1={carLoY}
                    x2={carWhiskerX}
                    y2={carHiY}
                    stroke="var(--bg)"
                    strokeWidth="3.5"
                  />
                  <line
                    x1={carWhiskerX}
                    y1={carLoY}
                    x2={carWhiskerX}
                    y2={carHiY}
                    stroke="var(--text-hi)"
                    strokeWidth="1.5"
                  />
                  <line
                    x1={carWhiskerX - 4}
                    y1={carLoY}
                    x2={carWhiskerX + 4}
                    y2={carLoY}
                    stroke="var(--text-hi)"
                    strokeWidth="1.5"
                  />
                  <line
                    x1={carWhiskerX - 4}
                    y1={carHiY}
                    x2={carWhiskerX + 4}
                    y2={carHiY}
                    stroke="var(--text-hi)"
                    strokeWidth="1.5"
                  />
                </g>

                {/* Driver 90% interval whisker */}
                <g aria-hidden="true">
                  <line
                    x1={driverWhiskerX}
                    y1={driverLoY}
                    x2={driverWhiskerX}
                    y2={driverHiY}
                    stroke="var(--bg)"
                    strokeWidth="3.5"
                  />
                  <line
                    x1={driverWhiskerX}
                    y1={driverLoY}
                    x2={driverWhiskerX}
                    y2={driverHiY}
                    stroke="var(--text-hi)"
                    strokeWidth="1.5"
                  />
                  <line
                    x1={driverWhiskerX - 4}
                    y1={driverLoY}
                    x2={driverWhiskerX + 4}
                    y2={driverLoY}
                    stroke="var(--text-hi)"
                    strokeWidth="1.5"
                  />
                  <line
                    x1={driverWhiskerX - 4}
                    y1={driverHiY}
                    x2={driverWhiskerX + 4}
                    y2={driverHiY}
                    stroke="var(--text-hi)"
                    strokeWidth="1.5"
                  />
                </g>

                {/* Direct numeric labels for Car and Driver */}
                {carH >= 24 ? (
                  <text
                    x={cx + 5}
                    y={yOf(0) - 7}
                    textAnchor="middle"
                    fill="var(--bg)"
                    fontFamily="var(--font-mono)"
                    fontSize="11"
                    fontWeight="700"
                  >
                    {carPctText}
                  </text>
                ) : (
                  <text
                    x={cx + 8}
                    y={carTop - 6}
                    textAnchor="middle"
                    fill="var(--accent-text)"
                    fontFamily="var(--font-mono)"
                    fontSize="10.5"
                    fontWeight="600"
                  >
                    {carPctText}
                  </text>
                )}

                {driverH >= 22 ? (
                  <text
                    x={cx - 5}
                    y={yOf(1) + 15}
                    textAnchor="middle"
                    fill="var(--bg)"
                    fontFamily="var(--font-mono)"
                    fontSize="11"
                    fontWeight="700"
                  >
                    {driverPctText}
                  </text>
                ) : (
                  <text
                    x={cx}
                    y={yOf(1) - 8}
                    textAnchor="middle"
                    fill="var(--text-hi)"
                    fontFamily="var(--font-mono)"
                    fontSize="10.5"
                    fontWeight="600"
                  >
                    {driverPctText}
                  </text>
                )}

                {/* X-axis decade + finish count */}
                <text
                  x={cx}
                  y={dPad.top + dInnerH + 20}
                  textAnchor="middle"
                  fill="var(--text-hi)"
                  fontFamily="var(--font-mono)"
                  fontSize="12"
                  fontWeight="600"
                >
                  {decadeLabel}
                </text>
                <text
                  x={cx}
                  y={dPad.top + dInnerH + 37}
                  textAnchor="middle"
                  fill="var(--text-low)"
                  fontFamily="var(--font-mono)"
                  fontSize="10"
                >
                  {t('era.obsShort', {
                    count: formatInteger(era.observations, locale),
                  })}
                </text>
              </g>
            );
          })}

          {/* Direct right-margin series labels aligned to rightmost band */}
          <g aria-hidden="true">
            {/* Driver direct label */}
            <line
              x1={dPad.left + dInnerW + 4}
              y1={driverLabelY}
              x2={dPad.left + dInnerW + 18}
              y2={driverLabelY}
              stroke="var(--text-hi)"
              strokeWidth="1.5"
            />
            <rect
              x={dPad.left + dInnerW + 22}
              y={driverLabelY - 5}
              width="8"
              height="8"
              fill="var(--text-hi)"
            />
            <text
              x={dPad.left + dInnerW + 35}
              y={driverLabelY + 3}
              fill="var(--text-hi)"
              fontFamily="var(--font-mono)"
              fontSize="11.5"
              fontWeight="700"
            >
              {driverWord}
            </text>

            {/* Race day direct label */}
            <line
              x1={dPad.left + dInnerW + 4}
              y1={noiseLabelY}
              x2={dPad.left + dInnerW + 18}
              y2={noiseLabelY}
              stroke="var(--text-low)"
              strokeWidth="1"
            />
            <rect
              x={dPad.left + dInnerW + 22}
              y={noiseLabelY - 5}
              width="8"
              height="8"
              fill="url(#era-raceday-hatch-desktop)"
              stroke="var(--text-low)"
              strokeWidth="0.75"
            />
            <text
              x={dPad.left + dInnerW + 35}
              y={noiseLabelY + 3}
              fill="var(--text-mid)"
              fontFamily="var(--font-mono)"
              fontSize="11.5"
              fontWeight="600"
            >
              {noiseWord}
            </text>

            {/* Car direct label */}
            <line
              x1={dPad.left + dInnerW + 4}
              y1={carLabelY}
              x2={dPad.left + dInnerW + 18}
              y2={carLabelY}
              stroke="var(--accent)"
              strokeWidth="1.5"
            />
            <rect
              x={dPad.left + dInnerW + 22}
              y={carLabelY - 5}
              width="8"
              height="8"
              fill="var(--accent)"
            />
            <text
              x={dPad.left + dInnerW + 35}
              y={carLabelY + 3}
              fill="var(--accent-text)"
              fontFamily="var(--font-mono)"
              fontSize="11.5"
              fontWeight="700"
            >
              {carWord}
            </text>

            {/* Whisker key */}
            <g transform={`translate(${String(dPad.left + dInnerW + 26)}, ${String(dPad.top + dInnerH + 14)})`}>
              <line x1="0" y1="0" x2="0" y2="14" stroke="var(--text-hi)" strokeWidth="1.5" />
              <line x1="-4" y1="0" x2="4" y2="0" stroke="var(--text-hi)" strokeWidth="1.5" />
              <line x1="-4" y1="14" x2="4" y2="14" stroke="var(--text-hi)" strokeWidth="1.5" />
              <text
                x="11"
                y="11"
                fill="var(--text-low)"
                fontFamily="var(--font-mono)"
                fontSize="10.5"
              >
                {t('era.whiskerKey')}
              </text>
            </g>
          </g>
        </svg>
      </div>

      {/* Mobile Server SVG (horizontal stacked bands — fits 375px cleanly) */}
      <div className="border-y border-hairline py-4 sm:hidden">
        <svg
          viewBox={`0 0 ${String(mWidth)} ${String(mHeight)}`}
          className="h-auto w-full select-none"
          role="img"
          aria-labelledby="era-svg-mobile-title era-svg-mobile-desc"
        >
          <title id="era-svg-mobile-title">{t('era.svgTitle')}</title>
          <desc id="era-svg-mobile-desc">{t('era.svgDesc')}</desc>

          <defs>
            <pattern
              id="era-raceday-hatch-mobile"
              width="6"
              height="6"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <rect width="6" height="6" fill="var(--surface-raised)" />
              <line
                x1="0"
                y1="0"
                x2="0"
                y2="6"
                stroke="var(--hairline)"
                strokeWidth="1.5"
              />
            </pattern>
          </defs>

          {/* Direct header labels above the bars */}
          <text
            x={mBarX}
            y="18"
            textAnchor="start"
            fill="var(--accent-text)"
            fontFamily="var(--font-mono)"
            fontSize="10.5"
            fontWeight="700"
          >
            {carWord}
          </text>
          <text
            x={mBarX + mBarW / 2}
            y="18"
            textAnchor="middle"
            fill="var(--text-mid)"
            fontFamily="var(--font-mono)"
            fontSize="10.5"
            fontWeight="600"
          >
            {noiseWord}
          </text>
          <text
            x={mBarX + mBarW}
            y="18"
            textAnchor="end"
            fill="var(--text-hi)"
            fontFamily="var(--font-mono)"
            fontSize="10.5"
            fontWeight="700"
          >
            {driverWord}
          </text>

          {eras.map((era, index) => {
            const y = mTop + index * mRowH;
            const barH = 20;

            const carW = era.shares.car.est * mBarW;
            const driverW = era.shares.driver.est * mBarW;
            const driverX = mBarX + mBarW - driverW;
            const noiseX = mBarX + carW;
            const noiseW = Math.max(0, driverX - noiseX);

            const carWhiskerY = y + 6;
            const driverWhiskerY = y + 14;

            const decadeLabel = `${formatDecade(era.decade, locale, 'nom')}${era.partial ? '*' : ''}`;

            return (
              <g key={era.decade}>
                <text
                  x="0"
                  y={y + 14}
                  fill="var(--text-hi)"
                  fontFamily="var(--font-mono)"
                  fontSize="11"
                  fontWeight="600"
                >
                  {decadeLabel}
                </text>

                <rect
                  x={noiseX}
                  y={y}
                  width={noiseW}
                  height={barH}
                  fill="url(#era-raceday-hatch-mobile)"
                />
                <rect
                  x={mBarX}
                  y={y}
                  width={carW}
                  height={barH}
                  fill="var(--accent)"
                  fillOpacity={era.partial ? 0.85 : 1}
                />
                <rect
                  x={driverX}
                  y={y}
                  width={driverW}
                  height={barH}
                  fill="var(--text-hi)"
                  fillOpacity={era.partial ? 0.88 : 1}
                />
                <rect
                  x={mBarX}
                  y={y}
                  width={mBarW}
                  height={barH}
                  fill="none"
                  stroke={era.partial ? 'var(--text-mid)' : 'var(--hairline)'}
                  strokeWidth={era.partial ? 1.25 : 0.75}
                  strokeDasharray={era.partial ? '4 3' : undefined}
                />

                {/* Car 90% horizontal whisker */}
                <g aria-hidden="true">
                  <line
                    x1={xOf(era.shares.car.lo)}
                    y1={carWhiskerY}
                    x2={xOf(era.shares.car.hi)}
                    y2={carWhiskerY}
                    stroke="var(--bg)"
                    strokeWidth="3"
                  />
                  <line
                    x1={xOf(era.shares.car.lo)}
                    y1={carWhiskerY}
                    x2={xOf(era.shares.car.hi)}
                    y2={carWhiskerY}
                    stroke="var(--text-hi)"
                    strokeWidth="1.25"
                  />
                  <line
                    x1={xOf(era.shares.car.lo)}
                    y1={carWhiskerY - 3}
                    x2={xOf(era.shares.car.lo)}
                    y2={carWhiskerY + 3}
                    stroke="var(--text-hi)"
                    strokeWidth="1.25"
                  />
                  <line
                    x1={xOf(era.shares.car.hi)}
                    y1={carWhiskerY - 3}
                    x2={xOf(era.shares.car.hi)}
                    y2={carWhiskerY + 3}
                    stroke="var(--text-hi)"
                    strokeWidth="1.25"
                  />
                </g>

                {/* Driver 90% horizontal whisker */}
                <g aria-hidden="true">
                  <line
                    x1={xOf(1 - era.shares.driver.hi)}
                    y1={driverWhiskerY}
                    x2={xOf(1 - era.shares.driver.lo)}
                    y2={driverWhiskerY}
                    stroke="var(--bg)"
                    strokeWidth="3"
                  />
                  <line
                    x1={xOf(1 - era.shares.driver.hi)}
                    y1={driverWhiskerY}
                    x2={xOf(1 - era.shares.driver.lo)}
                    y2={driverWhiskerY}
                    stroke="var(--text-hi)"
                    strokeWidth="1.25"
                  />
                  <line
                    x1={xOf(1 - era.shares.driver.hi)}
                    y1={driverWhiskerY - 3}
                    x2={xOf(1 - era.shares.driver.hi)}
                    y2={driverWhiskerY + 3}
                    stroke="var(--text-hi)"
                    strokeWidth="1.25"
                  />
                  <line
                    x1={xOf(1 - era.shares.driver.lo)}
                    y1={driverWhiskerY - 3}
                    x2={xOf(1 - era.shares.driver.lo)}
                    y2={driverWhiskerY + 3}
                    stroke="var(--text-hi)"
                    strokeWidth="1.25"
                  />
                </g>

                {/* Compact numeric readout beneath the bar */}
                <text
                  x={mBarX}
                  y={y + 34}
                  fill="var(--text-mid)"
                  fontFamily="var(--font-mono)"
                  fontSize="10"
                >
                  {`${carWord} ${formatPercent(era.shares.car.est, locale)} · ${noiseWord} ${formatPercent(era.shares.noise.est, locale)} · ${driverWord} ${formatPercent(era.shares.driver.est, locale)}`}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Partial decade note + baseline explanation */}
      <div className="mt-3 flex flex-col gap-1.5 sm:flex-row sm:items-baseline sm:justify-between">
        <p className="body-sm text-text-low">{t('era.baselineNote')}</p>
        {partialEras.length > 0 ? (
          <p className="font-mono text-xs tabular-nums text-text-mid">
            {partialEras
              .map((era) =>
                t('era.partialNote', {
                  decade: formatDecade(era.decade, locale, 'nom'),
                  observations: formatInteger(era.observations, locale),
                }),
              )
              .join(' · ')}
          </p>
        ) : null}
      </div>

      {/* Real semantic data table for screen readers */}
      {/* A table ignores the 1px sr-only width, so a hidden box clips it. */}
      <div className="sr-only">
        <table data-era-table="true">
          <caption>{t('era.tableCaption')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('era.colDecade')}</th>
              <th scope="col">{t('era.colStatus')}</th>
              <th scope="col">{t('era.colObservations')}</th>
              <th scope="col">{t('era.colCar')}</th>
              <th scope="col">{t('era.colDriver')}</th>
              <th scope="col">{t('era.colNoise')}</th>
            </tr>
          </thead>
          <tbody>
            {eras.map((era) => (
              <tr key={era.decade}>
                <th scope="row">{formatDecade(era.decade, locale, 'nom')}</th>
                <td>{era.partial ? t('era.statusPartial') : t('era.statusFull')}</td>
                <td>{formatInteger(era.observations, locale)}</td>
                <td>
                  {`${formatPercent(era.shares.car.est, locale)} (${formatPercentRange(era.shares.car.lo, era.shares.car.hi, locale)})`}
                </td>
                <td>
                  {`${formatPercent(era.shares.driver.est, locale)} (${formatPercentRange(era.shares.driver.lo, era.shares.driver.hi, locale)})`}
                </td>
                <td>
                  {`${formatPercent(era.shares.noise.est, locale)} (${formatPercentRange(era.shares.noise.lo, era.shares.noise.hi, locale)})`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
